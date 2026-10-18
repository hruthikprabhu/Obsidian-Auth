const FileType = require('file-type');

const {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  BLOCKED_EXTENSIONS,
  BLOCKED_MIME_TYPES,
  DEFAULT_MAX_FILE_SIZE_MB,
  IMAGE_EXTENSIONS,
  IMAGE_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  PROFILE_IMAGE_MAX_SIZE_BYTES,
  getExtension,
} = require('../constants/upload');
const { uploadBufferToS3 } = require('./storageService');
const AppError = require('../utils/appError');
const {
  isImageMimeType,
  resolveStorageFolder,
  sanitizeOriginalName,
} = require('../utils/uploadUtils');

const DOCX_COMPATIBLE_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/zip',
  'application/x-zip-compressed',
]);

const DOC_COMPATIBLE_MIME_TYPES = new Set([
  'application/msword',
  'application/x-cfb',
]);

const PPT_COMPATIBLE_MIME_TYPES = new Set([
  'application/vnd.ms-powerpoint',
  'application/mspowerpoint',
  'application/powerpoint',
  'application/x-cfb',
]);

const PPTX_COMPATIBLE_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
]);

const DANGEROUS_CONTENT_CHECKS = [
  {
    message: 'Executable files are not allowed.',
    matches(buffer) {
      return buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a;
    },
  },
  {
    message: 'Shell script uploads are not allowed.',
    matches(buffer) {
      return buffer.slice(0, 2).toString('utf8') === '#!';
    },
  },
  {
    message: 'HTML files are not allowed.',
    matches(buffer) {
      const snippet = buffer.slice(0, 256).toString('utf8').trim().toLowerCase();
      return snippet.startsWith('<!doctype html') || snippet.startsWith('<html');
    },
  },
];

const detectFileType = async (buffer) => {
  if (typeof FileType.fromBuffer === 'function') {
    return FileType.fromBuffer(buffer);
  }

  if (typeof FileType.fileTypeFromBuffer === 'function') {
    return FileType.fileTypeFromBuffer(buffer);
  }

  return null;
};

const normalizeIncomingFiles = (req) => {
  if (Array.isArray(req.files)) {
    return req.files;
  }

  const files = [];
  if (Array.isArray(req.files?.file)) {
    files.push(...req.files.file);
  }
  if (Array.isArray(req.files?.files)) {
    files.push(...req.files.files);
  }
  if (req.file) {
    files.push(req.file);
  }

  return files;
};

const ensureSafeBuffer = (file) => {
  if (!file?.buffer || !Buffer.isBuffer(file.buffer) || !file.buffer.length) {
    throw new AppError('Uploaded file content could not be read.', 400);
  }

  for (const check of DANGEROUS_CONTENT_CHECKS) {
    if (check.matches(file.buffer)) {
      throw new AppError(check.message, 400);
    }
  }
};

const validateMimeAndExtension = ({ extension, mimeType, imageOnly = false }) => {
  const allowedExtensions = imageOnly ? IMAGE_EXTENSIONS : ALLOWED_EXTENSIONS;
  const allowedMimeTypes = imageOnly ? IMAGE_MIME_TYPES : ALLOWED_MIME_TYPES;

  if (BLOCKED_EXTENSIONS.has(extension) || BLOCKED_MIME_TYPES.has(mimeType)) {
    throw new AppError('This file type is not allowed.', 400);
  }

  if (!allowedExtensions.has(extension) || !allowedMimeTypes.has(mimeType)) {
    throw new AppError(
      imageOnly
        ? 'Only JPG, JPEG, PNG, and WEBP images are allowed.'
        : 'Only JPG, JPEG, PNG, WEBP, GIF, BMP, PDF, TXT, DOC, DOCX, PPT, PPTX, MP3, and MP4 files are allowed.',
      400
    );
  }
};

const validateDetectedType = ({ extension, declaredMimeType, detectedMimeType, imageOnly = false }) => {
  if (!detectedMimeType) {
    return declaredMimeType;
  }

  if (imageOnly && !IMAGE_MIME_TYPES.has(detectedMimeType)) {
    throw new AppError('The uploaded profile image content is invalid.', 400);
  }

  if (ALLOWED_MIME_TYPES.has(detectedMimeType)) {
    return detectedMimeType;
  }

  if (extension === '.docx' && DOCX_COMPATIBLE_MIME_TYPES.has(detectedMimeType)) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  if (extension === '.doc' && DOC_COMPATIBLE_MIME_TYPES.has(detectedMimeType)) {
    return 'application/msword';
  }

  if (extension === '.ppt' && PPT_COMPATIBLE_MIME_TYPES.has(detectedMimeType)) {
    return 'application/vnd.ms-powerpoint';
  }

  if (extension === '.pptx' && PPTX_COMPATIBLE_MIME_TYPES.has(detectedMimeType)) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }

  throw new AppError('The uploaded file content does not match its file type.', 400, {
    extension,
    declaredMimeType,
    detectedMimeType,
  });
};

const validateFileForUpload = async (file, { imageOnly = false } = {}) => {
  const originalName = sanitizeOriginalName(file?.originalname);
  const extension = getExtension(originalName);
  const declaredMimeType = String(file?.mimetype || '').toLowerCase();
  const maxSizeBytes = imageOnly ? PROFILE_IMAGE_MAX_SIZE_BYTES : MAX_FILE_SIZE_BYTES;

  validateMimeAndExtension({
    extension,
    mimeType: declaredMimeType,
    imageOnly,
  });

  if (!Number.isFinite(file?.size) || file.size <= 0) {
    throw new AppError('Empty files cannot be uploaded.', 400);
  }

  if (file.size > maxSizeBytes) {
    throw new AppError(
      imageOnly
        ? `Profile images must be ${(PROFILE_IMAGE_MAX_SIZE_BYTES / (1024 * 1024)).toFixed(0)} MB or smaller.`
        : `Each uploaded file must be ${DEFAULT_MAX_FILE_SIZE_MB} MB or smaller.`,
      400
    );
  }

  ensureSafeBuffer(file);

  const detectedFileType = await detectFileType(file.buffer);
  const normalizedMimeType = validateDetectedType({
    extension,
    declaredMimeType,
    detectedMimeType: detectedFileType?.mime,
    imageOnly,
  });

  return {
    extension,
    isImage: isImageMimeType(normalizedMimeType),
    mimeType: normalizedMimeType,
    originalName,
    size: file.size,
  };
};

const uploadValidatedFile = async ({
  file,
  user,
  folder,
  scope = 'file',
  metadata = {},
  imageOnly = false,
}) => {
  const validatedFile = await validateFileForUpload(file, { imageOnly });
  const resolvedFolder = imageOnly ? 'users' : resolveStorageFolder(folder);

  const storedAsset = await uploadBufferToS3({
    buffer: file.buffer,
    mimeType: validatedFile.mimeType,
    folder: resolvedFolder,
    ownerId: user?.id || user?._id,
    role: user?.role,
    originalName: validatedFile.originalName,
    size: validatedFile.size,
    scope,
    metadata: {
      uploaderid: user?.id || user?._id,
      uploaderrole: user?.role || 'user',
      originalname: validatedFile.originalName,
      ...metadata,
    },
  });

  return {
    ...storedAsset,
    extension: validatedFile.extension,
    fileType: validatedFile.extension.replace('.', '').toUpperCase() || 'FILE',
    isImage: validatedFile.isImage,
    mimeType: validatedFile.mimeType,
    originalName: validatedFile.originalName,
    size: validatedFile.size,
    storageFolder: resolvedFolder,
  };
};

module.exports = {
  normalizeIncomingFiles,
  uploadValidatedFile,
  validateFileForUpload,
};
