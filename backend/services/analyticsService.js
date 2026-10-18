const os = require('os');
const mongoose = require('mongoose');

const Admin = require('../models/Admin');
const File = require('../models/File');
const LoginActivity = require('../models/LoginActivity');
const OTPVerification = require('../models/OTPVerification');
const SecurityAlert = require('../models/SecurityAlert');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const Task = require('../models/Task');
const ThreatLog = require('../models/ThreatLog');
const TrustedDevice = require('../models/TrustedDevice');
const User = require('../models/User');
const UserSubscription = require('../models/UserSubscription');

const GB_IN_BYTES = 1024 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_STORAGE_BY_ROLE = {
  admin: 15,
  manager: 10,
  user: 5,
};

const cacheStore = new Map();

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const toPercent = (value, total) => {
  if (!total) {
    return 0;
  }

  return Number(((Number(value || 0) / Number(total || 1)) * 100).toFixed(1));
};

const startOfUtcDay = (date) => new Date(Date.UTC(
  date.getUTCFullYear(),
  date.getUTCMonth(),
  date.getUTCDate()
));

const buildDayBuckets = (days) => {
  const start = startOfUtcDay(new Date(Date.now() - (days - 1) * DAY_MS));

  return Array.from({ length: days }, (_, index) => {
    const date = new Date(start.getTime() + index * DAY_MS);
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);

    return {
      date,
      key,
      label,
    };
  });
};

const buildMonthBuckets = (months) => {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  start.setUTCMonth(start.getUTCMonth() - (months - 1));

  return Array.from({ length: months }, (_, index) => {
    const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);

    return {
      date,
      key,
      label,
    };
  });
};

const withCache = async (key, ttlMs, resolver) => {
  const now = Date.now();
  const cached = cacheStore.get(key);

  if (cached && cached.value && now - cached.createdAt < ttlMs) {
    return cached.value;
  }

  if (cached && cached.promise) {
    return cached.promise;
  }

  const promise = Promise.resolve()
    .then(resolver)
    .then((value) => {
      cacheStore.set(key, {
        createdAt: Date.now(),
        value,
      });
      return value;
    })
    .catch((error) => {
      cacheStore.delete(key);
      throw error;
    });

  cacheStore.set(key, {
    createdAt: now,
    promise,
    value: cached?.value,
  });

  return promise;
};

const buildEffectiveSizeProjection = () => ({
  $cond: [
    { $gt: [{ $ifNull: ['$size', 0] }, 0] },
    { $ifNull: ['$size', 0] },
    { $ifNull: ['$fileSize', 0] },
  ],
});

const aggregateCountByDay = async ({
  Model,
  dateField,
  match = {},
  startDate,
}) => {
  const rows = await Model.aggregate([
    {
      $match: {
        ...match,
        [dateField]: { $gte: startDate },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: {
            date: `$${dateField}`,
            format: '%Y-%m-%d',
          },
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  return new Map(rows.map((row) => [row._id, Number(row.count || 0)]));
};

const aggregateCountByMonth = async ({
  Model,
  dateField,
  match = {},
  startDate,
}) => {
  const rows = await Model.aggregate([
    {
      $match: {
        ...match,
        [dateField]: { $gte: startDate },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: {
            date: `$${dateField}`,
            format: '%Y-%m',
          },
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  return new Map(rows.map((row) => [row._id, Number(row.count || 0)]));
};

const inferStatusTone = (score) => {
  if (score >= 80) {
    return 'healthy';
  }

  if (score >= 60) {
    return 'warning';
  }

  return 'critical';
};

const createCpuSnapshot = () => {
  const cpus = os.cpus() || [];
  return cpus.reduce((snapshot, cpu) => {
    const times = cpu?.times || {};
    const total = Object.values(times).reduce((sum, value) => sum + Number(value || 0), 0);
    return {
      idle: snapshot.idle + Number(times.idle || 0),
      total: snapshot.total + total,
    };
  }, { idle: 0, total: 0 });
};

let previousCpuSnapshot = createCpuSnapshot();
let latestCpuUsagePercent = 0;

const refreshCpuUsage = () => {
  const current = createCpuSnapshot();
  const idleDelta = current.idle - previousCpuSnapshot.idle;
  const totalDelta = current.total - previousCpuSnapshot.total;

  if (totalDelta > 0) {
    latestCpuUsagePercent = clamp(
      Math.round((1 - (idleDelta / totalDelta)) * 100),
      0,
      100
    );
  }

  previousCpuSnapshot = current;
};

refreshCpuUsage();
const cpuSampler = setInterval(refreshCpuUsage, 2_000);
cpuSampler.unref?.();

const getDefaultStorageByRole = async () => {
  const plans = await SubscriptionPlan.find({
    active: true,
    isDefaultRolePlan: true,
  })
    .select('storageGb roleEligibility')
    .lean();

  const defaults = { ...DEFAULT_STORAGE_BY_ROLE };
  plans.forEach((plan) => {
    (plan.roleEligibility || []).forEach((role) => {
      if (role && Number(plan.storageGb) > 0) {
        defaults[role] = Number(plan.storageGb);
      }
    });
  });

  return defaults;
};

const calculateEffectiveStorageForAccount = (subscriptions, fallbackBaseStorageGb) => {
  const baseSubscription = subscriptions.find((subscription) => subscription.category === 'free') || null;
  const enterpriseSubscription = subscriptions.find((subscription) => subscription.category === 'enterprise') || null;
  const addonStorageGb = subscriptions
    .filter((subscription) => subscription.category === 'addon')
    .reduce((total, subscription) => total + Number(subscription.storageGb || 0), 0);

  if (enterpriseSubscription) {
    return Number(enterpriseSubscription.storageGb || 0) + addonStorageGb;
  }

  return Number(baseSubscription?.storageGb || fallbackBaseStorageGb || 0) + addonStorageGb;
};

const getPlatformStorageSummary = async () => withCache('analytics:storage-summary', 30_000, async () => {
  const now = new Date();

  const [fileSummary, activeSubscriptions, users, admins, defaultStorageByRole] = await Promise.all([
    File.aggregate([
      {
        $group: {
          _id: null,
          totalFiles: { $sum: 1 },
          usedBytes: { $sum: buildEffectiveSizeProjection() },
        },
      },
    ]),
    UserSubscription.find({
      active: true,
      status: 'active',
      $or: [
        { expiresAt: null },
        { expiresAt: { $gt: now } },
      ],
    })
      .select('userId userModel category storageGb')
      .lean(),
    User.find({})
      .select('_id role')
      .lean(),
    Admin.find({})
      .select('_id role')
      .lean(),
    getDefaultStorageByRole(),
  ]);

  const accountSubscriptionMap = new Map();
  activeSubscriptions.forEach((subscription) => {
    const key = `${subscription.userModel}:${String(subscription.userId)}`;
    const current = accountSubscriptionMap.get(key) || [];
    current.push(subscription);
    accountSubscriptionMap.set(key, current);
  });

  const accounts = []
    .concat(users.map((user) => ({
      key: `User:${String(user._id)}`,
      role: user.role || 'user',
    })))
    .concat(admins.map((admin) => ({
      key: `Admin:${String(admin._id)}`,
      role: admin.role || 'admin',
    })));

  const allocatedBytes = accounts.reduce((total, account) => {
    const subscriptions = accountSubscriptionMap.get(account.key) || [];
    const effectiveStorageGb = calculateEffectiveStorageForAccount(
      subscriptions,
      defaultStorageByRole[account.role] || defaultStorageByRole.user
    );
    return total + (effectiveStorageGb * GB_IN_BYTES);
  }, 0);

  const usedBytes = Number(fileSummary[0]?.usedBytes || 0);
  const totalFiles = Number(fileSummary[0]?.totalFiles || 0);
  const usagePercent = allocatedBytes > 0
    ? clamp(Math.round((usedBytes / allocatedBytes) * 100), 0, 100)
    : 0;

  return {
    allocatedBytes,
    totalFiles,
    usedBytes,
    usagePercent,
    availableBytes: Math.max(allocatedBytes - usedBytes, 0),
  };
});

const getUserDistribution = async () => withCache('analytics:user-distribution', 30_000, async () => {
  const [adminAccounts, userRoles] = await Promise.all([
    Admin.countDocuments(),
    User.aggregate([
      {
        $group: {
          _id: '$role',
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const counts = {
    admin: Number(adminAccounts || 0),
    manager: 0,
    user: 0,
    guest: 0,
  };

  userRoles.forEach((row) => {
    if (row._id === 'manager') {
      counts.manager = Number(row.count || 0);
      return;
    }

    if (row._id === 'user') {
      counts.user = Number(row.count || 0);
      return;
    }

    if (row._id === 'admin' || row._id === 'superadmin') {
      counts.admin += Number(row.count || 0);
      return;
    }

    counts.guest += Number(row.count || 0);
  });

  const totalUsers = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const roles = [
    { key: 'admin', label: 'Admins', count: counts.admin },
    { key: 'manager', label: 'Managers', count: counts.manager },
    { key: 'user', label: 'Users', count: counts.user },
    { key: 'guest', label: 'Guests', count: counts.guest },
  ].map((item) => ({
    ...item,
    percentage: toPercent(item.count, totalUsers),
  }));

  return {
    roles,
    totalUsers,
  };
});

const getLoginActivity = async () => withCache('analytics:login-activity', 30_000, async () => {
  const buckets = buildDayBuckets(7);
  const countsByDay = await aggregateCountByDay({
    Model: LoginActivity,
    dateField: 'loginAt',
    match: {
      status: 'success',
    },
    startDate: buckets[0].date,
  });

  const series = buckets.map((bucket) => ({
    date: bucket.key,
    label: bucket.label,
    count: Number(countsByDay.get(bucket.key) || 0),
  }));

  const totalLogins = series.reduce((sum, item) => sum + item.count, 0);
  const peak = series.reduce((current, item) => (item.count > current.count ? item : current), {
    date: '',
    label: '',
    count: 0,
  });

  return {
    averageLoginsPerDay: Number((totalLogins / series.length).toFixed(1)),
    labels: series.map((item) => item.label),
    peakDate: peak.label,
    peakLogins: peak.count,
    series,
    totalLogins,
  };
});

const getSecurityStatus = async () => withCache('analytics:security-status', 15_000, async () => {
  const since = new Date(Date.now() - (7 * DAY_MS));
  const [statusRows, suspiciousLogins, unresolvedAlerts, blockedThreats] = await Promise.all([
    LoginActivity.aggregate([
      {
        $match: {
          loginAt: { $gte: since },
        },
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        },
      },
    ]),
    LoginActivity.countDocuments({
      loginAt: { $gte: since },
      suspicious: true,
    }),
    SecurityAlert.countDocuments({
      resolved: false,
      createdAt: { $gte: since },
    }),
    ThreatLog.countDocuments({
      uploadBlocked: true,
      createdAt: { $gte: since },
    }),
  ]);

  const counts = {
    success: 0,
    failed: 0,
    blocked: 0,
    otp_required: 0,
  };

  statusRows.forEach((row) => {
    counts[row._id] = Number(row.count || 0);
  });

  const totalActivity = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const failureRatio = totalActivity
    ? (counts.failed + counts.blocked + counts.otp_required) / totalActivity
    : 0;
  const alertRatio = clamp(unresolvedAlerts / 18, 0, 1);
  const threatRatio = clamp(blockedThreats / 30, 0, 1);
  const suspiciousRatio = clamp(Number(suspiciousLogins || 0) / 12, 0, 1);
  const score = clamp(
    Math.round(100 - (failureRatio * 42) - (alertRatio * 24) - (threatRatio * 22) - (suspiciousRatio * 12)),
    0,
    100
  );

  return {
    counts: {
      blockedThreats: Number(blockedThreats || 0),
      failedLogins: counts.failed,
      otpChallenges: counts.otp_required,
      suspiciousLogins: Number(suspiciousLogins || 0),
      unresolvedAlerts: Number(unresolvedAlerts || 0),
    },
    helper: `${counts.failed + counts.blocked} unsuccessful logins and ${unresolvedAlerts} unresolved alerts in the last 7 days.`,
    score,
    status: inferStatusTone(score),
    title: 'Security status',
  };
});

const getDatabaseHealth = async () => withCache('analytics:database-health', 15_000, async () => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return {
      connectionState: mongoose.connection.readyState,
      helper: 'MongoDB connection is not healthy.',
      responseTimeMs: null,
      score: 0,
      status: 'critical',
      title: 'Database health',
    };
  }

  const startedAt = process.hrtime.bigint();
  await mongoose.connection.db.admin().command({ ping: 1 });
  const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
  const responseTimeMs = Math.round(elapsedMs);
  const score = clamp(100 - Math.round(responseTimeMs * 0.65), 25, 100);

  return {
    connectionState: mongoose.connection.readyState,
    databaseName: mongoose.connection.name,
    helper: `MongoDB responded in ${responseTimeMs} ms.`,
    responseTimeMs,
    score,
    status: inferStatusTone(score),
    title: 'Database health',
  };
});

const getServerHealth = async () => withCache('analytics:server-health', 15_000, async () => {
  const uptimeSeconds = Math.round(process.uptime());
  const uptimeHours = Number((uptimeSeconds / 3600).toFixed(1));
  const totalMemory = os.totalmem() || 1;
  const memoryUsagePercent = clamp(
    Math.round(((totalMemory - os.freemem()) / totalMemory) * 100),
    0,
    100
  );
  const cpuLoadPercent = clamp(Number(latestCpuUsagePercent || 0), 0, 100);
  const uptimeBonus = clamp(Math.round(Math.min(uptimeHours, 24) * 1.25), 0, 30);
  const score = clamp(
    70 + uptimeBonus - Math.round(memoryUsagePercent * 0.22) - Math.round(cpuLoadPercent * 0.18),
    0,
    100
  );

  return {
    cpuLoadPercent,
    helper: `Server uptime is ${uptimeHours} hours with ${memoryUsagePercent}% memory usage.`,
    memoryUsagePercent,
    score,
    status: inferStatusTone(score),
    title: 'Server status',
    uptimeHours,
    uptimeSeconds,
  };
});

const getStorageUsage = async () => {
  const storage = await getPlatformStorageSummary();

  return {
    allocatedBytes: storage.allocatedBytes,
    availableBytes: storage.availableBytes,
    helper: `${storage.totalFiles} stored files are consuming ${storage.usagePercent}% of allocated subscription storage.`,
    score: clamp(100 - storage.usagePercent, 0, 100),
    status: storage.usagePercent >= 85 ? 'critical' : storage.usagePercent >= 65 ? 'warning' : 'healthy',
    title: 'Storage usage',
    totalFiles: storage.totalFiles,
    usagePercent: storage.usagePercent,
    usedBytes: storage.usedBytes,
  };
};

const getSystemOverview = async () => {
  const [securityStatus, databaseHealth, serverHealth, storageUsage] = await Promise.all([
    getSecurityStatus(),
    getDatabaseHealth(),
    getServerHealth(),
    getStorageUsage(),
  ]);

  return {
    items: [
      securityStatus,
      databaseHealth,
      serverHealth,
      storageUsage,
    ],
  };
};

const getTaskStatus = async () => withCache('analytics:task-status', 30_000, async () => {
  const now = new Date();
  const rows = await Task.aggregate([
    {
      $project: {
        bucket: {
          $switch: {
            branches: [
              {
                case: { $in: ['$status', ['completed', 'approved']] },
                then: 'completed',
              },
              {
                case: {
                  $and: [
                    { $eq: ['$status', 'pending'] },
                    { $ne: ['$dueDate', null] },
                    { $lt: ['$dueDate', now] },
                  ],
                },
                then: 'overdue',
              },
              {
                case: {
                  $and: [
                    { $eq: ['$status', 'pending'] },
                    { $ne: ['$dueDate', null] },
                    { $gte: ['$dueDate', now] },
                  ],
                },
                then: 'in_progress',
              },
            ],
            default: 'pending',
          },
        },
      },
    },
    {
      $group: {
        _id: '$bucket',
        count: { $sum: 1 },
      },
    },
  ]);

  const counts = {
    completed: 0,
    in_progress: 0,
    pending: 0,
    overdue: 0,
  };

  rows.forEach((row) => {
    counts[row._id] = Number(row.count || 0);
  });

  const totalTasks = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const segments = [
    { key: 'completed', label: 'Completed', count: counts.completed },
    { key: 'in_progress', label: 'In Progress', count: counts.in_progress },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'overdue', label: 'Overdue', count: counts.overdue },
  ].map((item) => ({
    ...item,
    percentage: toPercent(item.count, totalTasks),
  }));

  return {
    segments,
    totalTasks,
  };
});

const getFileUploads = async () => withCache('analytics:file-uploads', 45_000, async () => {
  const buckets = buildMonthBuckets(6);
  const rows = await File.aggregate([
    {
      $project: {
        uploadedAtNormalized: {
          $ifNull: ['$uploadedAt', '$createdAt'],
        },
      },
    },
    {
      $match: {
        uploadedAtNormalized: { $gte: buckets[0].date },
      },
    },
    {
      $group: {
        _id: {
          $dateToString: {
            date: '$uploadedAtNormalized',
            format: '%Y-%m',
          },
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const allTimeFiles = await File.countDocuments();
  const countsByMonth = new Map(rows.map((row) => [row._id, Number(row.count || 0)]));
  const series = buckets.map((bucket) => ({
    month: bucket.key,
    label: bucket.label,
    count: Number(countsByMonth.get(bucket.key) || 0),
  }));

  const uploadsInRange = series.reduce((sum, item) => sum + item.count, 0);
  const currentCount = series.length ? series[series.length - 1].count : 0;
  const previousCount = series.length > 1 ? series[series.length - 2].count : 0;
  const growthPercent = previousCount > 0
    ? Number((((currentCount - previousCount) / previousCount) * 100).toFixed(1))
    : currentCount > 0 ? 100 : 0;

  return {
    growthPercent,
    labels: series.map((item) => item.label),
    series,
    totalUploadedFiles: Number(allTimeFiles || 0),
    uploadsInRange,
  };
});

const getLoginAttempts = async () => withCache('analytics:login-attempts', 30_000, async () => {
  const rows = await LoginActivity.aggregate([
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
      },
    },
  ]);

  const counts = {
    success: 0,
    failed: 0,
    blocked: 0,
    otp_required: 0,
  };

  rows.forEach((row) => {
    counts[row._id] = Number(row.count || 0);
  });

  const successfulLogins = counts.success;
  const failedLogins = counts.failed + counts.blocked + counts.otp_required;
  const totalAttempts = successfulLogins + failedLogins;

  return {
    blockedCount: counts.blocked,
    failedLogins,
    otpChallenges: counts.otp_required,
    successRate: toPercent(successfulLogins, totalAttempts),
    successfulLogins,
    totalAttempts,
  };
});

const getUserGrowth = async () => withCache('analytics:user-growth', 45_000, async () => {
  const buckets = buildMonthBuckets(6);
  const [userRows, adminRows, totalUsers, totalAdmins] = await Promise.all([
    aggregateCountByMonth({
      Model: User,
      dateField: 'createdAt',
      startDate: buckets[0].date,
    }),
    aggregateCountByMonth({
      Model: Admin,
      dateField: 'createdAt',
      startDate: buckets[0].date,
    }),
    User.countDocuments(),
    Admin.countDocuments(),
  ]);

  const series = buckets.map((bucket) => {
    const count = Number(userRows.get(bucket.key) || 0) + Number(adminRows.get(bucket.key) || 0);
    return {
      month: bucket.key,
      label: bucket.label,
      count,
    };
  });

  const currentCount = series.length ? series[series.length - 1].count : 0;
  const previousCount = series.length > 1 ? series[series.length - 2].count : 0;
  const growthPercent = previousCount > 0
    ? Number((((currentCount - previousCount) / previousCount) * 100).toFixed(1))
    : currentCount > 0 ? 100 : 0;

  return {
    growthPercent,
    labels: series.map((item) => item.label),
    series,
    totalUsers: Number(totalUsers || 0) + Number(totalAdmins || 0),
  };
});

const getDeviceActivity = async () => withCache('analytics:device-activity', 45_000, async () => {
  let rows = await TrustedDevice.aggregate([
    {
      $match: {
        trusted: true,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      },
    },
    {
      $project: {
        bucket: {
          $switch: {
            branches: [
              {
                case: { $eq: [{ $toLower: { $ifNull: ['$deviceType', ''] } }, 'mobile'] },
                then: 'mobile',
              },
              {
                case: { $eq: [{ $toLower: { $ifNull: ['$deviceType', ''] } }, 'tablet'] },
                then: 'tablet',
              },
              {
                case: { $eq: [{ $toLower: { $ifNull: ['$deviceType', ''] } }, 'desktop'] },
                then: 'desktop',
              },
            ],
            default: 'other',
          },
        },
      },
    },
    {
      $group: {
        _id: '$bucket',
        count: { $sum: 1 },
      },
    },
  ]);

  let source = 'trusted-devices';
  if (!rows.length) {
    rows = await LoginActivity.aggregate([
      {
        $match: {
          loginAt: { $gte: new Date(Date.now() - (90 * DAY_MS)) },
          status: 'success',
        },
      },
      {
        $project: {
          bucket: {
            $switch: {
              branches: [
                {
                  case: { $eq: [{ $toLower: { $ifNull: ['$deviceType', ''] } }, 'mobile'] },
                  then: 'mobile',
                },
                {
                  case: { $eq: [{ $toLower: { $ifNull: ['$deviceType', ''] } }, 'tablet'] },
                  then: 'tablet',
                },
                {
                  case: { $eq: [{ $toLower: { $ifNull: ['$deviceType', ''] } }, 'desktop'] },
                  then: 'desktop',
                },
              ],
              default: 'other',
            },
          },
        },
      },
      {
        $group: {
          _id: '$bucket',
          count: { $sum: 1 },
        },
      },
    ]);
    source = 'login-activity-fallback';
  }

  const counts = {
    desktop: 0,
    mobile: 0,
    tablet: 0,
    other: 0,
  };

  rows.forEach((row) => {
    counts[row._id] = Number(row.count || 0);
  });

  const totalDevices = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const devices = [
    { key: 'desktop', label: 'Desktop', count: counts.desktop },
    { key: 'mobile', label: 'Mobile', count: counts.mobile },
    { key: 'tablet', label: 'Tablet', count: counts.tablet },
    { key: 'other', label: 'Other', count: counts.other },
  ].map((item) => ({
    ...item,
    percentage: toPercent(item.count, totalDevices),
  }));

  return {
    devices,
    source,
    totalDevices,
  };
});

const getSecurityAlerts = async () => withCache('analytics:security-alerts', 30_000, async () => {
  const buckets = buildDayBuckets(7);
  const startDate = buckets[0].date;

  const [failedMap, blockedMap, otpMap, suspiciousMap, otpFailureRows] = await Promise.all([
    aggregateCountByDay({
      Model: LoginActivity,
      dateField: 'loginAt',
      match: { status: 'failed' },
      startDate,
    }),
    aggregateCountByDay({
      Model: LoginActivity,
      dateField: 'loginAt',
      match: { status: 'blocked' },
      startDate,
    }),
    aggregateCountByDay({
      Model: LoginActivity,
      dateField: 'loginAt',
      match: { status: 'otp_required' },
      startDate,
    }),
    aggregateCountByDay({
      Model: SecurityAlert,
      dateField: 'createdAt',
      startDate,
    }),
    OTPVerification.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate },
          attempts: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              date: '$createdAt',
              format: '%Y-%m-%d',
            },
          },
          attempts: { $sum: '$attempts' },
        },
      },
    ]),
  ]);

  const otpFailureMap = new Map(otpFailureRows.map((row) => [row._id, Number(row.attempts || 0)]));
  const series = buckets.map((bucket) => ({
    date: bucket.key,
    label: bucket.label,
    failedLogins: Number(failedMap.get(bucket.key) || 0),
    suspiciousActivity: Number(suspiciousMap.get(bucket.key) || 0),
    otpFailures: Math.max(
      Number(otpMap.get(bucket.key) || 0),
      Number(otpFailureMap.get(bucket.key) || 0)
    ),
    unauthorizedAccess: Number(blockedMap.get(bucket.key) || 0),
  }));

  const totalAlerts = series.reduce(
    (sum, item) => sum + item.failedLogins + item.suspiciousActivity + item.otpFailures + item.unauthorizedAccess,
    0
  );
  const peak = series.reduce((current, item) => {
    const count = item.failedLogins + item.suspiciousActivity + item.otpFailures + item.unauthorizedAccess;
    return count > current.count
      ? { count, label: item.label }
      : current;
  }, { count: 0, label: '' });

  return {
    labels: series.map((item) => item.label),
    peakAlerts: peak.count,
    peakDate: peak.label,
    series,
    totalAlerts,
  };
});

const getSystemPerformance = async () => withCache('analytics:system-performance', 8_000, async () => {
  const [storageUsage, uploadTraffic, loginEvents] = await Promise.all([
    getStorageUsage(),
    File.aggregate([
      {
        $project: {
          uploadedAtNormalized: {
            $ifNull: ['$uploadedAt', '$createdAt'],
          },
          effectiveSize: buildEffectiveSizeProjection(),
        },
      },
      {
        $match: {
          uploadedAtNormalized: {
            $gte: new Date(Date.now() - (10 * 60 * 1000)),
          },
        },
      },
      {
        $group: {
          _id: null,
          uploadBytes: { $sum: '$effectiveSize' },
          uploadCount: { $sum: 1 },
        },
      },
    ]),
    LoginActivity.countDocuments({
      loginAt: { $gte: new Date(Date.now() - (10 * 60 * 1000)) },
    }),
  ]);

  const totalMemory = os.totalmem() || 1;
  const memoryUsagePercent = clamp(
    Math.round(((totalMemory - os.freemem()) / totalMemory) * 100),
    0,
    100
  );
  const uploadBytes = Number(uploadTraffic[0]?.uploadBytes || 0);
  const uploadCount = Number(uploadTraffic[0]?.uploadCount || 0);
  const networkActivityPercent = clamp(
    Math.round(
      Math.min(60, (uploadBytes / (25 * 1024 * 1024)) * 60) +
      Math.min(40, (Number(loginEvents || 0) / 20) * 40)
    ),
    0,
    100
  );

  return {
    cpuUsage: {
      helper: 'System-wide CPU load sampled from Node OS metrics.',
      label: 'CPU usage',
      percent: clamp(Number(latestCpuUsagePercent || 0), 0, 100),
    },
    diskUsage: {
      helper: `Mapped to secure file storage allocation across ${storageUsage.totalFiles} files.`,
      label: 'Disk usage',
      percent: clamp(Number(storageUsage.usagePercent || 0), 0, 100),
    },
    memoryUsage: {
      helper: `Host memory usage across ${Math.round(totalMemory / (1024 * 1024 * 1024))} GB total memory.`,
      label: 'Memory usage',
      percent: memoryUsagePercent,
    },
    networkActivity: {
      helper: `${uploadCount} uploads and ${Number(loginEvents || 0)} login events in the last 10 minutes.`,
      label: 'Network activity',
      percent: networkActivityPercent,
      recentLoginEvents: Number(loginEvents || 0),
      recentUploadBytes: uploadBytes,
      recentUploadCount: uploadCount,
    },
  };
});

const getAnalyticsDashboard = async () => withCache('analytics:dashboard', 20_000, async () => {
  const [
    userDistribution,
    loginActivity,
    systemOverview,
    taskStatus,
    fileUploads,
    loginAttempts,
    userGrowth,
    deviceActivity,
    securityAlerts,
    systemPerformance,
  ] = await Promise.all([
    getUserDistribution(),
    getLoginActivity(),
    getSystemOverview(),
    getTaskStatus(),
    getFileUploads(),
    getLoginAttempts(),
    getUserGrowth(),
    getDeviceActivity(),
    getSecurityAlerts(),
    getSystemPerformance(),
  ]);

  return {
    deviceActivity,
    fileUploads,
    generatedAt: new Date().toISOString(),
    loginActivity,
    loginAttempts,
    securityAlerts,
    systemOverview,
    systemPerformance,
    taskStatus,
    userDistribution,
    userGrowth,
  };
});

module.exports = {
  getAnalyticsDashboard,
  getDatabaseHealth,
  getDeviceActivity,
  getFileUploads,
  getLoginActivity,
  getLoginAttempts,
  getSecurityAlerts,
  getSecurityStatus,
  getServerHealth,
  getStorageUsage,
  getSystemOverview,
  getSystemPerformance,
  getTaskStatus,
  getUserDistribution,
  getUserGrowth,
};
