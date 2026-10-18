const express = require('express');
const { upload } = require('../config/upload');
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');
const { createRateLimiter } = require('../middleware/rateLimit');
const { getMyIp } = require('../controllers/authController');
const {
  createManagerTask,
  getManagerStats,
  getManagerTasks,
  getTeamMembers,
  getActivityLogs,
} = require('../controllers/managerController');
const {
  getManagerFiles,
  uploadFile,
} = require('../controllers/fileController');
const {
  getScopedThreatAnalytics,
  getScopedThreatHistory,
  streamThreatEvents,
} = require('../controllers/threatAnalyticsController');

const router = express.Router();
const uploadLimiter = createRateLimiter({
  key: 'manager-secure-upload',
  max: 12,
  windowMs: 15 * 60 * 1000,
  message: 'Upload throttling is active. Please wait before uploading again.',
  keyGenerator: (req) => req.user?.id || req.ip,
});
const fileUploadMiddleware = upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'files', maxCount: 10 },
]);

router.use(authMiddleware);
router.use(roleMiddleware('manager', 'admin'));

router.get('/stats', getManagerStats);
router.get('/team-members', getTeamMembers);
router.get('/activity-logs', getActivityLogs);
router.get('/tasks', getManagerTasks);
router.post('/tasks', createManagerTask);
router.post('/files/upload', uploadLimiter, fileUploadMiddleware, uploadFile);
router.get('/files', getManagerFiles);
router.get('/threat-analytics', getScopedThreatAnalytics);
router.get('/threat-history', getScopedThreatHistory);
router.get('/threat-stream', streamThreatEvents);
router.get('/my-ip', getMyIp);

module.exports = router;
