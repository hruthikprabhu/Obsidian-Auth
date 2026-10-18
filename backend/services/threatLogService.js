const ThreatLog = require('../models/ThreatLog');
const { createAlertsForThreat } = require('./securityAlertService');
const { publishSecurityEvent } = require('./securityEventStream');

const serializeThreatLog = (log) => ({
  _id: log?._id || null,
  userId: log?.userId || null,
  managerId: log?.managerId || null,
  userRole: log?.userRole || 'user',
  userName: log?.userName || '',
  userEmail: log?.userEmail || '',
  fileId: log?.fileId || null,
  fileName: log?.fileName || '',
  originalName: log?.originalName || '',
  fileType: log?.fileType || '',
  mimeType: log?.mimeType || '',
  ipAddress: log?.ipAddress || '',
  threatScore: Number(log?.threatScore || 0),
  riskLevel: log?.riskLevel || 'SAFE',
  detectionReason: log?.detectionReason || '',
  attackTypes: Array.isArray(log?.attackTypes) ? log.attackTypes : [],
  malwareDetected: Boolean(log?.malwareDetected),
  suspiciousLink: Boolean(log?.suspiciousLink),
  uploadBlocked: Boolean(log?.uploadBlocked),
  scanStatus: log?.scanStatus || 'pending',
  scanResult: log?.scanResult || {},
  createdAt: log?.createdAt || null,
});

const publishThreatLog = (log) => {
  publishSecurityEvent('threat-log', serializeThreatLog(log));
};

const createThreatLog = async (payload, { createAlerts = true } = {}) => {
  const log = await ThreatLog.create(payload);
  publishThreatLog(log);

  if (createAlerts) {
    await createAlertsForThreat(log);
  }

  return log;
};

const createThreatLogs = async (payloads = [], { createAlerts = false } = {}) => {
  if (!payloads.length) {
    return [];
  }

  const logs = await ThreatLog.insertMany(payloads, { ordered: true });
  logs.forEach((log) => publishThreatLog(log));

  if (createAlerts) {
    for (const log of logs) {
      await createAlertsForThreat(log);
    }
  }

  return logs;
};

module.exports = {
  createThreatLog,
  createThreatLogs,
  serializeThreatLog,
};
