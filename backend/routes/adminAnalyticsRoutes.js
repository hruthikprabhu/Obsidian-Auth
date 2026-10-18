const express = require('express');

const {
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
} = require('../controllers/analyticsController');

const router = express.Router();

router.get('/dashboard', getAnalyticsDashboard);
router.get('/user-distribution', getUserDistribution);
router.get('/login-activity', getLoginActivity);
router.get('/system-overview', getSystemOverview);
router.get('/security-status', getSecurityStatus);
router.get('/database-health', getDatabaseHealth);
router.get('/server-health', getServerHealth);
router.get('/storage-usage', getStorageUsage);
router.get('/task-status', getTaskStatus);
router.get('/file-uploads', getFileUploads);
router.get('/login-attempts', getLoginAttempts);
router.get('/user-growth', getUserGrowth);
router.get('/device-activity', getDeviceActivity);
router.get('/security-alerts', getSecurityAlerts);
router.get('/system-performance', getSystemPerformance);

module.exports = router;
