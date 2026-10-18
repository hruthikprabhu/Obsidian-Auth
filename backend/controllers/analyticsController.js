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
} = require('../services/analyticsService');

const buildHandler = (resolver, key) => async (req, res, next) => {
  try {
    const payload = await resolver();
    return res.status(200).json({
      success: true,
      [key]: payload,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getAnalyticsDashboard: buildHandler(getAnalyticsDashboard, 'analytics'),
  getDatabaseHealth: buildHandler(getDatabaseHealth, 'databaseHealth'),
  getDeviceActivity: buildHandler(getDeviceActivity, 'deviceActivity'),
  getFileUploads: buildHandler(getFileUploads, 'fileUploads'),
  getLoginActivity: buildHandler(getLoginActivity, 'loginActivity'),
  getLoginAttempts: buildHandler(getLoginAttempts, 'loginAttempts'),
  getSecurityAlerts: buildHandler(getSecurityAlerts, 'securityAlerts'),
  getSecurityStatus: buildHandler(getSecurityStatus, 'securityStatus'),
  getServerHealth: buildHandler(getServerHealth, 'serverHealth'),
  getStorageUsage: buildHandler(getStorageUsage, 'storageUsage'),
  getSystemOverview: buildHandler(getSystemOverview, 'systemOverview'),
  getSystemPerformance: buildHandler(getSystemPerformance, 'systemPerformance'),
  getTaskStatus: buildHandler(getTaskStatus, 'taskStatus'),
  getUserDistribution: buildHandler(getUserDistribution, 'userDistribution'),
  getUserGrowth: buildHandler(getUserGrowth, 'userGrowth'),
};
