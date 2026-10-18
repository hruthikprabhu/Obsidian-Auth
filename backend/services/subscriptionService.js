const SubscriptionPlan = require('../models/SubscriptionPlan');
const UserSubscription = require('../models/UserSubscription');
const Payment = require('../models/Payment');
const File = require('../models/File');
const AppError = require('../utils/appError');

const GB_IN_BYTES = 1024 * 1024 * 1024;
const DEFAULT_CURRENCY = 'INR';

const DEFAULT_PLAN_DEFINITIONS = [
  {
    code: 'free-user',
    name: 'Free User Plan',
    description: 'Default secure plan for standard users.',
    category: 'free',
    storageGb: 5,
    uploadSpeedLabel: '1 Gbps',
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['user'],
    features: ['5 GB storage', '1 Gbps upload speed', 'Secure dashboard access'],
    isDefaultRolePlan: true,
    sortOrder: 10,
  },
  {
    code: 'free-manager',
    name: 'Free Manager Plan',
    description: 'Default plan for managers with larger storage allocation.',
    category: 'free',
    storageGb: 10,
    uploadSpeedLabel: '1.5 Gbps',
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['manager'],
    features: ['10 GB storage', '1.5 Gbps upload speed', 'Team controls'],
    isDefaultRolePlan: true,
    sortOrder: 20,
  },
  {
    code: 'free-admin',
    name: 'Free Admin Plan',
    description: 'Default plan for admins with the highest included storage.',
    category: 'free',
    storageGb: 15,
    uploadSpeedLabel: '2 Gbps',
    monthlyPrice: 0,
    yearlyPrice: 0,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['admin'],
    features: ['15 GB storage', '2 Gbps upload speed', 'Administrative visibility'],
    isDefaultRolePlan: true,
    sortOrder: 30,
  },
  {
    code: 'addon-5',
    name: 'Pro Storage 5 GB',
    description: 'Add 5 GB of secure storage to your account.',
    category: 'addon',
    storageGb: 5,
    uploadSpeedLabel: 'Role based',
    monthlyPrice: 1,
    yearlyPrice: 1,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['admin', 'manager', 'user'],
    features: ['Extra 5 GB storage', 'Dynamic quota expansion', 'Test verification plan'],
    sortOrder: 40,
  },
  {
    code: 'addon-10',
    name: 'Pro Storage 10 GB',
    description: 'Add 10 GB of secure storage to your account.',
    category: 'addon',
    storageGb: 10,
    uploadSpeedLabel: 'Role based',
    monthlyPrice: 200,
    yearlyPrice: 2000,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['admin', 'manager', 'user'],
    features: ['Extra 10 GB storage', 'Dynamic quota expansion'],
    sortOrder: 50,
  },
  {
    code: 'addon-20',
    name: 'Pro Storage 20 GB',
    description: 'Add 20 GB of secure storage to your account.',
    category: 'addon',
    storageGb: 20,
    uploadSpeedLabel: 'Role based',
    monthlyPrice: 400,
    yearlyPrice: 4000,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['admin', 'manager', 'user'],
    features: ['Extra 20 GB storage', 'Dynamic quota expansion'],
    sortOrder: 60,
  },
  {
    code: 'addon-30',
    name: 'Pro Storage 30 GB',
    description: 'Add 30 GB of secure storage to your account.',
    category: 'addon',
    storageGb: 30,
    uploadSpeedLabel: 'Role based',
    monthlyPrice: 600,
    yearlyPrice: 6000,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['admin', 'manager', 'user'],
    features: ['Extra 30 GB storage', 'Dynamic quota expansion'],
    sortOrder: 70,
  },
  {
    code: 'enterprise',
    name: 'Enterprise Plan',
    description: 'Premium access with 200 GB storage, high upload speed, and priority support.',
    category: 'enterprise',
    storageGb: 200,
    uploadSpeedLabel: 'High speed',
    monthlyPrice: 1000,
    yearlyPrice: 10000,
    currency: DEFAULT_CURRENCY,
    roleEligibility: ['admin', 'manager', 'user'],
    features: ['200 GB storage', 'High upload speed', 'Priority access', 'Enterprise badge'],
    priorityAccess: true,
    sortOrder: 80,
  },
];

const withSessionQuery = (query, session) => (session ? query.session(session) : query);

const saveDocument = async (Model, payload, session = null) => {
  const document = new Model(payload);
  return document.save(session ? { session } : undefined);
};

const getRoleBasePlanCode = (role) => {
  if (role === 'admin') {
    return 'free-admin';
  }

  if (role === 'manager') {
    return 'free-manager';
  }

  return 'free-user';
};

const getCyclePrice = (plan, billingCycle) =>
  billingCycle === 'yearly' ? Number(plan.yearlyPrice || 0) : Number(plan.monthlyPrice || 0);

const getExpiryDate = (billingCycle, startedAt = new Date()) => {
  if (billingCycle === 'free') {
    return null;
  }

  const date = new Date(startedAt);
  if (billingCycle === 'yearly') {
    date.setFullYear(date.getFullYear() + 1);
    return date;
  }

  date.setMonth(date.getMonth() + 1);
  return date;
};

const getPlanSnapshot = (planLike = {}) => ({
  planId: planLike.planId || planLike._id || null,
  planCode: String(planLike.planCode || planLike.code || '').trim(),
  planName: String(planLike.planName || planLike.name || '').trim(),
  category: String(planLike.planCategory || planLike.category || '').trim(),
  storageGb: Number(planLike.storageGb || 0),
  uploadSpeedLabel: String(planLike.uploadSpeedLabel || '').trim(),
  currency: String(planLike.currency || DEFAULT_CURRENCY).trim() || DEFAULT_CURRENCY,
  priorityAccess: Boolean(planLike.priorityAccess),
});

const buildSubscriptionPayload = ({
  account,
  accountModel,
  planSnapshot,
  billingCycle,
  amount,
  source,
  startsAt,
  expiresAt,
  transactionReference = '',
  status = 'active',
  metadata = {},
}) => ({
  userId: account._id,
  userModel: accountModel,
  role: account.role,
  planId: planSnapshot.planId,
  planCode: planSnapshot.planCode,
  planName: planSnapshot.planName,
  category: planSnapshot.category,
  billingCycle,
  status,
  storageGb: planSnapshot.storageGb,
  uploadSpeedLabel: planSnapshot.uploadSpeedLabel,
  currentPlan: planSnapshot.planName,
  storageLimit: planSnapshot.storageGb,
  uploadSpeed: planSnapshot.uploadSpeedLabel,
  billingType: billingCycle,
  amount,
  currency: planSnapshot.currency || DEFAULT_CURRENCY,
  priorityAccess: planSnapshot.priorityAccess || false,
  source,
  startsAt,
  startDate: startsAt,
  expiresAt,
  expiryDate: expiresAt,
  activatedAt: startsAt,
  active: status === 'active',
  metadata: {
    ...metadata,
    transactionReference,
  },
});

const seedDefaultSubscriptionPlans = async () => {
  for (const definition of DEFAULT_PLAN_DEFINITIONS) {
    await SubscriptionPlan.findOneAndUpdate(
      { code: definition.code },
      { ...definition, active: true, isPublic: true },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );
  }
};

const ensureBaseSubscriptionForAccount = async ({
  account,
  accountModel,
  source = 'migration',
  session = null,
}) => {
  const basePlanCode = getRoleBasePlanCode(account.role);
  const existingBase = await withSessionQuery(
    UserSubscription.findOne({
      userId: account._id,
      userModel: accountModel,
      category: 'free',
      status: 'active',
    }),
    session
  );

  if (existingBase) {
    return existingBase;
  }

  const basePlan = await withSessionQuery(
    SubscriptionPlan.findOne({
      code: basePlanCode,
      active: true,
    }),
    session
  );

  if (!basePlan) {
    throw new AppError(`Base subscription plan ${basePlanCode} is not configured.`, 500);
  }

  const startsAt = account.createdAt || new Date();
  return saveDocument(
    UserSubscription,
    buildSubscriptionPayload({
      account,
      accountModel,
      planSnapshot: getPlanSnapshot(basePlan),
      billingCycle: 'free',
      amount: 0,
      source,
      startsAt,
      expiresAt: null,
      metadata: {
        reason: 'default-role-plan',
      },
    }),
    session
  );
};

const expireStaleSubscriptions = async ({ account, accountModel }) => {
  await UserSubscription.updateMany(
    {
      userId: account._id,
      userModel: accountModel,
      status: 'active',
      expiresAt: { $ne: null, $lte: new Date() },
    },
    {
      $set: {
        status: 'expired',
        active: false,
      },
    }
  );
};

const getActiveSubscriptions = async ({ account, accountModel }) => {
  await ensureBaseSubscriptionForAccount({ account, accountModel });
  await expireStaleSubscriptions({ account, accountModel });

  return UserSubscription.find({
    userId: account._id,
    userModel: accountModel,
    status: 'active',
    $or: [
      { expiresAt: null },
      { expiresAt: { $gt: new Date() } },
    ],
  })
    .sort({ createdAt: -1 })
    .lean();
};

const getStorageUsageBytes = async ({ account }) => {
  const [result] = await File.aggregate([
    {
      $match: {
        uploadedBy: account._id,
      },
    },
    {
      $project: {
        effectiveSize: {
          $cond: [
            { $gt: [{ $ifNull: ['$size', 0] }, 0] },
            { $ifNull: ['$size', 0] },
            { $ifNull: ['$fileSize', 0] },
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        totalBytes: { $sum: '$effectiveSize' },
      },
    },
  ]);

  return Number(result?.totalBytes || 0);
};

const buildSubscriptionSummary = async ({ account, accountModel }) => {
  const subscriptions = await getActiveSubscriptions({ account, accountModel });
  const basePlanCode = getRoleBasePlanCode(account.role);
  const usedBytes = await getStorageUsageBytes({ account });

  const baseSubscription =
    subscriptions.find((subscription) => subscription.planCode === basePlanCode) ||
    subscriptions.find((subscription) => subscription.category === 'free') ||
    null;

  const enterpriseSubscription =
    subscriptions.find((subscription) => subscription.category === 'enterprise') || null;

  const addonSubscriptions = subscriptions.filter((subscription) => subscription.category === 'addon');
  const addonStorageGb = addonSubscriptions.reduce(
    (total, subscription) => total + Number(subscription.storageGb || 0),
    0
  );

  const effectiveStorageGb = enterpriseSubscription
    ? Number(enterpriseSubscription.storageGb || 0) + addonStorageGb
    : Number(baseSubscription?.storageGb || 0) + addonStorageGb;

  const uploadSpeedLabel = enterpriseSubscription?.uploadSpeedLabel || baseSubscription?.uploadSpeedLabel || 'Role based';
  const currentPlanName = enterpriseSubscription?.planName || baseSubscription?.planName || 'Free Plan';
  const currentPlanCode = enterpriseSubscription?.planCode || baseSubscription?.planCode || basePlanCode;
  const currentPlanCategory = enterpriseSubscription?.category || baseSubscription?.category || 'free';
  const expiryCandidates = [enterpriseSubscription?.expiresAt]
    .concat(addonSubscriptions.map((subscription) => subscription.expiresAt))
    .filter(Boolean)
    .map((value) => new Date(value))
    .sort((left, right) => left.getTime() - right.getTime());
  const startCandidates = [enterpriseSubscription?.startsAt || enterpriseSubscription?.startDate]
    .concat(addonSubscriptions.map((subscription) => subscription.startsAt || subscription.startDate))
    .filter(Boolean)
    .map((value) => new Date(value))
    .sort((left, right) => left.getTime() - right.getTime());
  const currentCycle = enterpriseSubscription?.billingCycle || addonSubscriptions[0]?.billingCycle || 'free';
  const storageLimitBytes = effectiveStorageGb * GB_IN_BYTES;
  const remainingBytes = Math.max(storageLimitBytes - usedBytes, 0);
  const usagePercent = storageLimitBytes > 0
    ? Math.min(100, Math.round((usedBytes / storageLimitBytes) * 100))
    : 0;

  return {
    currentPlanCode,
    currentPlanName,
    currentPlanCategory,
    currentPlan: currentPlanName,
    billingCycle: currentCycle,
    billingType: currentCycle,
    storageLimitGb: effectiveStorageGb,
    storageLimit: effectiveStorageGb,
    storageLimitBytes,
    uploadSpeedLabel,
    uploadSpeed: uploadSpeedLabel,
    priorityAccess: Boolean(enterpriseSubscription?.priorityAccess),
    enterprise: Boolean(enterpriseSubscription),
    enterpriseBadge: enterpriseSubscription ? 'Enterprise' : '',
    usedBytes,
    remainingBytes,
    usagePercent,
    startDate: startCandidates[0] || baseSubscription?.startsAt || baseSubscription?.startDate || account.createdAt || null,
    expiresAt: expiryCandidates[0] || null,
    expiryDate: expiryCandidates[0] || null,
    active: true,
    addonSubscriptions,
    activeSubscriptions: subscriptions,
  };
};

const assertStorageCapacity = async ({
  account,
  accountModel,
  additionalBytes,
  replaceExistingBytes = 0,
}) => {
  const summary = await buildSubscriptionSummary({ account, accountModel });
  const projectedUsage = summary.usedBytes - Number(replaceExistingBytes || 0) + Number(additionalBytes || 0);

  if (projectedUsage > summary.storageLimitBytes) {
    throw new AppError(
      `Storage limit exceeded. Your ${summary.currentPlanName} allows ${summary.storageLimitGb} GB, and this upload would exceed that quota.`,
      403,
      {
        storageLimitBytes: summary.storageLimitBytes,
        usedBytes: summary.usedBytes,
        projectedUsage,
      }
    );
  }

  return summary;
};

const validatePlanEligibility = (plan, role) => {
  if (!plan || !plan.active) {
    throw new AppError('Selected plan is not available.', 404);
  }

  if (!Array.isArray(plan.roleEligibility) || !plan.roleEligibility.includes(role)) {
    throw new AppError('This plan is not available for your role.', 403);
  }
};

const cancelActiveSubscriptionsByCategory = async ({
  account,
  accountModel,
  category,
  session = null,
}) => {
  await UserSubscription.updateMany(
    {
      userId: account._id,
      userModel: accountModel,
      category,
      status: 'active',
    },
    {
      $set: {
        status: 'cancelled',
        active: false,
        cancelledAt: new Date(),
      },
    },
    session ? { session } : undefined
  );
};

const createSubscriptionFromPlanSnapshot = async ({
  account,
  accountModel,
  planSnapshot,
  billingCycle,
  amount,
  source = 'upgrade',
  transactionReference = '',
  metadata = {},
  session = null,
}) => {
  if (planSnapshot.category === 'enterprise') {
    await cancelActiveSubscriptionsByCategory({
      account,
      accountModel,
      category: 'enterprise',
      session,
    });
  }

  const startsAt = new Date();
  const expiresAt = getExpiryDate(billingCycle, startsAt);

  return saveDocument(
    UserSubscription,
    buildSubscriptionPayload({
      account,
      accountModel,
      planSnapshot,
      billingCycle,
      amount,
      source,
      startsAt,
      expiresAt,
      transactionReference,
      metadata,
    }),
    session
  );
};

const createPaymentRecord = async ({
  account,
  accountModel,
  role,
  plan,
  subscription,
  amount,
  billingCycle,
  provider = 'internal',
  paymentMethod = 'internal',
  transactionReference = '',
  requestToken = '',
  status = 'completed',
  submittedAt = new Date(),
  reviewedAt = null,
  reviewedBy = null,
  verificationNotes = '',
  rejectionReason = '',
  metadata = {},
  session = null,
}) => {
  const planSnapshot = getPlanSnapshot(plan);

  return saveDocument(
    Payment,
    {
      userId: account._id,
      userModel: accountModel,
      role,
      planId: planSnapshot.planId,
      subscriptionId: subscription?._id || null,
      planCode: planSnapshot.planCode,
      planName: planSnapshot.planName,
      planCategory: planSnapshot.category,
      storageGb: planSnapshot.storageGb,
      uploadSpeedLabel: planSnapshot.uploadSpeedLabel,
      priorityAccess: planSnapshot.priorityAccess || false,
      amount,
      currency: planSnapshot.currency || DEFAULT_CURRENCY,
      billingCycle,
      status,
      provider,
      paymentMethod,
      requestToken,
      transactionReference,
      submittedAt,
      paidAt: submittedAt,
      reviewedAt,
      verifiedById: reviewedBy?._id || null,
      verifiedByRole: reviewedBy?.role || '',
      verifiedByModel: reviewedBy?.userModel || '',
      verificationNotes,
      rejectionReason,
      metadata,
    },
    session
  );
};

const activatePlanForAccount = async ({
  account,
  accountModel,
  planCode,
  billingCycle = 'monthly',
  source = 'upgrade',
  provider = 'internal',
  paymentMethod = 'internal',
  transactionReference = '',
}) => {
  const plan = await SubscriptionPlan.findOne({
    code: planCode,
    active: true,
  });

  validatePlanEligibility(plan, account.role);
  await ensureBaseSubscriptionForAccount({ account, accountModel });

  if (plan.category === 'free') {
    return buildSubscriptionSummary({ account, accountModel });
  }

  if (!['monthly', 'yearly'].includes(billingCycle)) {
    throw new AppError('Billing cycle must be monthly or yearly.', 400);
  }

  const amount = getCyclePrice(plan, billingCycle);
  const planSnapshot = getPlanSnapshot(plan);
  const subscription = await createSubscriptionFromPlanSnapshot({
    account,
    accountModel,
    planSnapshot,
    billingCycle,
    amount,
    source,
    transactionReference,
  });

  await createPaymentRecord({
    account,
    accountModel,
    role: account.role,
    plan: planSnapshot,
    subscription,
    amount,
    billingCycle,
    provider,
    paymentMethod,
    transactionReference,
    status: 'completed',
  });

  return buildSubscriptionSummary({ account, accountModel });
};

const getPlanCatalog = async () => {
  const plans = await SubscriptionPlan.find({
    active: true,
    isPublic: true,
  })
    .sort({ sortOrder: 1, createdAt: 1 })
    .lean();

  return plans.reduce(
    (accumulator, plan) => {
      accumulator[plan.category].push(plan);
      return accumulator;
    },
    {
      free: [],
      addon: [],
      enterprise: [],
    }
  );
};

const getSubscriptionHistory = async ({ account, accountModel }) => {
  const [subscriptions, payments] = await Promise.all([
    UserSubscription.find({
      userId: account._id,
      userModel: accountModel,
    })
      .sort({ createdAt: -1 })
      .lean(),
    Payment.find({
      userId: account._id,
      userModel: accountModel,
    })
      .sort({ createdAt: -1, submittedAt: -1 })
      .lean(),
  ]);

  return {
    subscriptions,
    payments,
  };
};

const migrateLegacyAccountsToDefaultPlans = async ({ accounts }) => {
  for (const account of accounts) {
    if (!account?._id || !account?.role) {
      continue;
    }

    await ensureBaseSubscriptionForAccount({
      account,
      accountModel: account.userModel || 'User',
      source: 'migration',
    });
  }
};

module.exports = {
  DEFAULT_CURRENCY,
  GB_IN_BYTES,
  activatePlanForAccount,
  assertStorageCapacity,
  buildSubscriptionSummary,
  cancelActiveSubscriptionsByCategory,
  createPaymentRecord,
  createSubscriptionFromPlanSnapshot,
  ensureBaseSubscriptionForAccount,
  getCyclePrice,
  getExpiryDate,
  getPlanCatalog,
  getPlanSnapshot,
  getRoleBasePlanCode,
  getStorageUsageBytes,
  getSubscriptionHistory,
  migrateLegacyAccountsToDefaultPlans,
  seedDefaultSubscriptionPlans,
  validatePlanEligibility,
};
