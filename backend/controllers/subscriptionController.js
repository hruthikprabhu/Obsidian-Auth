const AppError = require('../utils/appError');
const { findAccountById, getAccountModelName } = require('../utils/accountLookup');
const {
  buildSubscriptionSummary,
  getPlanCatalog,
  getSubscriptionHistory,
} = require('../services/subscriptionService');

const getPublicPlans = async (req, res, next) => {
  try {
    const catalog = await getPlanCatalog();
    return res.status(200).json({
      success: true,
      catalog,
    });
  } catch (error) {
    return next(error);
  }
};

const getMySubscription = async (req, res, next) => {
  try {
    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      throw new AppError('Account not found', 404);
    }

    const summary = await buildSubscriptionSummary({
      account,
      accountModel: req.user.userModel || getAccountModelName(account),
    });

    return res.status(200).json({
      success: true,
      subscription: summary,
    });
  } catch (error) {
    return next(error);
  }
};

const getMySubscriptionHistory = async (req, res, next) => {
  try {
    const account = await findAccountById(req.user.role, req.user.id);
    if (!account) {
      throw new AppError('Account not found', 404);
    }

    const history = await getSubscriptionHistory({
      account,
      accountModel: req.user.userModel || getAccountModelName(account),
    });

    return res.status(200).json({
      success: true,
      history,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getMySubscription,
  getMySubscriptionHistory,
  getPublicPlans,
};
