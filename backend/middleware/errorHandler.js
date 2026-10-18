const multer = require('multer');

const {
  DEFAULT_MAX_FILE_SIZE_MB,
  PROFILE_IMAGE_MAX_SIZE_BYTES,
  MAX_FILE_SIZE_BYTES,
} = require('../constants/upload');
const AppError = require('../utils/appError');

const PROFILE_IMAGE_MAX_FILE_SIZE_MB = PROFILE_IMAGE_MAX_SIZE_BYTES / (1024 * 1024);
const GENERAL_FILE_MAX_FILE_SIZE_MB = MAX_FILE_SIZE_BYTES / (1024 * 1024);

const notFoundHandler = (req, res) => {
  if (req.accepts('html')) {
    return res.status(404).sendFile(require('path').join(__dirname, '..', '..', 'public', 'index.html'));
  }

  return res.status(404).json({
    success: false,
    message: 'Route not found',
  });
};

const mapMulterError = (error) => {
  if (!(error instanceof multer.MulterError)) {
    return error;
  }

  if (error.code === 'LIMIT_FILE_SIZE') {
    return new AppError(
      `File size exceeds the allowed limit. General uploads support up to ${GENERAL_FILE_MAX_FILE_SIZE_MB} MB and profile images support up to ${PROFILE_IMAGE_MAX_FILE_SIZE_MB} MB.`,
      400
    );
  }

  if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
    return new AppError('The upload payload contains too many files or unsupported fields.', 400);
  }

  return new AppError(error.message || 'File upload failed', 400);
};

const errorHandler = (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const normalizedError = mapMulterError(error);
  const statusCode = normalizedError.statusCode || normalizedError.status || 500;
  const shouldExposeStack = process.env.NODE_ENV !== 'production';

  if (process.env.NODE_ENV === 'production') {
    console.error(`[ERROR] ${normalizedError.message}`);
  } else {
    console.error(normalizedError);
  }

  const response = {
    success: false,
    message: normalizedError.message || 'Internal Server Error',
  };

  if (normalizedError instanceof AppError && normalizedError.details) {
    response.details = normalizedError.details;
  }

  if (shouldExposeStack && normalizedError.stack) {
    response.stack = normalizedError.stack;
  }

  return res.status(statusCode).json(response);
};

module.exports = {
  errorHandler,
  notFoundHandler,
};
