const express = require('express');
const mongoose = require('mongoose');
const File = require('../models/File');
const { upload } = require('../config/upload');
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');
const { createRateLimiter } = require('../middleware/rateLimit');
const {
  deleteFile,
  downloadFile,
  getAllAccessibleFiles,
  getFileCounts,
  getMyFiles,
  getOthersFiles,
  previewFile,
  replaceFile,
  uploadFile,
} = require('../controllers/fileController');
const { canManageFile } = require('../utils/fileAccess');

const router = express.Router();
const uploadLimiter = createRateLimiter({
  key: 'secure-file-upload',
  max: 15,
  windowMs: 15 * 60 * 1000,
  message: 'Upload rate limit exceeded. Please wait before sending more files.',
  keyGenerator: (req) => req.user?.id || req.ip,
});
const fileUploadMiddleware = upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'files', maxCount: 10 },
]);

router.use(authMiddleware);

router.get('/', getAllAccessibleFiles);
router.get('/my-files', getMyFiles);
router.get('/others-files', getOthersFiles);
router.get('/counts', getFileCounts);
router.post('/', uploadLimiter, fileUploadMiddleware, uploadFile);

router.patch('/:id/share', roleMiddleware('manager', 'admin'), async (req, res, next) => {
  try {
    const file = await File.findById(req.params.id);

    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found',
      });
    }

    const allowed = await canManageFile(req.user, file);
    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to share this file',
      });
    }

    const userIds = Array.isArray(req.body?.userIds)
      ? req.body.userIds.filter((userId) => mongoose.Types.ObjectId.isValid(String(userId)))
      : [];

    file.visibleTo = userIds;
    await file.save();

    return res.status(200).json({
      success: true,
      message: 'File sharing updated successfully',
    });
  } catch (error) {
    return next(error);
  }
});

router.patch('/:id', uploadLimiter, fileUploadMiddleware, replaceFile);
router.delete('/:id', deleteFile);
router.get('/:id/preview', previewFile);
router.get('/:id/download', downloadFile);

module.exports = router;
