const crypto = require('crypto');
const mongoose = require('mongoose');
const QRCode = require('qrcode');

const Admin = require('../models/Admin');
const Payment = require('../models/Payment');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const User = require('../models/User');
const AppError = require('../utils/appError');
const securityUtils = require('../utils/security');
const { findAccountById, getAccountDisplayName } = require('../utils/accountLookup');
const {
  DEFAULT_CURRENCY,
  buildSubscriptionSummary,
  createSubscriptionFromPlanSnapshot,
  ensureBaseSubscriptionForAccount,
  getCyclePrice,
  getExpiryDate,
  getPlanSnapshot,
  validatePlanEligibility,
} = require('./subscriptionService');
const { sendSubscriptionUpgradeEmail } = require('../utils/mailer');

const SUPPORTED_PAYMENT_METHODS = new Set(['upi', 'qr']);
const PAYMENT_REVIEW_STATUSES = new Set(['pending', 'completed', 'rejected']);
const DEFAULT_STATIC_QR_PATH = '/payment-qr.png';

let transactionSupportPromise = null;

const sanitizeText = (value, maxLength) => securityUtils.sanitizeText(value, maxLength);

const normalizeBillingCycle = (value) => {
  const normalized = String(value || 'monthly').trim().toLowerCase();
  if (!['monthly', 'yearly'].includes(normalized)) {
    throw new AppError('Billing cycle must be monthly or yearly.', 400);
  }

  return normalized;
};

const normalizePaymentMethod = (value) => {
  const normalized = String(value || 'upi').trim().toLowerCase();
  if (!SUPPORTED_PAYMENT_METHODS.has(normalized)) {
    throw new AppError('Payment method must be UPI or QR.', 400);
  }

  return normalized;
};

const normalizeTransactionReference = (value) =>
  String(value || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

const validateTransactionReference = (value) => {
  const normalized = normalizeTransactionReference(value);
  if (!normalized) {
    throw new AppError('Transaction ID or UTR is required.', 400);
  }

  if (!/^[A-Z0-9._-]{8,40}$/.test(normalized)) {
    throw new AppError('Enter a valid UTR or transaction ID between 8 and 40 characters.', 400);
  }

  return normalized;
};

const getPaymentConfig = () => ({
  upiId: sanitizeText(process.env.PAYMENT_UPI_ID || process.env.UPI_ID || '', 120),
  payeeName: sanitizeText(process.env.PAYMENT_UPI_NAME || process.env.UPI_NAME || 'ObsidianAuth', 80),
  qrImageUrl: sanitizeText(
    process.env.PAYMENT_QR_IMAGE_URL ||
    process.env.UPI_QR_IMAGE_URL ||
    DEFAULT_STATIC_QR_PATH,
    500
  ),
  supportEmail: sanitizeText(
    process.env.PAYMENT_SUPPORT_EMAIL ||
    process.env.SMTP_EMAIL ||
    process.env.EMAIL_USER ||
    'support@obsidianauth.local',
    160
  ),
});

const buildUpiDeepLink = ({
  upiId,
  payeeName,
  amount,
  planName,
  account,
  billingCycle,
}) => {
  if (!upiId) {
    return '';
  }

  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName || 'ObsidianAuth',
    am: Number(amount || 0).toFixed(0),
    cu: DEFAULT_CURRENCY,
    tn: `${planName} | ${account.role} | ${account.email || account.username || account._id} | ${billingCycle}`,
  });

  return `upi://pay?${params.toString()}`;
};

const getProjectedStorageGb = (summary, plan) => {
  const currentStorageGb = Number(summary?.storageLimitGb || 0);
  const addonStorageGb = Array.isArray(summary?.addonSubscriptions)
    ? summary.addonSubscriptions.reduce((total, subscription) => total + Number(subscription.storageGb || 0), 0)
    : 0;

  if (plan.category === 'enterprise') {
    return Number(plan.storageGb || 0) + addonStorageGb;
  }

  return currentStorageGb + Number(plan.storageGb || 0);
};

const buildCheckoutSummary = async ({
  account,
  accountModel,
  planCode,
  billingCycle,
}) => {
  const normalizedBillingCycle = normalizeBillingCycle(billingCycle);
  const plan = await SubscriptionPlan.findOne({
    code: String(planCode || '').trim(),
    active: true,
    isPublic: true,
  }).lean();

  validatePlanEligibility(plan, account.role);

  if (plan.category === 'free') {
    throw new AppError('The selected free plan does not require payment.', 400);
  }

  await ensureBaseSubscriptionForAccount({ account, accountModel });

  const subscription = await buildSubscriptionSummary({ account, accountModel });
  const amount = getCyclePrice(plan, normalizedBillingCycle);
  const config = getPaymentConfig();
  const upiLink = buildUpiDeepLink({
    upiId: config.upiId,
    payeeName: config.payeeName,
    amount,
    planName: plan.name,
    account,
    billingCycle: normalizedBillingCycle,
  });
  const qrCodeDataUrl = upiLink
    ? await QRCode.toDataURL(upiLink, {
        width: 512,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0B111F',
          light: '#FFFFFF',
        },
      })
    : '';
  const latestPendingPayment = await Payment.findOne({
    userId: account._id,
    userModel: accountModel,
    planCode: plan.code,
    billingCycle: normalizedBillingCycle,
    status: 'pending',
  })
    .sort({ createdAt: -1 })
    .lean();
  const recentPayments = await Payment.find({
    userId: account._id,
    userModel: accountModel,
  })
    .sort({ createdAt: -1 })
    .limit(5)
    .lean();
  const projectedStorageGb = getProjectedStorageGb(subscription, plan);
  const projectedUploadSpeed = plan.category === 'enterprise'
    ? plan.uploadSpeedLabel
    : subscription.uploadSpeedLabel;

  return {
    currentUser: {
      id: String(account._id),
      name: getAccountDisplayName(account),
      email: account.email || '',
      role: account.role,
      userModel: accountModel,
    },
    currentSubscription: subscription,
    selectedPlan: {
      id: String(plan._id),
      planId: plan._id,
      code: plan.code,
      name: plan.name,
      description: plan.description || '',
      category: plan.category,
      storageGb: Number(plan.storageGb || 0),
      uploadSpeedLabel: plan.uploadSpeedLabel || '',
      billingCycle: normalizedBillingCycle,
      finalPrice: amount,
      amount,
      currency: plan.currency || DEFAULT_CURRENCY,
      priorityAccess: Boolean(plan.priorityAccess),
    },
    upgradeDetails: {
      currentPlan: subscription.currentPlanName,
      currentStorageGb: Number(subscription.storageLimitGb || 0),
      addedStorageGb: Number(plan.storageGb || 0),
      projectedStorageGb,
      currentUploadSpeed: subscription.uploadSpeedLabel,
      projectedUploadSpeed,
      activationDate: new Date(),
      projectedExpiryDate: getExpiryDate(normalizedBillingCycle),
      priorityAccessAfterUpgrade: Boolean(
        plan.priorityAccess || subscription.priorityAccess
      ),
    },
    payment: {
      payeeName: config.payeeName,
      upiId: config.upiId,
      upiLink,
      qrImageUrl: config.qrImageUrl,
      qrCodeDataUrl,
      supportEmail: config.supportEmail,
      testAmount: amount,
      latestPendingPayment,
      recentPayments,
      isConfigured: Boolean(config.upiId),
    },
  };
};

const isTransactionSupported = async () => {
  if (!transactionSupportPromise) {
    transactionSupportPromise = mongoose.connection.db
      .admin()
      .command({ hello: 1 })
      .then((result) => Boolean(result?.setName || result?.msg === 'isdbgrid'))
      .catch(() => false);
  }

  return transactionSupportPromise;
};

const runWithOptionalTransaction = async (handler) => {
  const supported = await isTransactionSupported();
  if (!supported) {
    return handler(null);
  }

  const session = await mongoose.startSession();
  try {
    let output;
    await session.withTransaction(async () => {
      output = await handler(session);
    });
    return output;
  } finally {
    await session.endSession();
  }
};

const createManualPaymentRequest = async ({
  account,
  accountModel,
  planCode,
  billingCycle,
  paymentMethod,
  transactionReference,
  clientContext = {},
}) => {
  const checkout = await buildCheckoutSummary({
    account,
    accountModel,
    planCode,
    billingCycle,
  });
  const normalizedReference = validateTransactionReference(transactionReference);
  const normalizedMethod = normalizePaymentMethod(paymentMethod);
  const requestToken = crypto.randomUUID();

  const duplicateReference = await Payment.findOne({
    transactionReference: normalizedReference,
  }).lean();

  if (duplicateReference) {
    throw new AppError('This transaction ID or UTR has already been submitted.', 409);
  }

  const existingPending = await Payment.findOne({
    userId: account._id,
    userModel: accountModel,
    planCode: checkout.selectedPlan.code,
    billingCycle: checkout.selectedPlan.billingCycle,
    status: 'pending',
  }).lean();

  if (existingPending) {
    throw new AppError('A payment verification request for this plan is already pending admin approval.', 409, {
      paymentId: existingPending._id,
    });
  }

  let payment;
  try {
    payment = await Payment.create({
      userId: account._id,
      userModel: accountModel,
      role: account.role,
      planId: checkout.selectedPlan.planId || checkout.selectedPlan._id || checkout.selectedPlan.id || null,
      planCode: checkout.selectedPlan.code,
      planName: checkout.selectedPlan.name,
      planCategory: checkout.selectedPlan.category,
      storageGb: checkout.selectedPlan.storageGb,
      uploadSpeedLabel: checkout.selectedPlan.uploadSpeedLabel,
      priorityAccess: checkout.selectedPlan.priorityAccess || false,
      amount: checkout.selectedPlan.amount,
      currency: checkout.selectedPlan.currency || DEFAULT_CURRENCY,
      billingCycle: checkout.selectedPlan.billingCycle,
      status: 'pending',
      provider: 'manual',
      paymentMethod: normalizedMethod,
      requestToken,
      transactionReference: normalizedReference,
      submittedAt: new Date(),
      paidAt: new Date(),
      metadata: {
        submittedByName: getAccountDisplayName(account),
        submittedByEmail: account.email || '',
        clientContext: {
          deviceFingerprint: sanitizeText(clientContext.deviceFingerprint || '', 120),
          deviceName: sanitizeText(clientContext.deviceName || '', 120),
          timezone: sanitizeText(clientContext.timezone || '', 80),
          publicIp: sanitizeText(clientContext.publicIp || '', 80),
        },
      },
    });
  } catch (error) {
    if (error && error.code === 11000) {
      throw new AppError('This payment proof was already submitted.', 409);
    }

    throw new AppError('Unable to save this payment verification request.', 500);
  }

  return {
    payment,
    checkout,
  };
};

const getPaymentForOwner = async ({ account, accountModel, paymentId }) => {
  const payment = await Payment.findOne({
    _id: paymentId,
    userId: account._id,
    userModel: accountModel,
  }).lean();

  if (!payment) {
    throw new AppError('Payment request not found.', 404);
  }

  return payment;
};

const getAdminPaymentQueue = async ({ status, limit = 25 }) => {
  const normalizedStatuses = String(status || 'pending')
    .split(',')
    .map((value) => String(value || '').trim().toLowerCase())
    .filter((value) => PAYMENT_REVIEW_STATUSES.has(value));

  const query = normalizedStatuses.length
    ? { status: { $in: normalizedStatuses } }
    : {};
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);

  const payments = await Payment.find(query)
    .sort({ createdAt: -1, submittedAt: -1 })
    .limit(safeLimit)
    .lean();

  const userIds = [];
  const adminIds = [];

  payments.forEach((payment) => {
    if (payment.userModel === 'Admin') {
      adminIds.push(payment.userId);
    } else {
      userIds.push(payment.userId);
    }
  });

  const [users, admins] = await Promise.all([
    userIds.length
      ? User.find({ _id: { $in: userIds } })
          .select('name fullName username email role')
          .lean()
      : [],
    adminIds.length
      ? Admin.find({ _id: { $in: adminIds } })
          .select('name email role')
          .lean()
      : [],
  ]);

  const accountMap = new Map();
  users.forEach((user) => {
    accountMap.set(`User:${String(user._id)}`, user);
  });
  admins.forEach((admin) => {
    accountMap.set(`Admin:${String(admin._id)}`, admin);
  });

  return payments.map((payment) => {
    const account = accountMap.get(`${payment.userModel}:${String(payment.userId)}`) || {};
    return {
      ...payment,
      user: {
        id: String(payment.userId),
        name: getAccountDisplayName(account),
        email: account.email || '',
        role: payment.role,
        userModel: payment.userModel,
      },
    };
  });
};

const reviewPaymentCore = async ({
  paymentId,
  reviewer,
  nextStatus,
  notes,
}) => {
  const reviewNotes = sanitizeText(notes || '', 400);

  return runWithOptionalTransaction(async (session) => {
    const payment = await (session
      ? Payment.findById(paymentId).session(session)
      : Payment.findById(paymentId));

    if (!payment) {
      throw new AppError('Payment request not found.', 404);
    }

    if (payment.status !== 'pending') {
      throw new AppError('This payment request has already been reviewed.', 409);
    }

    if (nextStatus === 'rejected') {
      payment.status = 'rejected';
      payment.reviewedAt = new Date();
      payment.verifiedById = reviewer._id;
      payment.verifiedByRole = reviewer.role || 'admin';
      payment.verifiedByModel = reviewer.userModel || 'Admin';
      payment.verificationNotes = reviewNotes;
      payment.rejectionReason = reviewNotes;
      await payment.save(session ? { session } : undefined);
      return {
        payment: payment.toObject(),
        subscription: null,
        account: null,
      };
    }

    const account = await findAccountById(payment.role, payment.userId);
    if (!account) {
      throw new AppError('The user for this payment request no longer exists.', 404);
    }

    const accountModel = payment.userModel || 'User';
    await ensureBaseSubscriptionForAccount({
      account,
      accountModel,
      source: 'migration',
      session,
    });

    const planSnapshot = getPlanSnapshot(payment);
    const subscription = await createSubscriptionFromPlanSnapshot({
      account,
      accountModel,
      planSnapshot,
      billingCycle: payment.billingCycle,
      amount: Number(payment.amount || 0),
      source: 'manual',
      transactionReference: payment.transactionReference,
      metadata: {
        paymentId: payment._id,
        requestToken: payment.requestToken || '',
      },
      session,
    });

    payment.status = 'completed';
    payment.subscriptionId = subscription._id;
    payment.reviewedAt = new Date();
    payment.verifiedById = reviewer._id;
    payment.verifiedByRole = reviewer.role || 'admin';
    payment.verifiedByModel = reviewer.userModel || 'Admin';
    payment.verificationNotes = reviewNotes;
    payment.rejectionReason = '';
    await payment.save(session ? { session } : undefined);

    return {
      payment: payment.toObject(),
      subscription,
      account,
    };
  });
};

const approvePaymentRequest = async ({ paymentId, reviewer, notes }) => {
  const result = await reviewPaymentCore({
    paymentId,
    reviewer,
    nextStatus: 'completed',
    notes,
  });

  const summary = result.account
    ? await buildSubscriptionSummary({
        account: result.account,
        accountModel: result.payment.userModel || 'User',
      })
    : null;

  let emailSent = false;
  if (result.account?.email && summary) {
    try {
      const mailResult = await sendSubscriptionUpgradeEmail(result.account, {
        role: result.account.role,
        planName: result.payment.planName,
        amount: result.payment.amount,
        currency: result.payment.currency || DEFAULT_CURRENCY,
        storageUpgradedToGb: summary.storageLimitGb,
        activationDate: result.subscription?.startDate || result.subscription?.startsAt || new Date(),
        expiryDate: result.subscription?.expiryDate || result.subscription?.expiresAt || null,
      });
      const acceptedRecipients = Array.isArray(mailResult?.accepted) ? mailResult.accepted : [];
      emailSent = acceptedRecipients.includes(result.account.email);
    } catch (error) {
      console.error(`Subscription upgrade email failed for ${result.account.email}: ${error.message}`);
    }
  }

  return {
    payment: result.payment,
    subscription: summary,
    emailSent,
  };
};

const rejectPaymentRequest = async ({ paymentId, reviewer, notes }) => {
  const result = await reviewPaymentCore({
    paymentId,
    reviewer,
    nextStatus: 'rejected',
    notes,
  });

  return {
    payment: result.payment,
  };
};

module.exports = {
  approvePaymentRequest,
  buildCheckoutSummary,
  createManualPaymentRequest,
  getAdminPaymentQueue,
  getPaymentForOwner,
  normalizeBillingCycle,
  normalizePaymentMethod,
  normalizeTransactionReference,
  rejectPaymentRequest,
  validateTransactionReference,
};
