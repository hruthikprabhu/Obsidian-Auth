const path = require('path');

const yauzl = require('yauzl');

const {
  BLOCKED_EXTENSIONS,
  DANGEROUS_EXTENSIONS,
} = require('../constants/upload');

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const RAR4_SIGNATURE = Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00]);
const RAR5_SIGNATURE = Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

const startsWithSignature = (buffer, signature) =>
  Buffer.isBuffer(buffer) &&
  buffer.length >= signature.length &&
  buffer.subarray(0, signature.length).equals(signature);

const isZipBuffer = (buffer) => startsWithSignature(buffer, ZIP_SIGNATURE);
const isRarBuffer = (buffer) =>
  startsWithSignature(buffer, RAR4_SIGNATURE) ||
  startsWithSignature(buffer, RAR5_SIGNATURE);
const isOleCompoundBuffer = (buffer) => startsWithSignature(buffer, OLE_SIGNATURE);

const inspectZipArchive = (filePath) =>
  new Promise((resolve, reject) => {
    yauzl.open(filePath, { lazyEntries: true }, (openError, zipFile) => {
      if (openError) {
        reject(openError);
        return;
      }

      const summary = {
        isArchive: true,
        archiveType: 'zip',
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
        reasons: [],
      };

      let hasContentTypes = false;
      let hasDocumentXml = false;
      let hasPresentationXml = false;
      let hasRelationships = false;

      zipFile.readEntry();

      zipFile.on('entry', (entry) => {
        summary.totalEntries += 1;
        summary.totalCompressedSize += Number(entry.compressedSize) || 0;
        summary.totalUncompressedSize += Number(entry.uncompressedSize) || 0;

        const compressedSize = Math.max(Number(entry.compressedSize) || 0, 1);
        const uncompressedSize = Number(entry.uncompressedSize) || 0;
        const compressionRatio = uncompressedSize / compressedSize;
        summary.maxCompressionRatio = Math.max(summary.maxCompressionRatio, compressionRatio);

        const entryName = String(entry.fileName || '').toLowerCase();
        const entryExtension = path.extname(entryName);
        const encrypted = Boolean((entry.generalPurposeBitFlag || 0) & 0x1);

        if (encrypted) {
          summary.encrypted = true;
        }

        if (entryName === '[content_types].xml') {
          hasContentTypes = true;
        }
        if (entryName === '_rels/.rels') {
          hasRelationships = true;
        }
        if (entryName === 'word/document.xml') {
          hasDocumentXml = true;
        }
        if (entryName === 'ppt/presentation.xml') {
          hasPresentationXml = true;
        }
        if (entryName.endsWith('vbaproject.bin')) {
          summary.containsMacro = true;
        }

        if (BLOCKED_EXTENSIONS.has(entryExtension) || DANGEROUS_EXTENSIONS.has(entryExtension)) {
          if (entryExtension === '.js' || entryExtension === '.vbs' || entryExtension === '.ps1') {
            summary.containsScript = true;
            summary.nestedScripts.push(entryName);
          } else {
            summary.containsExecutable = true;
            summary.nestedExecutables.push(entryName);
          }
        }

        zipFile.readEntry();
      });

      zipFile.once('end', () => {
        summary.looksLikeDocx = hasContentTypes && hasDocumentXml;
        summary.docxValid = hasContentTypes && hasDocumentXml && hasRelationships;
        summary.looksLikePptx = hasContentTypes && hasPresentationXml;
        summary.pptxValid = hasContentTypes && hasPresentationXml && hasRelationships;
        summary.zipBombSuspected =
          summary.totalEntries > 500 ||
          summary.totalUncompressedSize > 150 * 1024 * 1024 ||
          summary.maxCompressionRatio > 150;
        summary.hiddenPayload =
          summary.containsExecutable ||
          summary.containsScript ||
          summary.containsMacro ||
          summary.zipBombSuspected;

        if (summary.encrypted) {
          summary.reasons.push('Encrypted ZIP archive detected.');
        }
        if (summary.containsExecutable) {
          summary.reasons.push('Nested executable content found inside archive.');
        }
        if (summary.containsScript) {
          summary.reasons.push('Nested script content found inside archive.');
        }
        if (summary.containsMacro) {
          summary.reasons.push('Macro-enabled document payload found inside archive.');
        }
        if (summary.zipBombSuspected) {
          summary.reasons.push('Archive compression ratio indicates a possible ZIP bomb.');
        }

        resolve(summary);
      });

      zipFile.once('error', reject);
    });
  });

const inspectArchive = async ({ filePath, buffer }) => {
  if (isZipBuffer(buffer)) {
    return inspectZipArchive(filePath);
  }

  if (isRarBuffer(buffer)) {
    return {
      isArchive: true,
      archiveType: 'rar',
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
      reasons: [
        'RAR archive detected. Deep archive inspection is unavailable, so the upload is treated as high risk.',
      ],
    };
  }

  return {
    isArchive: false,
    archiveType: null,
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
    reasons: [],
  };
};

module.exports = {
  inspectArchive,
  isOleCompoundBuffer,
  isRarBuffer,
  isZipBuffer,
};
