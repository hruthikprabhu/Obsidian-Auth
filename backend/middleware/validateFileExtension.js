const {
  ALLOWED_EXTENSIONS,
  ARCHIVE_EXTENSIONS,
  BLOCKED_EXTENSIONS,
  DANGEROUS_EXTENSIONS,
  getExtension,
} = require('../constants/upload');
const { sanitizeOriginalName } = require('../utils/uploadUtils');

const KNOWN_EXTENSION_SEGMENTS = new Set([
  ...ALLOWED_EXTENSIONS,
  ...ARCHIVE_EXTENSIONS,
  ...BLOCKED_EXTENSIONS,
  ...DANGEROUS_EXTENSIONS,
]);

const validateFileExtension = ({ originalName }) => {
  const normalizedName = sanitizeOriginalName(originalName);
  const extension = getExtension(normalizedName);
  const segments = normalizedName
    .toLowerCase()
    .split('.')
    .slice(1)
    .map((segment) => `.${segment}`)
    .filter(Boolean);
  const embeddedExtensions = segments.slice(0, -1).filter((segment) => KNOWN_EXTENSION_SEGMENTS.has(segment));
  const dangerousSegments = segments.filter((segment) => BLOCKED_EXTENSIONS.has(segment));
  const reasons = [];

  if (!extension) {
    reasons.push('Missing file extension.');
  }

  if (embeddedExtensions.length) {
    reasons.push(`Double extension detected (${embeddedExtensions.join(', ')}).`);
  }

  const dangerousExtension = BLOCKED_EXTENSIONS.has(extension) || DANGEROUS_EXTENSIONS.has(extension);
  if (dangerousExtension) {
    reasons.push(`Dangerous file extension blocked (${extension}).`);
  }

  if (dangerousSegments.length > 1 || (dangerousSegments.length === 1 && dangerousSegments[0] !== extension)) {
    reasons.push('Hidden dangerous extension found in the file name.');
  }

  const isArchive = ARCHIVE_EXTENSIONS.has(extension);
  const isAllowedUploadExtension = ALLOWED_EXTENSIONS.has(extension);
  const unsupportedExtension = !dangerousExtension && !isAllowedUploadExtension;

  if (unsupportedExtension) {
    reasons.push(
      isArchive
        ? `Archive upload detected (${extension}). Archive files require deep inspection and are not accepted for storage.`
        : `Unsupported file extension detected (${extension || 'none'}).`
    );
  }

  return {
    originalName: normalizedName,
    extension,
    embeddedExtensions,
    dangerousExtension,
    hiddenDangerousExtension: dangerousSegments.some((segment) => segment !== extension),
    doubleExtension: embeddedExtensions.length > 0,
    isArchive,
    isAllowedUploadExtension,
    unsupportedExtension,
    shouldBlockImmediately: dangerousExtension,
    reasons,
  };
};

module.exports = {
  validateFileExtension,
};
