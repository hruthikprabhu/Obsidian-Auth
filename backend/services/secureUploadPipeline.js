const crypto = require('crypto');
const fs = require('fs');

const ThreatLog = require('../models/ThreatLog');
const { validateFileExtension } = require('../middleware/validateFileExtension');
const { validateMimeType } = require('../middleware/validateMimeType');
const { scanFileForMalware } = require('./malwareScanService');
const { detectSuspiciousLinks } = require('./linkThreatDetectionService');
const { analyzeThreat } = require('./threatAnalysisService');
const { uploadBufferToS3 } = require('./storageService');
const { createThreatLog, createThreatLogs, serializeThreatLog } = require('./threatLogService');
const { deleteTempFile } = require('./tempFileCleanupService');
const { getClientIp } = require('../utils/ip');
const AppError = require('../utils/appError');
const {
  resolveStorageFolder,
  sanitizeOriginalName,
} = require('../utils/uploadUtils');

const sha256 = (buffer) =>
  crypto.createHash('sha256').update(buffer).digest('hex');

const DUPLICATE_BLOCKLIST_ATTACK_TYPES = [
  'malware',
  'dangerous_extension',
  'hidden_extension',
  'mime_spoofing',
  'blocked_mime',
  'encrypted_archive',
  'macro_payload',
  'nested_executable',
  'zip_bomb',
];

const buildFileType = (originalName) => {
  const extension = String(originalName || '').split('.').pop() || 'file';
  return extension.toUpperCase();
};

const isTextPreviewCandidate = ({ extension, declaredMimeType }) => {
  const normalizedExtension = String(extension || '').toLowerCase();
  const normalizedMimeType = String(declaredMimeType || '').toLowerCase();
  return normalizedExtension === '.txt' || normalizedMimeType.startsWith('text/');
};

const buildTextPreview = ({
  buffer,
  extension,
  declaredMimeType,
}) => {
  if (
    !Buffer.isBuffer(buffer) ||
    !buffer.length ||
    !isTextPreviewCandidate({ extension, declaredMimeType })
  ) {
    return '';
  }

  const utf8Preview = buffer.toString('utf8', 0, Math.min(buffer.length, 250_000));
  const latin1Preview = buffer.toString('latin1', 0, Math.min(buffer.length, 250_000));
  return `${utf8Preview}\n${latin1Preview}`.replace(/\0/g, ' ').slice(0, 300_000);
};

const createBaseThreatLogPayload = ({
  analysis,
  file,
  fileHash,
  mimeValidation,
  request,
  scanResult,
  user,
}) => ({
  userId: user.id || user._id,
  managerId: user.role === 'user' ? user.managerId || null : user.role === 'manager' ? user.id || user._id : null,
  userRole: user.role || 'user',
  userName: user.name || user.fullName || user.username || user.email || '',
  userEmail: user.email || '',
  fileName: sanitizeOriginalName(file.originalname),
  originalName: sanitizeOriginalName(file.originalname),
  fileType: buildFileType(file.originalname),
  mimeType: mimeValidation?.normalizedMimeType || String(file.mimetype || '').toLowerCase(),
  ipAddress: getClientIp(request),
  threatScore: analysis.threatScore,
  riskLevel: analysis.riskLevel,
  detectionReason: analysis.detectionReason,
  attackTypes: analysis.attackTypes,
  malwareDetected: Boolean(scanResult?.malwareScan?.malwareDetected),
  suspiciousLink: Boolean(scanResult?.linkThreats?.hasSuspiciousLink),
  uploadBlocked: analysis.uploadBlocked,
  scanStatus: analysis.scanStatus,
  scanResult,
  fileHash,
});

const buildSecurityError = (analysis, threatLog, fallbackMessage) => {
  const message = threatLog.malwareDetected
    ? 'Malicious file detected and blocked.'
    : analysis.attackTypes.includes('mime_spoofing')
        ? 'File MIME type does not match its extension.'
        : fallbackMessage;

  return new AppError(message, 400, {
    security: {
      threatScore: analysis.threatScore,
      riskLevel: analysis.riskLevel,
      scanStatus: analysis.scanStatus,
      detectionReason: analysis.detectionReason,
      attackTypes: analysis.attackTypes,
    },
    threatLog: serializeThreatLog(threatLog),
  });
};

const processSecureUpload = async ({
  file,
  folder,
  metadata = {},
  request,
  scope = 'file',
  user,
}) => {
  const originalName = sanitizeOriginalName(file.originalname);

  try {
    const buffer = await fs.promises.readFile(file.path);
    if (!buffer.length) {
      throw new AppError('Empty files cannot be uploaded.', 400);
    }

    const extensionValidation = validateFileExtension({ originalName });
    const textPreview = buildTextPreview({
      buffer,
      extension: extensionValidation.extension,
      declaredMimeType: file.mimetype,
    });
    const linkThreats = detectSuspiciousLinks({
      description: metadata.description || '',
      fileName: originalName,
      textPreview,
    });
    const fileHash = sha256(buffer);
    const duplicateThreat = await ThreatLog.findOne({
      fileHash,
      uploadBlocked: true,
      $or: [
        { malwareDetected: true },
        { attackTypes: { $in: DUPLICATE_BLOCKLIST_ATTACK_TYPES } },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    if (extensionValidation.shouldBlockImmediately) {
      const analysis = analyzeThreat({
        duplicateThreat,
        extensionValidation,
        linkThreats,
        malwareScan: {
          blocked: false,
          malwareDetected: false,
          scannerAvailable: true,
        },
        mimeValidation: {
          archiveInspection: {},
          blockedMimeType: false,
          mimeMismatch: false,
          normalizedMimeType: String(file.mimetype || '').toLowerCase(),
          reasons: [],
          unknownMimeType: false,
          uploadableMime: false,
        },
      });

      const threatLog = await createThreatLog(
        createBaseThreatLogPayload({
          analysis,
          file,
          fileHash,
          mimeValidation: { normalizedMimeType: String(file.mimetype || '').toLowerCase() },
          request,
          scanResult: {
            extensionValidation,
            linkThreats,
          },
          user,
        })
      );

      throw buildSecurityError(analysis, threatLog, 'This file type is not allowed.');
    }

    const mimeValidation = await validateMimeType({
      filePath: file.path,
      buffer,
      extension: extensionValidation.extension,
      declaredMimeType: file.mimetype,
    });
    const malwareScan = await scanFileForMalware({ filePath: file.path });
    const analysis = analyzeThreat({
      duplicateThreat,
      extensionValidation,
      linkThreats,
      malwareScan,
      mimeValidation,
    });

    const scanResult = {
      archiveInspection: mimeValidation.archiveInspection,
      extensionValidation,
      linkThreats,
      malwareScan,
      mimeValidation: {
        blockedMimeType: mimeValidation.blockedMimeType,
        declaredMimeType: mimeValidation.declaredMimeType,
        detectedMimeType: mimeValidation.detectedMimeType,
        mimeMismatch: mimeValidation.mimeMismatch,
        normalizedMimeType: mimeValidation.normalizedMimeType,
        reasons: mimeValidation.reasons,
        unknownMimeType: mimeValidation.unknownMimeType,
      },
    };

    const threatLogPayload = createBaseThreatLogPayload({
      analysis,
      file,
      fileHash,
      mimeValidation,
      request,
      scanResult,
      user,
    });

    if (analysis.uploadBlocked) {
      const threatLog = await createThreatLog(threatLogPayload);
      throw buildSecurityError(analysis, threatLog, 'Upload blocked by the secure upload policy.');
    }

    const resolvedFolder = resolveStorageFolder(folder);
    const storedAsset = await uploadBufferToS3({
      buffer,
      mimeType: mimeValidation.normalizedMimeType,
      folder: resolvedFolder,
      ownerId: user?.id || user?._id,
      role: user?.role,
      originalName,
      size: file.size,
      scope,
      metadata: {
        uploaderid: user?.id || user?._id,
        uploaderrole: user?.role || 'user',
        originalname: originalName,
        threatscore: String(analysis.threatScore),
        risklevel: analysis.riskLevel,
        scanstatus: analysis.scanStatus,
        ...metadata,
      },
    });

    return {
      analysis,
      pendingThreatLog: threatLogPayload,
      storedAsset: {
        ...storedAsset,
        fileType: buildFileType(originalName),
        mimeType: mimeValidation.normalizedMimeType,
        originalName,
        size: file.size,
        extension: extensionValidation.extension,
      },
    };
  } finally {
    await deleteTempFile(file.path);
  }
};

const finalizeSuccessfulThreatLogs = async ({
  createdFiles,
  uploadResults,
}) => {
  const payloads = uploadResults
    .map((result, index) => {
      const file = createdFiles[index];
      if (!file || !result?.pendingThreatLog) {
        return null;
      }

      return {
        ...result.pendingThreatLog,
        fileId: file._id,
      };
    })
    .filter(Boolean);

  return createThreatLogs(payloads, { createAlerts: false });
};

module.exports = {
  finalizeSuccessfulThreatLogs,
  processSecureUpload,
};
