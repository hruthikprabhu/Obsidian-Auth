const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const User = require('../models/User');
const Task = require('../models/Task');
const File = require('../models/File');
const LoginActivity = require('../models/LoginActivity');
const { issueCsrfToken } = require('../middleware/csrfProtection');

const getCsrfToken = (req, res) => {
  const token = issueCsrfToken(req, res);

  return res.status(200).json({
    success: true,
    csrfToken: token,
  });
};

const getPlatformOverview = async (req, res, next) => {
  try {
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const last7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      userCount,
      managerCount,
      userAdmins,
      adminCount,
      taskCount,
      completedTasks,
      pendingTasks,
      fileCount,
      successfulLogins24h,
      blockedAttempts24h,
      failedAttempts7d,
      blockedFiles,
      suspiciousFiles,
    ] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ role: 'manager' }),
      User.countDocuments({ role: 'admin' }),
      Admin.countDocuments(),
      Task.countDocuments(),
      Task.countDocuments({ status: 'completed' }),
      Task.countDocuments({ status: 'pending' }),
      File.countDocuments(),
      LoginActivity.countDocuments({ status: 'success', loginAt: { $gte: last24h } }),
      LoginActivity.countDocuments({ status: 'blocked', loginAt: { $gte: last24h } }),
      LoginActivity.countDocuments({ status: 'failed', loginAt: { $gte: last7d } }),
      File.countDocuments({ isBlocked: true }),
      File.countDocuments({ isSuspicious: true }),
    ]);

    const recentThreats = await LoginActivity.aggregate([
      { $match: { status: { $in: ['failed', 'blocked'] }, loginAt: { $gte: last7d } } },
      {
        $group: {
          _id: {
            dayOfWeek: { $dayOfWeek: '$loginAt' },
          },
          total: { $sum: 1 },
        },
      },
    ]);

    const dayLabels = {
      1: 'Sun',
      2: 'Mon',
      3: 'Tue',
      4: 'Wed',
      5: 'Thu',
      6: 'Fri',
      7: 'Sat',
    };
    const chartMap = new Map(recentThreats.map((item) => [dayLabels[item._id.dayOfWeek], item.total]));
    const dayOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    return res.status(200).json({
      success: true,
      platform: {
        totalIdentities: userCount + managerCount + userAdmins + adminCount,
        users: userCount,
        managers: managerCount,
        admins: userAdmins + adminCount,
        tasks: taskCount,
        completedTasks,
        pendingTasks,
        files: fileCount,
        successfulLogins24h,
        blockedAttempts24h,
        failedAttempts7d,
        blockedFiles,
        suspiciousFiles,
      },
      status: {
        auth: 'Operational',
        monitoring: 'Live',
        emailSecurity: 'Protected',
        database: mongoose.connection.readyState === 1 ? 'Connected' : 'Warning',
      },
      analytics: {
        threatSignals: dayOrder.map((day) => ({
          label: day,
          value: chartMap.get(day) || 0,
        })),
      },
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getCsrfToken,
  getPlatformOverview,
};
