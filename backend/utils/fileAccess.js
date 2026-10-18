const path = require('path');
const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const User = require('../models/User');
const { isPreviewableMimeType } = require('./uploadUtils');

const normalizeRole = (value) => {
  const role = String(value || 'user').toLowerCase();
  return ['admin', 'manager', 'user'].includes(role) ? role : 'user';
};

const toObjectId = (value) => {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) {
    return value;
  }

  const stringValue = String(value).trim();
  if (!mongoose.Types.ObjectId.isValid(stringValue)) {
    return null;
  }

  return new mongoose.Types.ObjectId(stringValue);
};

const sameId = (left, right) => String(left || '') === String(right || '');

const getManagedUserIds = async (managerId) => {
  const normalizedManagerId = toObjectId(managerId);
  if (!normalizedManagerId) {
    return [];
  }

  return User.find({
    role: 'user',
    managerId: normalizedManagerId,
  }).distinct('_id');
};

const getSharedAccessConditions = (userId, role) => {
  const normalizedUserId = toObjectId(userId);
  if (!normalizedUserId) {
    return [];
  }

  const conditions = [
    { assignedTo: normalizedUserId },
    { visibleTo: normalizedUserId },
    { visibility: 'user' },
  ];

  if (normalizeRole(role) === 'manager') {
    conditions.push({ visibility: 'manager' });
  }

  return conditions;
};

const buildFileAccessQueries = async (user) => {
  const normalizedUserId = toObjectId(user?.id || user?._id);
  const normalizedRole = normalizeRole(user?.role);
  const myFilesQuery = { uploadedBy: normalizedUserId };

  if (normalizedRole === 'admin') {
    return {
      myFilesQuery,
      othersFilesQuery: { uploadedBy: { $ne: normalizedUserId } },
      accessibleFilesQuery: {},
      teamUserIds: [],
      sharedConditions: [],
    };
  }

  const teamUserIds =
    normalizedRole === 'manager'
      ? await getManagedUserIds(normalizedUserId)
      : [];

  const sharedConditions = getSharedAccessConditions(
    normalizedUserId,
    normalizedRole
  );
  const othersConditions = [];

  if (teamUserIds.length) {
    othersConditions.push({ uploadedBy: { $in: teamUserIds } });
  }

  if (sharedConditions.length) {
    othersConditions.push(...sharedConditions);
  }

  return {
    myFilesQuery,
    othersFilesQuery: {
      $and: [
        { uploadedBy: { $ne: normalizedUserId } },
        { $or: othersConditions.length ? othersConditions : [{ _id: null }] },
      ],
    },
    accessibleFilesQuery: {
      $or: [myFilesQuery, ...othersConditions],
    },
    teamUserIds,
    sharedConditions,
  };
};

const getStoredFilename = (file) =>
  String(file?.storedName || file?.filename || file?.storageKey || '').trim();

const getDisplayFileName = (file) =>
  String(
    file?.fileName || file?.originalName || getStoredFilename(file) || 'Untitled'
  ).trim();

const getCreatedAt = (file) => file?.createdAt || file?.uploadedAt || null;

const getFileSize = (file) =>
  Number(file?.fileSize ?? file?.size ?? 0) || 0;

const deriveFileType = (file) => {
  const explicitType = String(file?.fileType || '').trim();
  if (explicitType) {
    return explicitType.toUpperCase();
  }

  const displayName = getDisplayFileName(file);
  const extension = path.extname(displayName).replace('.', '').trim();
  if (extension) {
    return extension.toUpperCase();
  }

  const mimeType = String(file?.mimeType || '').trim();
  if (mimeType.includes('/')) {
    return mimeType.split('/')[1].toUpperCase();
  }

  return 'FILE';
};

const toSummary = (doc, fallback = {}) => ({
  _id: doc?._id || fallback._id || null,
  name:
    doc?.name ||
    doc?.fullName ||
    doc?.username ||
    fallback.name ||
    fallback.email ||
    'Unknown',
  email: doc?.email || fallback.email || '',
  role: normalizeRole(doc?.role || fallback.role),
});

const hasVisibleUser = (file, userId) =>
  Array.isArray(file?.visibleTo) &&
  file.visibleTo.some((entry) => sameId(entry, userId));

const enrichFilesForResponse = async (files = []) => {
  const userUploaderIds = new Set();
  const adminUploaderIds = new Set();
  const managerIds = new Set();
  const assigneeIds = new Set();

  files.forEach((file) => {
    const uploaderId = String(file?.uploadedBy || '').trim();
    const uploaderRole = normalizeRole(file?.role || file?.uploaderRole);

    if (uploaderId) {
      if (uploaderRole === 'admin') {
        adminUploaderIds.add(uploaderId);
      } else {
        userUploaderIds.add(uploaderId);
      }
    }

    if (file?.managerId) {
      managerIds.add(String(file.managerId));
    }

    if (file?.assignedTo) {
      assigneeIds.add(String(file.assignedTo));
    }
  });

  const [userUploaders, adminUploaders, adminUserUploaders, managers, assignees] = await Promise.all([
    userUploaderIds.size
      ? User.find({ _id: { $in: [...userUploaderIds] } })
          .select('name fullName username email role managerId')
          .lean()
      : [],
    adminUploaderIds.size
      ? Admin.find({ _id: { $in: [...adminUploaderIds] } })
          .select('name email role')
          .lean()
      : [],
    adminUploaderIds.size
      ? User.find({ _id: { $in: [...adminUploaderIds] } })
          .select('name fullName username email role managerId')
          .lean()
      : [],
    managerIds.size
      ? User.find({ _id: { $in: [...managerIds] } })
          .select('name fullName username email role')
          .lean()
      : [],
    assigneeIds.size
      ? User.find({ _id: { $in: [...assigneeIds] } })
          .select('name fullName username email role')
          .lean()
      : [],
  ]);

  const userMap = new Map(
    userUploaders.map((item) => [String(item._id), item])
  );
  const adminMap = new Map(
    [...adminUserUploaders, ...adminUploaders].map((item) => [String(item._id), item])
  );
  const managerMap = new Map(
    managers.map((item) => [String(item._id), item])
  );
  const assigneeMap = new Map(
    assignees.map((item) => [String(item._id), item])
  );

  return files.map((file) => {
    const uploaderRole = normalizeRole(file?.role || file?.uploaderRole);
    const uploaderId = String(file?.uploadedBy || '').trim();
    const uploaderDoc =
      uploaderRole === 'admin'
        ? adminMap.get(uploaderId)
        : userMap.get(uploaderId);

    const uploader = toSummary(uploaderDoc, {
      _id: file?.uploadedBy || null,
      name: file?.uploaderName,
      email: file?.uploaderEmail,
      role: uploaderRole,
    });

    const manager = file?.managerId
      ? toSummary(managerMap.get(String(file.managerId)))
      : null;

    const assignedTo = file?.assignedTo
      ? toSummary(assigneeMap.get(String(file.assignedTo)))
      : null;

    const storedName = getStoredFilename(file);
    const createdAt = getCreatedAt(file);

    return {
      _id: file?._id || null,
      fileName: getDisplayFileName(file),
      originalName: String(file?.originalName || getDisplayFileName(file)).trim(),
      storedName,
      filename: storedName,
      fileType: deriveFileType(file),
      fileSize: getFileSize(file),
      size: getFileSize(file),
      mimeType: String(file?.mimeType || '').trim(),
      storageProvider: String(file?.storageProvider || (file?.storageKey ? 's3' : 'local')).trim().toLowerCase(),
      storageKey: String(file?.storageKey || '').trim(),
      storageBucket: String(file?.storageBucket || '').trim(),
      storageRegion: String(file?.storageRegion || '').trim(),
      storageFolder: String(file?.storageFolder || '').trim(),
      publicUrl: String(file?.publicUrl || '').trim(),
      description: String(file?.description || '').trim(),
      uploadedBy: uploader,
      uploadedById: uploader._id,
      uploaderName: uploader.name,
      uploaderEmail: uploader.email,
      uploaderRole: uploader.role,
      role: uploader.role,
      managerId: file?.managerId || null,
      manager,
      assignedTo,
      visibility: String(file?.visibility || 'private').toLowerCase(),
      visibleTo: Array.isArray(file?.visibleTo) ? file.visibleTo : [],
      isSuspicious: Boolean(file?.isSuspicious),
      isBlocked: Boolean(file?.isBlocked),
      threatScore: Number(file?.threatScore || 0),
      riskLevel: String(file?.riskLevel || 'SAFE'),
      scanStatus: String(file?.scanStatus || 'passed'),
      scanResultSummary: String(file?.scanResultSummary || '').trim(),
      isPreviewable: isPreviewableMimeType(file?.mimeType),
      createdAt,
      uploadedAt: file?.uploadedAt || createdAt,
      downloadUrl: file?._id ? `/api/files/${file._id}/download` : '',
      previewUrl: file?._id ? `/api/files/${file._id}/preview` : '',
    };
  });
};

const canAccessFile = async (user, file) => {
  const normalizedRole = normalizeRole(user?.role);
  const normalizedUserId = String(user?.id || user?._id || '');

  if (!normalizedUserId || !file) {
    return false;
  }

  if (normalizedRole === 'admin') {
    return true;
  }

  if (sameId(file?.uploadedBy, normalizedUserId)) {
    return true;
  }

  if (
    sameId(file?.assignedTo, normalizedUserId) ||
    hasVisibleUser(file, normalizedUserId)
  ) {
    return true;
  }

  const visibility = String(file?.visibility || 'private').toLowerCase();
  if (normalizedRole === 'user' && visibility === 'user') {
    return true;
  }

  if (normalizedRole === 'manager') {
    if (visibility === 'manager' || visibility === 'user') {
      return true;
    }

    const teamUserIds = await getManagedUserIds(normalizedUserId);
    return teamUserIds.some((teamUserId) => sameId(teamUserId, file?.uploadedBy));
  }

  return false;
};

const canManageFile = async (user, file) => {
  const normalizedRole = normalizeRole(user?.role);
  const normalizedUserId = String(user?.id || user?._id || '');

  if (!normalizedUserId || !file) {
    return false;
  }

  if (normalizedRole === 'admin') {
    return true;
  }

  if (sameId(file?.uploadedBy, normalizedUserId)) {
    return true;
  }

  if (normalizedRole === 'manager') {
    const teamUserIds = await getManagedUserIds(normalizedUserId);
    return (
      sameId(file?.managerId, normalizedUserId) ||
      teamUserIds.some((teamUserId) => sameId(teamUserId, file?.uploadedBy))
    );
  }

  return false;
};

module.exports = {
  buildFileAccessQueries,
  canAccessFile,
  canManageFile,
  enrichFilesForResponse,
  getCreatedAt,
  getDisplayFileName,
  getFileSize,
  getManagedUserIds,
  getStoredFilename,
  normalizeRole,
  sameId,
  toObjectId,
};
