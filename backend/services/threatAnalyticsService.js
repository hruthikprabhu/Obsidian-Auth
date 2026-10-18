const Admin = require('../models/Admin');
const SecurityAlert = require('../models/SecurityAlert');
const ThreatLog = require('../models/ThreatLog');
const User = require('../models/User');
const { serializeSecurityAlert } = require('./securityAlertService');
const { serializeThreatLog } = require('./threatLogService');

const dateToBucket = (date) => {
  const value = new Date(date);
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
};

const buildScope = (user) => {
  const userId = user.id || user._id;

  if (user.role === 'admin') {
    return {
      alertQuery: {},
      threatQuery: {},
    };
  }

  if (user.role === 'manager') {
    return {
      alertQuery: {
        $or: [
          { managerId: userId },
          { userId },
        ],
      },
      threatQuery: {
        $or: [
          { managerId: userId },
          { userId },
        ],
      },
    };
  }

  return {
    alertQuery: { userId },
    threatQuery: { userId },
  };
};

const hydrateUserSummaries = async (items = []) => {
  const userIds = [...new Set(items.map((item) => String(item._id || '')).filter(Boolean))];
  if (!userIds.length) {
    return [];
  }

  const [users, admins] = await Promise.all([
    User.find({ _id: { $in: userIds } })
      .select('name fullName username email role')
      .lean(),
    Admin.find({ _id: { $in: userIds } })
      .select('name email role')
      .lean(),
  ]);

  const map = new Map(
    [...users, ...admins].map((item) => [
      String(item._id),
      {
        _id: item._id,
        name: item.name || item.fullName || item.username || item.email || 'Unknown',
        email: item.email || '',
        role: item.role || 'user',
      },
    ])
  );

  return items.map((item) => ({
    user: map.get(String(item._id)) || {
      _id: item._id,
      name: 'Unknown',
      email: '',
      role: 'user',
    },
    count: item.count,
    blockedUploads: item.blockedUploads,
    highRiskUploads: item.highRiskUploads,
  }));
};

const buildTrendSeries = async (match, days = 7) => {
  const start = new Date(Date.now() - (days - 1) * 24 * 60 * 60 * 1000);
  start.setUTCHours(0, 0, 0, 0);

  const rows = await ThreatLog.aggregate([
    {
      $match: {
        ...match,
        createdAt: { $gte: start },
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
        blocked: {
          $sum: {
            $cond: ['$uploadBlocked', 1, 0],
          },
        },
        safe: {
          $sum: {
            $cond: ['$uploadBlocked', 0, 1],
          },
        },
        total: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  const rowMap = new Map(rows.map((row) => [row._id, row]));
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(start.getTime() + index * 24 * 60 * 60 * 1000);
    const key = dateToBucket(date);
    const row = rowMap.get(key) || { blocked: 0, safe: 0, total: 0 };
    return {
      date: key,
      blocked: row.blocked,
      safe: row.safe,
      total: row.total,
    };
  });
};

const buildRiskDistribution = async (match) => {
  const rows = await ThreatLog.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$riskLevel',
        count: { $sum: 1 },
      },
    },
  ]);

  const distribution = {
    SAFE: 0,
    'MEDIUM RISK': 0,
    'HIGH RISK': 0,
  };

  rows.forEach((row) => {
    distribution[row._id || 'SAFE'] = row.count;
  });

  return distribution;
};

const buildTopAttackTypes = async (match) => {
  const rows = await ThreatLog.aggregate([
    { $match: match },
    { $unwind: { path: '$attackTypes', preserveNullAndEmptyArrays: false } },
    {
      $group: {
        _id: '$attackTypes',
        count: { $sum: 1 },
      },
    },
    { $sort: { count: -1 } },
    { $limit: 8 },
  ]);

  return rows.map((row) => ({
    type: row._id,
    count: row.count,
  }));
};

const buildHighRiskUsers = async (match, limit = 5) => {
  const rows = await ThreatLog.aggregate([
    {
      $match: {
        ...match,
        uploadBlocked: true,
      },
    },
    {
      $group: {
        _id: '$userId',
        blockedUploads: { $sum: 1 },
        highRiskUploads: {
          $sum: {
            $cond: [{ $eq: ['$riskLevel', 'HIGH RISK'] }, 1, 0],
          },
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { highRiskUploads: -1, blockedUploads: -1 } },
    { $limit: limit },
  ]);

  return hydrateUserSummaries(rows);
};

const getThreatAnalytics = async (user) => {
  const scope = buildScope(user);
  const [counts, riskDistribution, topAttackTypes, highRiskUsers, recentThreats, recentAlerts, trend] = await Promise.all([
    ThreatLog.aggregate([
      { $match: scope.threatQuery },
      {
        $group: {
          _id: null,
          uploadAttempts: { $sum: 1 },
          blockedUploads: {
            $sum: {
              $cond: ['$uploadBlocked', 1, 0],
            },
          },
          malwareDetections: {
            $sum: {
              $cond: ['$malwareDetected', 1, 0],
            },
          },
          suspiciousLinks: {
            $sum: {
              $cond: ['$suspiciousLink', 1, 0],
            },
          },
          dangerousFileAttempts: {
            $sum: {
              $cond: [
                {
                  $gt: [
                    {
                      $size: {
                        $ifNull: [
                          {
                            $filter: {
                              input: '$attackTypes',
                              as: 'type',
                              cond: {
                                $in: ['$$type', ['dangerous_extension', 'hidden_extension']],
                              },
                            },
                          },
                          [],
                        ],
                      },
                    },
                    0,
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    buildRiskDistribution(scope.threatQuery),
    buildTopAttackTypes(scope.threatQuery),
    buildHighRiskUsers(scope.threatQuery),
    ThreatLog.find(scope.threatQuery)
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    SecurityAlert.find(scope.alertQuery)
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    buildTrendSeries(scope.threatQuery, 7),
  ]);

  const summary = counts[0] || {
    blockedUploads: 0,
    dangerousFileAttempts: 0,
    malwareDetections: 0,
    suspiciousLinks: 0,
    uploadAttempts: 0,
  };

  return {
    summary: {
      uploadAttempts: summary.uploadAttempts || 0,
      totalThreatsBlocked: summary.blockedUploads || 0,
      blockedUploads: summary.blockedUploads || 0,
      malwareDetections: summary.malwareDetections || 0,
      suspiciousLinks: summary.suspiciousLinks || 0,
      dangerousFileAttempts: summary.dangerousFileAttempts || 0,
      safeUploads: Math.max(0, (summary.uploadAttempts || 0) - (summary.blockedUploads || 0)),
    },
    highRiskUsers,
    recentAlerts: recentAlerts.map((alert) => serializeSecurityAlert(alert)),
    recentThreats: recentThreats.map((log) => serializeThreatLog(log)),
    riskDistribution,
    topAttackTypes,
    trend,
    uploadSecurityOverview: {
      safe: Math.max(0, (summary.uploadAttempts || 0) - (summary.blockedUploads || 0)),
      blocked: summary.blockedUploads || 0,
    },
  };
};

const getThreatHistoryForRole = async (user, { limit = 50 } = {}) => {
  const scope = buildScope(user);
  const [threats, alerts] = await Promise.all([
    ThreatLog.find(scope.threatQuery)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
    SecurityAlert.find(scope.alertQuery)
      .sort({ createdAt: -1 })
      .limit(Math.min(limit, 25))
      .lean(),
  ]);

  return {
    alerts: alerts.map((alert) => serializeSecurityAlert(alert)),
    threats: threats.map((threat) => serializeThreatLog(threat)),
  };
};

module.exports = {
  buildScope,
  getThreatAnalytics,
  getThreatHistoryForRole,
};
