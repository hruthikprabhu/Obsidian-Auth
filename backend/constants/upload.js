const path = require('path');

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const bytesFromMb = (value) => value * 1024 * 1024;

const DEFAULT_MAX_FILE_SIZE_MB = clamp(
  Number(process.env.UPLOAD_MAX_FILE_SIZE_MB) || 15,
  1,
  50
);

const DEFAULT_PROFILE_IMAGE_SIZE_MB = clamp(
  Number(process.env.PROFILE_IMAGE_MAX_FILE_SIZE_MB) || 5,
  1,
  10
);

const MAX_FILES_PER_UPLOAD = clamp(
  Number(process.env.MAX_FILES_PER_UPLOAD) || 10,
  1,
  20
);

const MAX_FILE_SIZE_BYTES = bytesFromMb(DEFAULT_MAX_FILE_SIZE_MB);
const PROFILE_IMAGE_MAX_SIZE_BYTES = bytesFromMb(DEFAULT_PROFILE_IMAGE_SIZE_MB);

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.pdf',
  '.txt',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.mp3',
  '.mp4',
]);

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp']);

const ARCHIVE_EXTENSIONS = new Set([
  '.zip',
  '.rar',
  '.7z',
]);

const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.scr',
  '.js',
  '.vbs',
  '.ps1',
  '.msi',
  '.dll',
  '.com',
  '.jar',
  '.apk',
  '.reg',
  '.hta',
]);

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'application/pdf',
  'application/x-pdf',
  'text/plain',
  'application/msword',
  'application/vnd.ms-powerpoint',
  'application/mspowerpoint',
  'application/powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/mpeg',
  'audio/mp3',
  'video/mp4',
  'application/mp4',
]);

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
]);

const PREVIEWABLE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'audio/mpeg',
  'audio/mp3',
  'video/mp4',
]);

const BLOCKED_EXTENSIONS = new Set([
  ...DANGEROUS_EXTENSIONS,
  '.sh',
  '.html',
  '.htm',
  '.mjs',
  '.cjs',
  '.php',
]);

const BLOCKED_MIME_TYPES = new Set([
  'application/java-archive',
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-msdos-program',
  'application/x-sh',
  'application/x-bat',
  'application/x-msi',
  'application/vnd.microsoft.portable-executable',
  'application/x-ms-shortcut',
  'application/x-dosexec',
  'application/vnd.android.package-archive',
  'application/vnd.microsoft.portable-executable',
  'application/octet-stream',
  'text/html',
  'application/javascript',
  'text/javascript',
  'text/x-vbscript',
]);

const STORAGE_FOLDERS = ['users', 'products', 'documents', 'projects'];
const DEFAULT_STORAGE_FOLDER = 'documents';
const PROFILE_STORAGE_FOLDER = 'users';
const FILE_ACCEPT_ATTRIBUTE = '.jpg,.jpeg,.png,.webp,.gif,.bmp,.pdf,.txt,.doc,.docx,.ppt,.pptx,.mp3,.mp4';
const PROFILE_IMAGE_ACCEPT_ATTRIBUTE = '.jpg,.jpeg,.png,.webp';
const SECURE_TEMP_FILE_MAX_AGE_MS = clamp(
  Number(process.env.SECURE_TEMP_FILE_MAX_AGE_MINUTES) || 45,
  5,
  24 * 60
) * 60 * 1000;
const SECURE_TEMP_CLEANUP_INTERVAL_MS = clamp(
  Number(process.env.SECURE_TEMP_CLEANUP_INTERVAL_MINUTES) || 15,
  5,
  24 * 60
) * 60 * 1000;
const CLAMAV_SCAN_TIMEOUT_MS = clamp(
  Number(process.env.CLAMAV_SCAN_TIMEOUT_MS) || 45_000,
  5_000,
  180_000
);

const getExtension = (filename) =>
  path.extname(String(filename || '')).toLowerCase();

module.exports = {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  ARCHIVE_EXTENSIONS,
  BLOCKED_EXTENSIONS,
  BLOCKED_MIME_TYPES,
  CLAMAV_SCAN_TIMEOUT_MS,
  DEFAULT_MAX_FILE_SIZE_MB,
  DEFAULT_STORAGE_FOLDER,
  DANGEROUS_EXTENSIONS,
  FILE_ACCEPT_ATTRIBUTE,
  getExtension,
  IMAGE_EXTENSIONS,
  IMAGE_MIME_TYPES,
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_SIZE_BYTES,
  PREVIEWABLE_MIME_TYPES,
  PROFILE_IMAGE_ACCEPT_ATTRIBUTE,
  PROFILE_IMAGE_MAX_SIZE_BYTES,
  PROFILE_STORAGE_FOLDER,
  SECURE_TEMP_CLEANUP_INTERVAL_MS,
  SECURE_TEMP_FILE_MAX_AGE_MS,
  STORAGE_FOLDERS,
};
