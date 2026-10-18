const multer = require('multer');

const {
  BLOCKED_EXTENSIONS,
  BLOCKED_MIME_TYPES,
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_SIZE_BYTES,
  PROFILE_IMAGE_MAX_SIZE_BYTES,
  getExtension,
} = require('../constants/upload');
const AppError = require('../utils/appError');
const {
  buildTempUploadFilename,
  getSecureTempDirectory,
} = require('../services/tempFileCleanupService');

const createFileFilter = ({ imageOnly = false } = {}) => (req, file, cb) => {
  if (!imageOnly) {
    req.isSuspicious = false;
    return cb(null, true);
  }

  const extension = getExtension(file.originalname);
  const mimeType = String(file.mimetype || '').toLowerCase();

  if (BLOCKED_EXTENSIONS.has(extension) || BLOCKED_MIME_TYPES.has(mimeType)) {
    return cb(new AppError('This file type is not allowed.', 400));
  }

  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension) || !['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    return cb(
      new AppError('Only JPG, JPEG, PNG, and WEBP images are allowed for profile photos.', 400)
    );
  }

  req.isSuspicious = false;
  return cb(null, true);
};

const tempFileStorage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, getSecureTempDirectory());
  },
  filename(req, file, cb) {
    cb(null, buildTempUploadFilename(file.originalname));
  },
});

const createUploadMiddleware = ({ imageOnly = false, fileSize, storage } = {}) =>
  multer({
    storage: storage || multer.memoryStorage(),
    fileFilter: createFileFilter({ imageOnly }),
    limits: {
      fileSize: fileSize || MAX_FILE_SIZE_BYTES,
      files: imageOnly ? 1 : MAX_FILES_PER_UPLOAD,
    },
  });

const upload = createUploadMiddleware({
  storage: tempFileStorage,
});
const profileImageUpload = createUploadMiddleware({
  imageOnly: true,
  fileSize: PROFILE_IMAGE_MAX_SIZE_BYTES,
  storage: multer.memoryStorage(),
});

module.exports = {
  profileImageUpload,
  upload,
};
