const path = require('path');

const File = require('../models/File');
const Admin = require('../models/Admin');
const User = require('../models/User');
const AppError = require('../utils/appError');
const {
  buildFileAccessQueries,
  canAccessFile,
  canManageFile,
  enrichFilesForResponse,
  normalizeRole,
  sameId,
  toObjectId,
} = require('../utils/fileAccess');
const { resolveStorageFolder } = require('../utils/uploadUtils');
const { DEFAULT_STORAGE_FOLDER } = require('../constants/upload');
const { deleteStoredAsset, streamStoredAsset } = require('../services/storageService');
const { normalizeIncomingFiles } = require('../services/uploadService');
const {
  finalizeSuccessfulThreatLogs,
  processSecureUpload,
} = require('../services/secureUploadPipeline');
const { findAccountById, getAccountModelName } = require('../utils/accountLookup');
const { assertStorageCapacity } = require('../services/subscriptionService');
const { cleanupMulterFiles } = require('../services/tempFileCleanupService');

const resolveUploader = async (role, userId) => {
  if (role === 'admin') {
    const adminUser = await Admin.findById(userId)
      .select('name email role')
      .lean();

    if (adminUser) {
      return adminUser;
    }
  }

  return User.findById(userId)
    .select('name email role managerId')
    .lean();
};

const resolveUploadContext = async (req) => {
  const currentRole = normalizeRole(req.user?.role);
  const currentUserId = toObjectId(req.user?.id || req.user?._id);
  const requestedVisibility = String(req.body?.visibility || '').toLowerCase();
  const requestedAssignedTo = String(req.body?.assignedTo || '').trim();
  const allowedVisibility = ['private', 'manager', 'user'];
  const storageFolder = resolveStorageFolder(
    req.body?.folder,
    DEFAULT_STORAGE_FOLDER
  );

  let visibility =
    currentRole === 'admin' && allowedVisibility.includes(requestedVisibility)
      ? requestedVisibility
      : 'private';

  let assignedTo = null;
  if (currentRole === 'admin' && requestedAssignedTo) {
    const assignee = await User.findById(requestedAssignedTo)
      .select('_id role')
      .lean();

    if (!assignee) {
      throw new AppError('Assigned user not found', 404);
    }

    assignedTo = assignee._id;
  }

  if (currentRole !== 'admin') {
    visibility = 'private';
    assignedTo = null;
  }

  const uploaderDoc = await resolveUploader(currentRole, currentUserId);
  const managerId =
    currentRole === 'manager'
      ? currentUserId
      : currentRole === 'user'
        ? uploaderDoc?.managerId || null
        : null;

  return {
    assignedTo,
    currentRole,
    currentUserId,
    description: String(req.body?.description || '').trim(),
    managerId,
    storageFolder,
    uploaderDoc,
    visibility,
  };
};

const buildFileDocument = ({ securityAnalysis, uploadContext, storedAsset }) => ({
  fileName: storedAsset.originalName,
  originalName: storedAsset.originalName,
  storedName: storedAsset.storedName,
  filename: storedAsset.filename,
  fileSize: storedAsset.size,
  size: storedAsset.size,
  fileType: storedAsset.fileType,
  mimeType: storedAsset.mimeType,
  storageProvider: storedAsset.storageProvider,
  storageKey: storedAsset.storageKey,
  storageBucket: storedAsset.storageBucket,
  storageRegion: storedAsset.storageRegion,
  storageFolder: storedAsset.storageFolder,
  publicUrl: storedAsset.publicUrl,
  etag: storedAsset.etag,
  description: uploadContext.description,
  uploadedBy: uploadContext.currentUserId,
  uploaderName:
    uploadContext.uploaderDoc?.name ||
    uploadContext.uploaderDoc?.email ||
    'Unknown',
  uploaderEmail: uploadContext.uploaderDoc?.email || '',
  uploaderRole: uploadContext.currentRole,
  role: uploadContext.currentRole,
  managerId: uploadContext.managerId,
  visibility: uploadContext.visibility,
  assignedTo: uploadContext.assignedTo,
  visibleTo: uploadContext.assignedTo ? [uploadContext.assignedTo] : [],
  isSuspicious: Boolean(securityAnalysis && securityAnalysis.riskLevel !== 'SAFE'),
  isBlocked: false,
  threatScore: Number(securityAnalysis?.threatScore || 0),
  riskLevel: securityAnalysis?.riskLevel || 'SAFE',
  scanStatus: securityAnalysis?.scanStatus || 'passed',
  scanResultSummary: securityAnalysis?.detectionReason || 'File passed all security checks.',
  createdAt: new Date(),
  uploadedAt: new Date(),
});

const uploadFile = async (req, res, next) => {
  const uploadedAssets = [];
  const uploadResults = [];

  try {
    const incomingFiles = normalizeIncomingFiles(req);
    if (!incomingFiles.length) {
      return res.status(400).json({
        success: false,
        message: 'No files were uploaded',
      });
    }

    const storageAccount = await findAccountById(req.user.role, req.user.id, 'role createdAt');
    if (!storageAccount) {
      throw new AppError('User not found', 404);
    }

    const totalUploadBytes = incomingFiles.reduce(
      (total, file) => total + Number(file?.size || 0),
      0
    );

    await assertStorageCapacity({
      account: storageAccount,
      accountModel: req.user.userModel || getAccountModelName(storageAccount),
      additionalBytes: totalUploadBytes,
    });

    const uploadContext = await resolveUploadContext(req);
    const documents = [];

    for (const incomingFile of incomingFiles) {
      const uploadResult = await processSecureUpload({
        file: incomingFile,
        folder: uploadContext.storageFolder,
        request: req,
        user: req.user,
        metadata: {
          description: uploadContext.description,
          visibility: uploadContext.visibility,
        },
      });

      const storedAsset = uploadResult.storedAsset;
      uploadedAssets.push(storedAsset);
      uploadResults.push(uploadResult);
      documents.push(
        buildFileDocument({
          securityAnalysis: uploadResult.analysis,
          uploadContext,
          storedAsset,
        })
      );
    }

    const createdFiles = await File.insertMany(documents, { ordered: true });
    await finalizeSuccessfulThreatLogs({
      createdFiles,
      uploadResults,
    });
    const normalizedFiles = await enrichFilesForResponse(
      createdFiles.map((file) => file.toObject())
    );

    return res.status(201).json({
      success: true,
      message:
        normalizedFiles.length === 1
          ? 'File uploaded successfully'
          : 'Files uploaded successfully',
      file: normalizedFiles[0] || null,
      files: normalizedFiles,
      security: uploadResults.map((result) => ({
        threatScore: result.analysis.threatScore,
        riskLevel: result.analysis.riskLevel,
        scanStatus: result.analysis.scanStatus,
      })),
    });
  } catch (error) {
    for (const uploadedAsset of uploadedAssets) {
      try {
        await deleteStoredAsset(uploadedAsset);
      } catch (cleanupError) {
        console.error(`Upload rollback failed: ${cleanupError.message}`);
      }
    }

    return next(error);
  } finally {
    await cleanupMulterFiles(req);
  }
};

const getAllAccessibleFiles = async (req, res, next) => {
  try {
    const { accessibleFilesQuery } = await buildFileAccessQueries(req.user);
    const files = await File.find(accessibleFilesQuery)
      .sort({ createdAt: -1, uploadedAt: -1 })
      .lean();

    const normalizedFiles = await enrichFilesForResponse(files);

    return res.status(200).json({
      success: true,
      files: normalizedFiles,
    });
  } catch (error) {
    return next(error);
  }
};

const getMyFiles = async (req, res, next) => {
  try {
    const { myFilesQuery } = await buildFileAccessQueries(req.user);
    const files = await File.find(myFilesQuery)
      .sort({ createdAt: -1, uploadedAt: -1 })
      .lean();

    const normalizedFiles = await enrichFilesForResponse(files);

    return res.status(200).json({
      success: true,
      files: normalizedFiles,
    });
  } catch (error) {
    return next(error);
  }
};

const getOthersFiles = async (req, res, next) => {
  try {
    const { othersFilesQuery } = await buildFileAccessQueries(req.user);
    const files = await File.find(othersFilesQuery)
      .sort({ createdAt: -1, uploadedAt: -1 })
      .lean();

    const normalizedFiles = await enrichFilesForResponse(files);

    return res.status(200).json({
      success: true,
      files: normalizedFiles,
    });
  } catch (error) {
    return next(error);
  }
};

const getFileCounts = async (req, res, next) => {
  try {
    const { myFilesQuery, othersFilesQuery } = await buildFileAccessQueries(req.user);
    const [myFiles, otherUsersFiles] = await Promise.all([
      File.countDocuments(myFilesQuery),
      File.countDocuments(othersFilesQuery),
    ]);

    return res.status(200).json({
      success: true,
      counts: {
        myFiles,
        otherUsersFiles,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const deleteFile = async (req, res, next) => {
  try {
    const file = await File.findById(req.params.id);

    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found',
      });
    }

    const canDelete = await canManageFile(req.user, file);
    if (!canDelete) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to delete this file',
      });
    }

    await deleteStoredAsset(file);
    await File.findByIdAndDelete(file._id);

    return res.status(200).json({
      success: true,
      message: 'File deleted successfully',
    });
  } catch (error) {
    return next(error);
  }
};

const ensureReadableFile = async (req, file) => {
  const canDownload = await canAccessFile(req.user, file);
  if (!canDownload) {
    throw new AppError('You do not have permission to access this file', 403);
  }

  if (file.isBlocked) {
    throw new AppError('This file is currently blocked and cannot be accessed.', 403);
  }
};

const downloadFile = async (req, res, next) => {
  try {
    const file = await File.findById(req.params.id).lean();

    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found',
      });
    }

    await ensureReadableFile(req, file);
    await streamStoredAsset(file, res, {
      fileName: file.originalName || file.fileName || file.storedName,
      inline: false,
    });
    return undefined;
  } catch (error) {
    return next(error);
  }
};

const previewFile = async (req, res, next) => {
  try {
    const file = await File.findById(req.params.id).lean();

    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found',
      });
    }

    await ensureReadableFile(req, file);
    await streamStoredAsset(file, res, {
      fileName: file.originalName || file.fileName || file.storedName,
      inline: true,
    });
    return undefined;
  } catch (error) {
    return next(error);
  }
};

const replaceFile = async (req, res, next) => {
  let newStoredAsset = null;
  let replacementUploadResult = null;

  try {
    const file = await File.findById(req.params.id);

    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found',
      });
    }

    const canReplace = await canManageFile(req.user, file);
    if (!canReplace) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to replace this file',
      });
    }

    const incomingFiles = normalizeIncomingFiles(req);
    if (!incomingFiles.length) {
      return res.status(400).json({
        success: false,
        message: 'A replacement file is required',
      });
    }

    const replacementFile = incomingFiles[0];
    const folder = resolveStorageFolder(
      req.body?.folder,
      file.storageFolder || DEFAULT_STORAGE_FOLDER
    );

    const storageAccount = await findAccountById(req.user.role, req.user.id, 'role createdAt');
    if (!storageAccount) {
      throw new AppError('User not found', 404);
    }

    await assertStorageCapacity({
      account: storageAccount,
      accountModel: req.user.userModel || getAccountModelName(storageAccount),
      additionalBytes: Number(replacementFile?.size || 0),
      replaceExistingBytes: Number(file.size || file.fileSize || 0),
    });

    replacementUploadResult = await processSecureUpload({
      file: replacementFile,
      folder,
      request: req,
      user: req.user,
      metadata: {
        replacedfileid: file._id,
        previouskey: file.storageKey || file.storedName || '',
        description: String(req.body?.description || file.description || '').trim(),
      },
    });
    newStoredAsset = replacementUploadResult.storedAsset;

    const previousAsset = {
      storageProvider: file.storageProvider,
      storageKey: file.storageKey,
      storageBucket: file.storageBucket,
      storageRegion: file.storageRegion,
      storedName: file.storedName,
      filename: file.filename,
    };

    file.fileName = newStoredAsset.originalName;
    file.originalName = newStoredAsset.originalName;
    file.storedName = newStoredAsset.storedName;
    file.filename = newStoredAsset.filename;
    file.fileSize = newStoredAsset.size;
    file.size = newStoredAsset.size;
    file.fileType = newStoredAsset.fileType;
    file.mimeType = newStoredAsset.mimeType;
    file.storageProvider = newStoredAsset.storageProvider;
    file.storageKey = newStoredAsset.storageKey;
    file.storageBucket = newStoredAsset.storageBucket;
    file.storageRegion = newStoredAsset.storageRegion;
    file.storageFolder = newStoredAsset.storageFolder;
    file.publicUrl = newStoredAsset.publicUrl;
    file.etag = newStoredAsset.etag;
    file.description = String(req.body?.description || file.description || '').trim();
    file.threatScore = Number(replacementUploadResult.analysis?.threatScore || 0);
    file.riskLevel = replacementUploadResult.analysis?.riskLevel || 'SAFE';
    file.scanStatus = replacementUploadResult.analysis?.scanStatus || 'passed';
    file.scanResultSummary =
      replacementUploadResult.analysis?.detectionReason || 'File passed all security checks.';
    file.uploadedAt = new Date();

    await file.save();
    await finalizeSuccessfulThreatLogs({
      createdFiles: [file],
      uploadResults: [replacementUploadResult],
    });
    try {
      await deleteStoredAsset(previousAsset);
    } catch (cleanupError) {
      console.error(`Previous asset cleanup failed: ${cleanupError.message}`);
    }

    const [normalizedFile] = await enrichFilesForResponse([file.toObject()]);

    return res.status(200).json({
      success: true,
      message: 'File replaced successfully',
      file: normalizedFile,
      security: {
        threatScore: replacementUploadResult.analysis?.threatScore || 0,
        riskLevel: replacementUploadResult.analysis?.riskLevel || 'SAFE',
        scanStatus: replacementUploadResult.analysis?.scanStatus || 'passed',
      },
    });
  } catch (error) {
    if (newStoredAsset) {
      try {
        await deleteStoredAsset(newStoredAsset);
      } catch (cleanupError) {
        console.error(`Replacement rollback failed: ${cleanupError.message}`);
      }
    }

    return next(error);
  } finally {
    await cleanupMulterFiles(req);
  }
};

const getAdminFilesOverview = async (req, res, next) => {
  try {
    const files = await File.find()
      .sort({ createdAt: -1, uploadedAt: -1 })
      .lean();
    const normalizedFiles = await enrichFilesForResponse(files);

    const stats = normalizedFiles.reduce(
      (accumulator, file) => ({
        totalFiles: accumulator.totalFiles + 1,
        suspiciousFiles: accumulator.suspiciousFiles + (file.isSuspicious ? 1 : 0),
        blockedFiles: accumulator.blockedFiles + (file.isBlocked ? 1 : 0),
      }),
      {
        totalFiles: 0,
        suspiciousFiles: 0,
        blockedFiles: 0,
      }
    );

    return res.status(200).json({
      success: true,
      files: normalizedFiles,
      stats,
    });
  } catch (error) {
    return next(error);
  }
};

const toggleFileBlocked = async (req, res, next) => {
  try {
    const file = await File.findById(req.params.id);

    if (!file) {
      return res.status(404).json({
        success: false,
        message: 'File not found',
      });
    }

    file.isBlocked = !file.isBlocked;
    await file.save();

    const [normalizedFile] = await enrichFilesForResponse([file.toObject()]);

    return res.status(200).json({
      success: true,
      message: normalizedFile.isBlocked ? 'File blocked' : 'File unblocked',
      file: normalizedFile,
    });
  } catch (error) {
    return next(error);
  }
};

const getManagerFiles = async (req, res, next) => {
  try {
    const { accessibleFilesQuery } = await buildFileAccessQueries(req.user);
    const files = await File.find(accessibleFilesQuery)
      .sort({ createdAt: -1, uploadedAt: -1 })
      .lean();

    const normalizedFiles = await enrichFilesForResponse(files);
    const visibleFiles = normalizedFiles.filter((file) => {
      if (sameId(file.uploadedById, req.user.id || req.user._id)) {
        return true;
      }

      return (
        normalizeRole(file.role) === 'user' ||
        file.visibility === 'manager' ||
        file.visibility === 'user'
      );
    });

    return res.status(200).json({
      success: true,
      files: visibleFiles,
      data: visibleFiles,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  deleteFile,
  downloadFile,
  getAdminFilesOverview,
  getAllAccessibleFiles,
  getFileCounts,
  getManagerFiles,
  getMyFiles,
  getOthersFiles,
  previewFile,
  replaceFile,
  toggleFileBlocked,
  uploadFile,
};
