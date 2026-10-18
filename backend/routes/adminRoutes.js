const express = require('express');
const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const User = require('../models/User');
const LoginActivity = require('../models/LoginActivity');
const authMiddleware = require('../middleware/authMiddleware');
const { createRateLimiter } = require('../middleware/rateLimit');
const roleMiddleware = require('../middleware/roleMiddleware');
const { getMyIp } = require('../controllers/authController');
const { getScannerStatus } = require('../services/malwareScanService');
const {
  assignManager,
  getManagers,
  getTeamStructure,
  getUsers,
  reassignManager,
} = require('../controllers/teamController');
const {
  deleteFile,
  getAdminFilesOverview,
  toggleFileBlocked,
} = require('../controllers/fileController');
const { deleteStoredAsset } = require('../services/storageService');
const {
  getScopedThreatAnalytics,
  getScopedThreatHistory,
  resolveSecurityAlert,
  streamThreatEvents,
} = require('../controllers/threatAnalyticsController');
const {
  approveAdminPayment,
  listAdminPayments,
  rejectAdminPayment,
} = require('../controllers/paymentController');
const adminAnalyticsRoutes = require('./adminAnalyticsRoutes');

const router = express.Router();
const paymentReviewLimiter = createRateLimiter({
  key: 'admin-payment-review',
  max: 20,
  windowMs: 15 * 60 * 1000,
  message: 'Too many payment review actions. Please wait before reviewing more requests.',
  keyGenerator: (req) => req.user?.id || '',
});
const analyticsLimiter = createRateLimiter({
  key: 'admin-analytics',
  max: 320,
  windowMs: 5 * 60 * 1000,
  message: 'Analytics refresh limit reached. Please wait a moment before polling again.',
  keyGenerator: (req) => req.user?.id || req.ip,
});

router.use('/analytics', authMiddleware, roleMiddleware('admin'), analyticsLimiter, adminAnalyticsRoutes);

// GET /api/admin/stats - Returns dashboard statistics
router.get('/stats', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalManagers,
      adminUsers,
      adminAccounts,
      blockedUsers,
      blockedAdmins,
      activeSessions,
      failedLogins,
      blockedLogins,
    ] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      User.countDocuments({ role: 'manager' }),
      User.countDocuments({ role: 'admin' }),
      Admin.countDocuments(),
      User.countDocuments({ isBlocked: true }),
      Admin.countDocuments({ isBlocked: true }),
      LoginActivity.countDocuments({ loginStatus: 'success', loginAt: { $gte: last24h } }),
      LoginActivity.countDocuments({ loginStatus: 'failed' }),
      LoginActivity.countDocuments({ loginStatus: 'blocked' }),
    ]);

    const stats = {
      totalUsers,
      totalManagers,
      totalAdmins: adminUsers + adminAccounts,
      totalAccounts: totalUsers + totalManagers + adminUsers + adminAccounts,
      activeSessions,
      failedLogins,
      blockedLogins,
      blockedAccounts: blockedUsers + blockedAdmins,
    };

    return res.status(200).json({
      success: true,
      stats,
      ...stats,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch stats',
    });
  }
});

router.get('/payments', authMiddleware, roleMiddleware('admin'), listAdminPayments);
router.patch('/payments/:paymentId/approve', authMiddleware, roleMiddleware('admin'), paymentReviewLimiter, approveAdminPayment);
router.patch('/payments/:paymentId/reject', authMiddleware, roleMiddleware('admin'), paymentReviewLimiter, rejectAdminPayment);

// GET /api/admin/recent-logs - Returns last 10 login activities
router.get('/recent-logs', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const logs = await LoginActivity.find()
      .sort({ timestamp: -1 })
      .limit(10)
      .lean();

    const formattedLogs = logs.map((log) => ({
      username: log.username || 'unknown',
      email: log.email || '',
      ipAddress: log.ipAddress || 'N/A',
      device: log.device || 'Desktop',
      browser: log.browser || 'Unknown',
      loginStatus: log.loginStatus,
      timestamp: log.timestamp,
    }));

    return res.status(200).json({
      success: true,
      logs: formattedLogs,
      data: formattedLogs,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch recent logs',
    });
  }
});

// GET /api/admin/security-monitoring - Returns comprehensive security data
router.get('/security-monitoring', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    // Get recent login activities
    const recentActivity = await LoginActivity.find()
      .sort({ timestamp: -1 })
      .limit(30)
      .lean();
    
    // Get blocked users
    const blockedUsers = await User.find({ isBlocked: true })
      .select('-password')
      .lean();
    
    // Get suspicious IPs with failed attempt counts
    const suspiciousIps = await LoginActivity.aggregate([
      { $match: { loginStatus: 'failed' } },
      { $group: {
          _id: '$ipAddress',
          attemptCount: { $sum: 1 },
          lastAttempt: { $max: '$timestamp' }
        }
      },
      { $sort: { attemptCount: -1 } },
      { $limit: 10 },
      { $project: {
          ipAddress: '$_id',
          attemptCount: 1,
          lastAttempt: 1,
          _id: 0
        }
      }
    ]);
    
    // Get security alerts (failed/blocked logins)
    const securityAlerts = await LoginActivity.find({
      loginStatus: { $in: ['failed', 'blocked'] }
    })
      .sort({ timestamp: -1 })
      .limit(20)
      .lean();
    
    return res.status(200).json({
      success: true,
      data: {
        recentActivity: recentActivity.map(a => ({
          username: a.username || 'unknown',
          email: a.email || '',
          ipAddress: a.ipAddress || 'N/A',
          device: a.device || 'Desktop',
          browser: a.browser || 'Unknown',
          loginStatus: a.loginStatus,
          action: a.loginStatus === 'success' ? 'LOGIN' : a.loginStatus === 'failed' ? 'FAILED LOGIN' : 'BLOCKED ACCESS',
          timestamp: a.timestamp
        })),
        blockedUsers,
        suspiciousIps,
        securityAlerts: securityAlerts.map(a => ({
          username: a.username || 'unknown',
          email: a.email || '',
          alertType: a.loginStatus === 'blocked' ? 'Blocked Access' : 'Failed Login',
          loginStatus: a.loginStatus,
          ipAddress: a.ipAddress,
          timestamp: a.timestamp
        }))
      }
    });
  } catch (error) {
    console.error('Security monitoring error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch security monitoring data',
    });
  }
});

// GET /api/admin/check-username - Check if username exists
router.get('/check-username', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) {
      return res.status(400).json({ exists: false });
    }
    
    const existingUser = await User.findOne({ username: username.toLowerCase() });
    return res.status(200).json({ exists: !!existingUser });
  } catch (error) {
    return res.status(500).json({ exists: false });
  }
});

// GET /api/admin/check-email - Check if email exists
router.get('/check-email', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const { email } = req.query;
    if (!email) {
      return res.status(400).json({ exists: false });
    }
    
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    return res.status(200).json({ exists: !!existingUser });
  } catch (error) {
    return res.status(500).json({ exists: false });
  }
});

// POST /api/admin/create-account - Create new admin or manager account
router.post('/create-account', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const { fullName, username, email, password, role } = req.body;

    // Validate required fields
    if (!fullName || !username || !email || !password || !role) {
      return res.status(400).json({
        success: false,
        message: 'Please fill in all fields',
      });
    }

    // Validate role
    if (!['admin', 'manager'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role',
      });
    }

    // Check if username exists
    const existingUsername = await User.findOne({ username: username.toLowerCase() });
    if (existingUsername) {
      return res.status(409).json({
        success: false,
        message: 'USERNAME ALREADY EXISTS',
      });
    }

    // Check if email exists
    const existingEmail = await User.findOne({ email: email.toLowerCase() });
    if (existingEmail) {
      return res.status(409).json({
        success: false,
        message: 'EMAIL ALREADY REGISTERED',
      });
    }

    // Create user
    const newUser = new User({
      name: fullName.trim(),
      username: username.toLowerCase(),
      email: email.toLowerCase(),
      password,
      fullName: fullName.trim(),
      role,
      isActive: true,
    });

    await newUser.save();

    return res.status(201).json({
      success: true,
      message: 'ACCOUNT CREATED SUCCESSFULLY',
      user: {
        id: newUser._id,
        username: newUser.username,
        email: newUser.email,
        fullName: newUser.fullName,
        role: newUser.role,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to create account',
    });
  }
});

// GET /api/admin/security-alerts - Returns last 20 failed/blocked login attempts
router.get('/security-alerts', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const alerts = await LoginActivity.find({
      $or: [{ loginStatus: 'failed' }, { loginStatus: 'blocked' }],
    })
      .sort({ timestamp: -1 })
      .limit(20)
      .lean();

    const formattedAlerts = alerts.map((alert) => ({
      username: alert.username || 'unknown',
      email: alert.email || '',
      alertType: alert.loginStatus === 'blocked' ? 'Blocked Access' : 'Failed Login',
      loginStatus: alert.loginStatus,
      ipAddress: alert.ipAddress,
      timestamp: alert.timestamp,
    }));

    return res.status(200).json({
      success: true,
      data: formattedAlerts,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch security alerts',
    });
  }
});

// GET /api/admin/activity-logs - Returns login activity with optional status filter
router.get('/activity-logs', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const { status } = req.query;
    const query = {};

    if (status && status !== 'all') {
      query.loginStatus = status;
    }

    const activities = await LoginActivity.find(query)
      .sort({ timestamp: -1 })
      .limit(100)
      .lean();

    const formattedActivities = activities.map((activity) => ({
      username: activity.username || 'unknown',
      email: activity.email || '',
      ipAddress: activity.ipAddress || 'N/A',
      device: activity.device || 'Desktop',
      browser: activity.browser || 'Unknown',
      loginStatus: activity.loginStatus,
      timestamp: activity.timestamp,
    }));

    return res.status(200).json({
      success: true,
      data: formattedActivities,
      count: formattedActivities.length,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch activity logs',
    });
  }
});

// GET /api/admin/system-health - Returns system health status
router.get('/system-health', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const dbState = mongoose.connection.readyState === 1 ? 'healthy' : 'warning';
    const scannerStatus = await getScannerStatus();

    return res.status(200).json({
      success: true,
      authService: 'healthy',
      database: dbState,
      apiGateway: 'healthy',
      securityScanner: scannerStatus.healthy ? 'healthy' : 'warning',
      securityScannerMessage: scannerStatus.message,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch system health',
    });
  }
});

// GET /api/admin/blocked-users - Returns all blocked users with pagination
router.get('/blocked-users', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [blockedUsers, total] = await Promise.all([
      User.find({ isBlocked: true })
        .select('-password')
        .lean()
        .skip(skip)
        .limit(limit),
      User.countDocuments({ isBlocked: true }),
    ]);

    return res.status(200).json({
      success: true,
      users: blockedUsers,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch blocked users',
    });
  }
});

// GET /api/admin/suspicious-ips - Returns IPs with multiple failed attempts
router.get('/suspicious-ips', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const suspiciousIps = await LoginActivity.aggregate([
      { $match: { loginStatus: 'failed' } },
      {
        $group: {
          _id: '$ipAddress',
          failedAttempts: { $sum: 1 },
        },
      },
      { $match: { failedAttempts: { $gte: 3 } } },
      { $sort: { failedAttempts: -1 } },
      { $limit: 10 },
    ]);

    const formatted = suspiciousIps.map((ip) => ({
      ipAddress: ip._id || 'Unknown',
      attemptCount: ip.failedAttempts,
      riskLevel: ip.failedAttempts > 10 ? 'HIGH' : ip.failedAttempts > 5 ? 'MEDIUM' : 'LOW',
    }));

    return res.status(200).json({
      success: true,
      data: formatted,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch suspicious IPs',
    });
  }
});

// GET /api/admin/role-counts - Returns count of users by role
router.get('/role-counts', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const [adminCount, adminAccounts, managerCount, userCount] = await Promise.all([
      User.countDocuments({ role: 'admin' }),
      Admin.countDocuments(),
      User.countDocuments({ role: 'manager' }),
      User.countDocuments({ role: 'user' }),
    ]);

    return res.status(200).json({
      success: true,
      counts: {
        admin: adminCount + adminAccounts,
        manager: managerCount,
        user: userCount,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch role counts',
    });
  }
});

// GET /api/admin/managers - Returns all managers with team counts
router.get('/managers', authMiddleware, roleMiddleware('admin'), getManagers);

// GET /api/admin/users - Returns users with optional role filtering
router.get('/users', authMiddleware, roleMiddleware('admin'), getUsers);

// PATCH /api/admin/users/:id/role - Update user role
router.patch('/users/:id/role', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const { role } = req.body;
    const userId = req.params.id;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID format',
      });
    }

    if (!role || !['user', 'manager', 'admin'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role. Must be user, manager, or admin',
      });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { role },
      { new: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    return res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to update user role',
    });
  }
});

// PATCH /api/admin/users/:id/unblock - Unblock a user
router.patch('/users/:id/unblock', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const userId = req.params.id;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID format',
      });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { isBlocked: false, failedAttempts: 0 },
      { new: true }
    ).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    return res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to unblock user',
    });
  }
});

// PATCH /api/admin/users/:id/toggle-status - Toggle user active status
router.patch('/users/:id/toggle-status', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const userId = req.params.id;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID format',
      });
    }

    const user = await User.findById(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Toggle isActive status
    user.isActive = !user.isActive;
    await user.save();

    return res.status(200).json({
      success: true,
      user: {
        _id: user._id,
        isActive: user.isActive,
      },
      message: user.isActive ? 'User activated' : 'User deactivated',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to toggle user status',
    });
  }
});

// DELETE /api/admin/users/:id - Delete a user
router.delete('/users/:id', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const userId = req.params.id;

    // Validate MongoDB ObjectId
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid user ID format',
      });
    }

    const user = await User.findByIdAndDelete(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    if (user.profileImage?.storageKey || user.profileImage?.originalName) {
      try {
        await deleteStoredAsset(
          typeof user.profileImage.toObject === 'function'
            ? user.profileImage.toObject()
            : user.profileImage
        );
      } catch (cleanupError) {
        console.error(`Deleted admin route user profile image cleanup failed: ${cleanupError.message}`);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to delete user',
    });
  }
});

// GET /api/admin/all-tasks - Returns ALL tasks from all managers
router.get('/all-tasks', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const Task = require('../models/Task');
    
    const tasks = await Task.find()
      .populate('assignedTo', 'username email name')
      .populate('assignedBy', 'username email name')
      .sort({ createdAt: -1 })
      .lean();
    
    return res.status(200).json({
      success: true,
      data: tasks
    });
  } catch (err) {
    console.error('All tasks error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
});



// PUT /api/admin/assign-manager - Assign an unassigned user to a manager
router.put('/assign-manager', authMiddleware, roleMiddleware('admin'), assignManager);

// POST /api/admin/assign-member - Backwards-compatible alias
router.post('/assign-member', authMiddleware, roleMiddleware('admin'), assignManager);

// PATCH /api/admin/reassign-member - Reassign a user to another manager
router.patch('/reassign-member', authMiddleware, roleMiddleware('admin'), reassignManager);

// GET all managers with their assigned users
router.get('/team-structure', authMiddleware, roleMiddleware('admin'), getTeamStructure);

// GET all files with stats
router.get('/files', authMiddleware, roleMiddleware('admin'), getAdminFilesOverview);
router.get('/threat-analytics', authMiddleware, roleMiddleware('admin'), getScopedThreatAnalytics);
router.get('/threat-history', authMiddleware, roleMiddleware('admin'), getScopedThreatHistory);
router.get('/threat-stream', authMiddleware, roleMiddleware('admin'), streamThreatEvents);
router.patch('/security-alerts/:id/resolve', authMiddleware, roleMiddleware('admin'), resolveSecurityAlert);

// Block or unblock a file
router.patch('/files/:id/toggle-block', authMiddleware, roleMiddleware('admin'), toggleFileBlocked);

// Delete a file
router.delete('/files/:id', authMiddleware, roleMiddleware('admin'), deleteFile);


// GET current IP of logged in admin
router.get('/my-ip', authMiddleware, roleMiddleware('admin'), getMyIp);

module.exports = router;
