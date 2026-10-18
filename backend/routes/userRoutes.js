const express = require('express');
const User = require('../models/User');
const Task = require('../models/Task');
const LoginActivity = require('../models/LoginActivity');
const { upload } = require('../config/upload');
const authMiddleware = require('../middleware/authMiddleware');
const { createRateLimiter } = require('../middleware/rateLimit');
const { getCurrentUser, getMyIp } = require('../controllers/authController');
const {
  uploadFile,
  getMyFiles,
  deleteFile,
} = require('../controllers/fileController');
const {
  getScopedThreatAnalytics,
  getScopedThreatHistory,
  streamThreatEvents,
} = require('../controllers/threatAnalyticsController');

const router = express.Router();
const uploadLimiter = createRateLimiter({
  key: 'user-secure-upload',
  max: 10,
  windowMs: 15 * 60 * 1000,
  message: 'Upload throttling is active. Please wait before uploading again.',
  keyGenerator: (req) => req.user?.id || req.ip,
});
const fileUploadMiddleware = upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'files', maxCount: 10 },
]);

// All routes require authentication
router.use(authMiddleware);

// GET /api/user/profile - Get current user profile (also serves as /api/user/me)
router.get('/profile', getCurrentUser);

// GET /api/user/last-login - Get last login activity
router.get('/last-login', async (req, res) => {
  try {
    const lastActivity = await LoginActivity.findOne({
      userId: req.user._id,
      status: 'success',
    }).sort({ loginAt: -1 }).lean();

    if (!lastActivity) {
      return res.status(200).json({
        success: true,
        lastLogin: null,
        ipAddress: null,
      });
    }

    return res.status(200).json({
      success: true,
      lastLogin: lastActivity.loginAt,
      ipAddress: lastActivity.ipAddress,
      device: lastActivity.deviceName || lastActivity.device,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch last login',
    });
  }
});

// GET /api/user/activity - Get login activity for current user
router.get('/activity', async (req, res) => {
  try {
    const { limit = 10 } = req.query;
    
    const activities = await LoginActivity.find({ userId: req.user._id })
      .sort({ loginAt: -1 })
      .limit(parseInt(limit))
      .lean();

    return res.status(200).json({
      success: true,
      activities,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch activity',
    });
  }
});

// GET /api/user/tasks - Get all tasks assigned TO the logged-in user (from manager)
router.get('/tasks', async (req, res) => {
  try {
    // Get tasks where the user is the assignee (from manager)
    const tasks = await Task.find({ assignedTo: req.user._id })
      .populate('assignedBy', 'name email username')
      .sort({ status: 1, createdAt: -1 }); // Pending first, then by date
    
    return res.status(200).json({
      success: true,
      tasks,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch tasks',
    });
  }
});

// POST /api/user/tasks - Disabled: Users cannot create tasks, only managers can assign tasks
// router.post('/tasks', async (req, res) => {
//   return res.status(403).json({ success: false, message: 'Users cannot create tasks. Contact your manager.' });
// });

// PATCH /api/user/tasks/:id/complete - Mark task as completed
router.patch('/tasks/:id/complete', async (req, res) => {
  try {
    const task = await Task.findOne({
      _id: req.params.id,
      assignedTo: req.user._id,
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found',
      });
    }

    task.status = 'completed';
    task.completedAt = new Date();
    await task.save();

    return res.status(200).json({
      success: true,
      task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to complete task',
    });
  }
});

// PATCH /api/user/tasks/:id/reopen - Reopen a completed task
router.patch('/tasks/:id/reopen', async (req, res) => {
  try {
    const task = await Task.findOne({
      _id: req.params.id,
      assignedTo: req.user._id,
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found',
      });
    }

    task.status = 'pending';
    await task.save();

    return res.status(200).json({
      success: true,
      task,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to reopen task',
    });
  }
});

// DELETE /api/user/tasks/:id - Delete a task
router.delete('/tasks/:id', async (req, res) => {
  try {
    const task = await Task.findOneAndDelete({
      _id: req.params.id,
      userId: req.user._id,
    });

    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Task deleted successfully',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to delete task',
    });
  }
});

// Upload file (user)
router.post('/files/upload', uploadLimiter, fileUploadMiddleware, uploadFile);

// GET user own files
router.get('/files', getMyFiles);
router.get('/threat-analytics', getScopedThreatAnalytics);
router.get('/threat-history', getScopedThreatHistory);
router.get('/threat-stream', streamThreatEvents);

// DELETE own file
router.delete('/files/:id', deleteFile);

// GET current IP of logged in user
router.get('/my-ip', getMyIp);

module.exports = router;
