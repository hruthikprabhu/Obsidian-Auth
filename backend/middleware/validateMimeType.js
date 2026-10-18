const FileType = require('file-type');

const {
  ALLOWED_MIME_TYPES,
  BLOCKED_MIME_TYPES,
  IMAGE_MIME_TYPES,
} = require('../constants/upload');
const { inspectArchive, isOleCompoundBuffer, isZipBuffer } = require('../services/archiveInspectionService');

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const DOC_MIME = 'application/msword';
const PDF_MIME = 'application/pdf';
const PDF_ALT_MIME = 'application/x-pdf';
const PPT_MIME = 'application/vnd.ms-powerpoint';
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const TEXT_MIME = 'text/plain';

const EXTENSION_TO_MIME = {
  '.jpg': new Set(['image/jpeg']),
  '.jpeg': new Set(['image/jpeg']),
  '.png': new Set(['image/png']),
  '.webp': new Set(['image/webp']),
  '.gif': new Set(['image/gif']),
  '.bmp': new Set(['image/bmp']),
  '.pdf': new Set([PDF_MIME, PDF_ALT_MIME]),
  '.txt': new Set([TEXT_MIME]),
  '.doc': new Set([DOC_MIME]),
  '.docx': new Set([DOCX_MIME]),
  '.ppt': new Set([PPT_MIME, 'application/mspowerpoint', 'application/powerpoint']),
  '.pptx': new Set([PPTX_MIME]),
  '.mp3': new Set(['audio/mpeg', 'audio/mp3']),
  '.mp4': new Set(['video/mp4', 'application/mp4']),
};

const detectFileType = async (buffer) => {
  if (typeof FileType.fromBuffer === 'function') {
    return FileType.fromBuffer(buffer);
  }

  if (typeof FileType.fileTypeFromBuffer === 'function') {
    return FileType.fileTypeFromBuffer(buffer);
  }

  return null;
};

const isPdfBuffer = (buffer) =>
  Buffer.isBuffer(buffer) && buffer.subarray(0, Math.min(buffer.length, 1024)).includes(Buffer.from('%PDF-'));

const isMostlyTextBuffer = (buffer) => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    return false;
  }

  const sample = buffer.subarray(0, Math.min(buffer.length, 8192));
  let printableCount = 0;

  for (const byte of sample) {
    if (byte === 0) {
      return false;
    }

    if (
      byte === 0x09 ||
      byte === 0x0a ||
      byte === 0x0d ||
      (byte >= 0x20 && byte <= 0x7e)
    ) {
      printableCount += 1;
    }
  }

  return printableCount / sample.length >= 0.92;
};

const validateMimeType = async ({
  filePath,
  buffer,
  extension,
  declaredMimeType,
  imageOnly = false,
}) => {
  const detectedType = await detectFileType(buffer);
  var archiveInspection;
  try {
    archiveInspection = await inspectArchive({ filePath, buffer });
  } catch (error) {
    archiveInspection = {
      isArchive: isZipBuffer(buffer),
      archiveType: isZipBuffer(buffer) ? 'zip' : null,
      encrypted: false,
      containsExecutable: false,
      containsScript: false,
      containsMacro: false,
      nestedExecutables: [],
      nestedScripts: [],
      zipBombSuspected: false,
      totalEntries: 0,
      totalCompressedSize: 0,
      totalUncompressedSize: 0,
      maxCompressionRatio: 0,
      looksLikeDocx: false,
      docxValid: false,
      looksLikePptx: false,
      pptxValid: false,
      hiddenPayload: false,
      reasons: [`Archive inspection failed: ${error.message}`],
    };
  }
  const reasons = [];

  let detectedMimeType = String(detectedType?.mime || '').toLowerCase();

  if (extension === '.docx' && archiveInspection.docxValid) {
    detectedMimeType = DOCX_MIME;
  } else if (extension === '.doc' && isOleCompoundBuffer(buffer)) {
    detectedMimeType = DOC_MIME;
  } else if (extension === '.ppt' && isOleCompoundBuffer(buffer)) {
    detectedMimeType = PPT_MIME;
  } else if (extension === '.pptx' && archiveInspection.pptxValid) {
    detectedMimeType = PPTX_MIME;
  } else if (extension === '.pdf' && isPdfBuffer(buffer)) {
    detectedMimeType = PDF_MIME;
  } else if (extension === '.txt' && isMostlyTextBuffer(buffer)) {
    detectedMimeType = TEXT_MIME;
  } else if (isZipBuffer(buffer) && archiveInspection.docxValid) {
    detectedMimeType = DOCX_MIME;
  } else if (isZipBuffer(buffer) && archiveInspection.pptxValid) {
    detectedMimeType = PPTX_MIME;
  }

  const expectedMimeTypes = EXTENSION_TO_MIME[extension] || new Set();
  const normalizedDeclaredMime = String(declaredMimeType || '').toLowerCase();
  const normalizedMimeType = detectedMimeType || normalizedDeclaredMime || 'application/octet-stream';
  const mimeMismatch =
    expectedMimeTypes.size > 0 && normalizedMimeType && !expectedMimeTypes.has(normalizedMimeType);
  const blockedMimeType = BLOCKED_MIME_TYPES.has(normalizedMimeType);
  const unknownMimeType = !detectedMimeType;
  const isAllowedImage = imageOnly ? IMAGE_MIME_TYPES.has(normalizedMimeType) : true;
  const isAllowedUploadMime = ALLOWED_MIME_TYPES.has(normalizedMimeType);
  const uploadableMime = imageOnly ? isAllowedImage : isAllowedUploadMime;

  if (unknownMimeType) {
    reasons.push('Unknown MIME type or binary signature.');
  }

  if (
    normalizedDeclaredMime &&
    detectedMimeType &&
    normalizedDeclaredMime !== detectedMimeType &&
    normalizedDeclaredMime !== 'application/octet-stream'
  ) {
    reasons.push(`Declared MIME type does not match file signature (${normalizedDeclaredMime} vs ${detectedMimeType}).`);
  }

  if (mimeMismatch) {
    reasons.push(`File extension does not match detected MIME type (${normalizedMimeType}).`);
  }

  if (blockedMimeType) {
    reasons.push(`Blocked MIME type detected (${normalizedMimeType}).`);
  }

  if (archiveInspection.archiveType === 'rar') {
    reasons.push(...archiveInspection.reasons);
  }

  if (archiveInspection.archiveType === 'zip' && extension === '.docx' && !archiveInspection.docxValid) {
    reasons.push('DOCX extension does not match the internal OOXML document structure.');
  }

  return {
    archiveInspection,
    blockedMimeType,
    declaredMimeType: normalizedDeclaredMime,
    detectedMimeType,
    imageOnly,
    isAllowedImage,
    isAllowedUploadMime,
    mimeMismatch,
    normalizedMimeType,
    reasons,
    unknownMimeType,
    uploadableMime,
  };
};

module.exports = {
  validateMimeType,
};
