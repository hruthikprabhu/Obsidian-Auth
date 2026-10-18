const AppError = require('../utils/appError');
const { findAccountById, getAccountModelName } = require('../utils/accountLookup');
const {
  approvePaymentRequest,
  buildCheckoutSummary,
  createManualPaymentRequest,
  getAdminPaymentQueue,
  getPaymentForOwner,
  rejectPaymentRequest,
} = require('../services/paymentService');

const getAccountForRequest = async (req) => {
  const account = await findAccountById(req.user.role, req.user.id);
  if (!account) {
    throw new AppError('Account not found', 404);
  }

  return {
    account,
    accountModel: req.user.userModel || getAccountModelName(account),
  };
};

const getCheckoutDetails = async (req, res, next) => {
  try {
    const { account, accountModel } = await getAccountForRequest(req);
    const checkout = await buildCheckoutSummary({
      account,
      accountModel,
      planCode: String(req.query?.planCode || '').trim(),
      billingCycle: String(req.query?.billingCycle || 'monthly').trim().toLowerCase(),
    });

    return res.status(200).json({
      success: true,
      checkout,
    });
  } catch (error) {
    return next(error);
  }
};

const submitPaymentVerification = async (req, res, next) => {
  try {
    const { account, accountModel } = await getAccountForRequest(req);
    const { payment, checkout } = await createManualPaymentRequest({
      account,
      accountModel,
      planCode: String(req.body?.planCode || '').trim(),
      billingCycle: String(req.body?.billingCycle || 'monthly').trim().toLowerCase(),
      paymentMethod: String(req.body?.paymentMethod || 'upi').trim().toLowerCase(),
      transactionReference:
        req.body?.transactionReference ||
        req.body?.transactionId ||
        req.body?.utr ||
        '',
      clientContext: {
        deviceFingerprint: req.headers['x-device-fingerprint'],
        deviceName: req.headers['x-device-name'],
        timezone: req.headers['x-device-timezone'],
        publicIp: req.headers['x-client-public-ip'],
      },
    });

    return res.status(201).json({
      success: true,
      message: 'Payment proof submitted. It is now pending admin verification.',
      payment,
      checkout,
    });
  } catch (error) {
    return next(error);
  }
};

const getMyPaymentStatus = async (req, res, next) => {
  try {
    const { account, accountModel } = await getAccountForRequest(req);
    const payment = await getPaymentForOwner({
      account,
      accountModel,
      paymentId: req.params.paymentId,
    });

    return res.status(200).json({
      success: true,
      payment,
    });
  } catch (error) {
    return next(error);
  }
};

const listAdminPayments = async (req, res, next) => {
  try {
    const payments = await getAdminPaymentQueue({
      status: req.query?.status || 'pending',
      limit: req.query?.limit || 25,
    });

    return res.status(200).json({
      success: true,
      payments,
    });
  } catch (error) {
    return next(error);
  }
};

const approveAdminPayment = async (req, res, next) => {
  try {
    const result = await approvePaymentRequest({
      paymentId: req.params.paymentId,
      reviewer: req.user,
      notes: req.body?.notes || '',
    });

    return res.status(200).json({
      success: true,
      message: 'Payment approved and subscription activated successfully.',
      payment: result.payment,
      subscription: result.subscription,
      emailSent: result.emailSent,
    });
  } catch (error) {
    return next(error);
  }
};

const rejectAdminPayment = async (req, res, next) => {
  try {
    const result = await rejectPaymentRequest({
      paymentId: req.params.paymentId,
      reviewer: req.user,
      notes: req.body?.notes || '',
    });

    return res.status(200).json({
      success: true,
      message: 'Payment request rejected.',
      payment: result.payment,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  approveAdminPayment,
  getCheckoutDetails,
  getMyPaymentStatus,
  listAdminPayments,
  rejectAdminPayment,
  submitPaymentVerification,
};
