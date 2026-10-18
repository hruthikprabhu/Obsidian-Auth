const express = require('express');
const {
  register,
  login,
  verifyLoginOtp,
  resendLoginOtp,
  logout,
  listTrustedDevices,
  rememberCurrentDevice,
  removeTrustedDevice,
  deleteProfileImage,
  getMyIp,
  getCurrentUser,
  getMyLoginActivity,
  getAdminOverview,
  getRecentLoginActivity,
  changePassword,
  getAllUsers,
  streamProfileImage,
  updateUser,
  uploadProfileImage,
  deleteUser,
  toggleUserBlock,
} = require('../controllers/authController');
const {
  requestPasswordReset,
  verifyPasswordResetToken,
  resetPassword,
  sendPasswordResetEmail,
} = require('../controllers/resetPasswordController');
const {
  getCsrfToken,
  getPlatformOverview,
} = require('../controllers/publicController');
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');
const { csrfProtection } = require('../middleware/csrfProtection');
const { createRateLimiter } = require('../middleware/rateLimit');
const { profileImageUpload } = require('../config/upload');

const router = express.Router();

const loginLimiter = createRateLimiter({
  key: 'auth-login',
  max: 6,
  windowMs: 15 * 60 * 1000,
  message: 'Too many login attempts. Please wait before trying again.',
});

const registerLimiter = createRateLimiter({
  key: 'auth-register',
  max: 5,
  windowMs: 60 * 60 * 1000,
  message: 'Too many registration attempts. Please try again later.',
});

const passwordResetRequestLimiter = createRateLimiter({
  key: 'auth-password-forgot',
  max: 3,
  windowMs: 15 * 60 * 1000,
  message: 'Too many password reset requests. Please try again later.',
});

const passwordResetSubmitLimiter = createRateLimiter({
  key: 'auth-password-reset',
  max: 6,
  windowMs: 15 * 60 * 1000,
  message: 'Too many password reset attempts. Please request a fresh reset link.',
});

const otpVerifyLimiter = createRateLimiter({
  key: 'auth-login-otp-verify',
  max: 8,
  windowMs: 15 * 60 * 1000,
  message: 'Too many OTP verification attempts. Please sign in again for a fresh code.',
});

const otpResendLimiter = createRateLimiter({
  key: 'auth-login-otp-resend',
  max: 3,
  windowMs: 15 * 60 * 1000,
  message: 'Too many OTP resend attempts. Please wait before trying again.',
});

router.get('/csrf-token', getCsrfToken);
router.get('/platform-overview', getPlatformOverview);
router.get('/password/reset/verify', verifyPasswordResetToken);
router.use(csrfProtection);

router.post('/register', registerLimiter, register);
router.post('/login', loginLimiter, login);
router.post('/login/verify-otp', otpVerifyLimiter, verifyLoginOtp);
router.post('/login/resend-otp', otpResendLimiter, resendLoginOtp);
router.post('/logout', logout);
router.post('/password/forgot', passwordResetRequestLimiter, requestPasswordReset);
router.post('/password/reset', passwordResetSubmitLimiter, resetPassword);
router.post('/password/change', authMiddleware, changePassword);
router.post('/password/reset-email', authMiddleware, passwordResetRequestLimiter, sendPasswordResetEmail);
router.get('/trusted-devices', authMiddleware, listTrustedDevices);
router.post('/trusted-devices/remember-current', authMiddleware, rememberCurrentDevice);
router.delete('/trusted-devices/:deviceId', authMiddleware, removeTrustedDevice);
router.post('/profile-image', authMiddleware, profileImageUpload.single('profileImage'), uploadProfileImage);
router.delete('/profile-image', authMiddleware, deleteProfileImage);
router.get('/profile-image', authMiddleware, streamProfileImage);

// Admin routes
router.get('/admin/users', authMiddleware, roleMiddleware('admin'), getAllUsers);
router.put('/admin/users/:userId', authMiddleware, roleMiddleware('admin'), updateUser);
router.delete('/admin/users/:userId', authMiddleware, roleMiddleware('admin'), deleteUser);
router.post('/admin/users/:userId/toggle-block', authMiddleware, roleMiddleware('admin'), toggleUserBlock);

router.get('/dashboard', authMiddleware, (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Authenticated dashboard route',
    user: req.user,
  });
});

router.get('/me', authMiddleware, getCurrentUser);
router.get('/my-ip', authMiddleware, getMyIp);
router.get('/activity/me', authMiddleware, getMyLoginActivity);
router.get('/admin/overview', authMiddleware, roleMiddleware('admin'), getAdminOverview);
router.get('/admin/recent-logins', authMiddleware, roleMiddleware('admin'), getRecentLoginActivity);

router.get('/admin', authMiddleware, roleMiddleware('admin'), (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Admin-only route access granted',
  });
});

// User profile route
router.get('/user/profile', authMiddleware, getCurrentUser);

module.exports = router;
