const crypto = require('crypto');
const path = require('path');

const {
  DEFAULT_STORAGE_FOLDER,
  IMAGE_EXTENSIONS,
  IMAGE_MIME_TYPES,
  PREVIEWABLE_MIME_TYPES,
  PROFILE_STORAGE_FOLDER,
  STORAGE_FOLDERS,
  getExtension,
} = require('../constants/upload');

const slugify = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const sanitizeOriginalName = (filename) =>
  path.basename(String(filename || 'file')).replace(/[\r\n]/g, '').trim() || 'file';

const buildUniqueFileName = (filename, fallbackBase = 'file') => {
  const extension = getExtension(filename);
  const baseName = slugify(path.basename(filename || fallbackBase, extension)) || fallbackBase;
  const uniqueSuffix = `${Date.now()}-${crypto.randomUUID()}`;
  return `${baseName}-${uniqueSuffix}${extension}`;
};

const resolveStorageFolder = (requestedFolder, fallback = DEFAULT_STORAGE_FOLDER) => {
  const folder = String(requestedFolder || '').trim().toLowerCase();
  return STORAGE_FOLDERS.includes(folder) ? folder : fallback;
};

const buildStorageKey = ({
  folder,
  ownerId,
  role,
  originalName,
  scope = 'file',
  date = new Date(),
}) => {
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const uniqueName = buildUniqueFileName(originalName);
  const normalizedOwnerId = String(ownerId || 'anonymous').trim() || 'anonymous';
  const normalizedRole = String(role || 'user').trim().toLowerCase() || 'user';

  if (scope === 'profile-image') {
    return `${PROFILE_STORAGE_FOLDER}/${normalizedOwnerId}/profile/${uniqueName}`;
  }

  return `${resolveStorageFolder(folder)}/${normalizedRole}/${normalizedOwnerId}/${year}/${month}/${uniqueName}`;
};

const encodeObjectKey = (key) =>
  String(key || '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

const stripWrappedQuotes = (value) =>
  String(value || '').replace(/^"+|"+$/g, '');

const buildInlineFileName = (filename) =>
  sanitizeOriginalName(filename).replace(/["\\]/g, '');

const isImageExtension = (extension) => IMAGE_EXTENSIONS.has(String(extension || '').toLowerCase());

const isImageMimeType = (mimeType) => IMAGE_MIME_TYPES.has(String(mimeType || '').toLowerCase());

const isPreviewableMimeType = (mimeType) =>
  PREVIEWABLE_MIME_TYPES.has(String(mimeType || '').toLowerCase());

module.exports = {
  buildInlineFileName,
  buildStorageKey,
  buildUniqueFileName,
  encodeObjectKey,
  isImageExtension,
  isImageMimeType,
  isPreviewableMimeType,
  resolveStorageFolder,
  sanitizeOriginalName,
  stripWrappedQuotes,
};
