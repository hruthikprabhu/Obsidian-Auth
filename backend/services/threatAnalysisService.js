const unique = (items = []) => [...new Set(items.filter(Boolean))];

const pushReason = (reasons, reason) => {
  if (reason && !reasons.includes(reason)) {
    reasons.push(reason);
  }
};

const addScore = (current, value) => Math.min(100, current + value);

const resolveRiskLevel = (score) => {
  if (score <= 20) {
    return 'SAFE';
  }

  if (score <= 50) {
    return 'MEDIUM RISK';
  }

  return 'HIGH RISK';
};

const analyzeThreat = ({
  duplicateThreat = null,
  extensionValidation,
  linkThreats,
  malwareScan,
  mimeValidation,
}) => {
  let threatScore = 0;
  const reasons = [];
  const attackTypes = [];
  const archive = mimeValidation.archiveInspection || {};

  if (extensionValidation.dangerousExtension) {
    threatScore = addScore(threatScore, 60);
    attackTypes.push('dangerous_extension');
  }

  if (extensionValidation.hiddenDangerousExtension) {
    threatScore = addScore(threatScore, 25);
    attackTypes.push('hidden_extension');
  }

  if (extensionValidation.doubleExtension && !extensionValidation.hiddenDangerousExtension) {
    threatScore = addScore(threatScore, 15);
    attackTypes.push('double_extension');
  }

  if (extensionValidation.unsupportedExtension) {
    threatScore = addScore(threatScore, extensionValidation.isArchive ? 18 : 22);
    attackTypes.push(extensionValidation.isArchive ? 'archive_upload' : 'unsupported_extension');
  }

  if (mimeValidation.mimeMismatch) {
    threatScore = addScore(threatScore, 40);
    attackTypes.push('mime_spoofing');
  }

  if (mimeValidation.blockedMimeType) {
    threatScore = addScore(threatScore, 45);
    attackTypes.push('blocked_mime');
  }

  if (mimeValidation.unknownMimeType) {
    threatScore = addScore(threatScore, 20);
    attackTypes.push('unknown_mime');
  }

  if (archive.encrypted) {
    threatScore = addScore(threatScore, 30);
    attackTypes.push('encrypted_archive');
  }

  if (archive.containsMacro) {
    threatScore = addScore(threatScore, 28);
    attackTypes.push('macro_payload');
  }

  if (archive.containsExecutable || archive.containsScript) {
    threatScore = addScore(threatScore, 45);
    attackTypes.push('nested_executable');
  }

  if (archive.zipBombSuspected) {
    threatScore = addScore(threatScore, 50);
    attackTypes.push('zip_bomb');
  }

  if (archive.archiveType === 'rar') {
    threatScore = addScore(threatScore, 35);
    attackTypes.push('uninspectable_archive');
  }

  if (linkThreats.hasSuspiciousLink) {
    threatScore = addScore(threatScore, linkThreats.riskPoints || 20);
    attackTypes.push('suspicious_link');
  }

  if (duplicateThreat) {
    threatScore = Math.max(threatScore, 80);
    attackTypes.push('duplicate_malicious_upload');
    pushReason(reasons, 'This file matches a previously blocked malicious upload.');
  }

  if (malwareScan.malwareDetected) {
    threatScore = 100;
    attackTypes.push('malware');
    pushReason(
      reasons,
      malwareScan.signature
        ? `Malware signature detected (${malwareScan.signature}).`
        : 'Malicious file detected and blocked.'
    );
  } else if (!malwareScan.scannerAvailable && malwareScan.blocked) {
    threatScore = Math.max(threatScore, 70);
    attackTypes.push('scanner_unavailable');
    pushReason(reasons, malwareScan.message);
  }

  unique(extensionValidation.reasons).forEach((reason) => pushReason(reasons, reason));
  unique(mimeValidation.reasons).forEach((reason) => pushReason(reasons, reason));
  unique(archive.reasons).forEach((reason) => pushReason(reasons, reason));
  unique(linkThreats.reasons).forEach((reason) => pushReason(reasons, reason));

  const riskLevel = resolveRiskLevel(threatScore);
  const uploadBlocked = Boolean(
    extensionValidation.shouldBlockImmediately ||
      extensionValidation.hiddenDangerousExtension ||
      extensionValidation.unsupportedExtension ||
      mimeValidation.mimeMismatch ||
      mimeValidation.blockedMimeType ||
      !mimeValidation.uploadableMime ||
      archive.encrypted ||
      archive.containsExecutable ||
      archive.containsScript ||
      archive.containsMacro ||
      archive.zipBombSuspected ||
      archive.archiveType === 'rar' ||
      malwareScan.blocked ||
      attackTypes.includes('duplicate_malicious_upload')
  );

  return {
    attackTypes: unique(attackTypes),
    detectionReason:
      reasons.join(' ') ||
      (uploadBlocked ? 'Upload blocked by secure upload policy.' : 'File passed all security checks.'),
    reasons,
    riskLevel,
    scanStatus: uploadBlocked
      ? malwareScan.malwareDetected
        ? 'malware-blocked'
        : 'blocked'
      : 'passed',
    threatScore,
    uploadBlocked,
  };
};

module.exports = {
  analyzeThreat,
  resolveRiskLevel,
};
