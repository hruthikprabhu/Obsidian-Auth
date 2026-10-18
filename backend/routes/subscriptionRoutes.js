const express = require('express');

const authMiddleware = require('../middleware/authMiddleware');
const { createRateLimiter } = require('../middleware/rateLimit');
const {
  getMySubscription,
  getMySubscriptionHistory,
  getPublicPlans,
} = require('../controllers/subscriptionController');
const {
  getCheckoutDetails,
  getMyPaymentStatus,
  submitPaymentVerification,
} = require('../controllers/paymentController');

const router = express.Router();
const paymentSubmissionLimiter = createRateLimiter({
  key: 'subscription-payment-submit',
  max: 6,
  windowMs: 15 * 60 * 1000,
  message: 'Too many payment verification requests. Please wait before trying again.',
  keyGenerator: (req) => req.user?.id || '',
});

router.get('/catalog', getPublicPlans);
router.use(authMiddleware);
router.get('/me', getMySubscription);
router.get('/history', getMySubscriptionHistory);
router.get('/checkout', getCheckoutDetails);
router.get('/payments/:paymentId', getMyPaymentStatus);
router.post('/payments', paymentSubmissionLimiter, submitPaymentVerification);
router.post('/purchase', paymentSubmissionLimiter, submitPaymentVerification);

module.exports = router;
