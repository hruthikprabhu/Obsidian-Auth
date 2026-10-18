const SecurityAlert = require('../models/SecurityAlert');
const ThreatLog = require('../models/ThreatLog');
const { publishSecurityEvent } = require('./securityEventStream');

const serializeSecurityAlert = (alert) => ({
  _id: alert?._id || null,
  title: alert?.title || '',
  severity: alert?.severity || 'Low',
  userId: alert?.userId || null,
  managerId: alert?.managerId || null,
  alertType: alert?.alertType || '',
  description: alert?.description || '',
  resolved: Boolean(alert?.resolved),
  createdAt: alert?.createdAt || null,
});

const createSecurityAlert = async (payload) => {
  const alert = await SecurityAlert.create(payload);
  publishSecurityEvent('security-alert', serializeSecurityAlert(alert));
  return alert;
};

const createAlertsForThreat = async (threatLog) => {
  if (!threatLog) {
    return [];
  }

  const createdAlerts = [];
  const now = Date.now();
  const last15Minutes = new Date(now - 15 * 60 * 1000);
  const last30Minutes = new Date(now - 30 * 60 * 1000);

  if (threatLog.malwareDetected) {
    createdAlerts.push(
      await createSecurityAlert({
        title: 'Malware Upload Blocked',
        severity: 'Critical',
        userId: threatLog.userId,
        managerId: threatLog.managerId || null,
        alertType: 'malware-detected',
        description: `Malicious upload blocked for ${threatLog.originalName || threatLog.fileName || 'a file'}. ${threatLog.detectionReason}`,
        threatLogId: threatLog._id,
      })
    );
  } else if (threatLog.uploadBlocked) {
    createdAlerts.push(
      await createSecurityAlert({
        title: 'Dangerous Upload Blocked',
        severity: threatLog.riskLevel === 'HIGH RISK' ? 'High' : 'Medium',
        userId: threatLog.userId,
        managerId: threatLog.managerId || null,
        alertType: threatLog.attackTypes?.includes('suspicious_link')
          ? 'suspicious-link'
          : 'blocked-upload',
        description: `${threatLog.originalName || threatLog.fileName || 'File'} was blocked. ${threatLog.detectionReason}`,
        threatLogId: threatLog._id,
      })
    );
  }

  if (threatLog.suspiciousLink) {
    createdAlerts.push(
      await createSecurityAlert({
        title: 'Suspicious Link Detected',
        severity: 'High',
        userId: threatLog.userId,
        managerId: threatLog.managerId || null,
        alertType: 'suspicious-link',
        description: `Link threat indicators were found in ${threatLog.originalName || threatLog.fileName || 'an uploaded file'}.`,
        threatLogId: threatLog._id,
      })
    );
  }

  if (threatLog.uploadBlocked) {
    const repeatCount = await ThreatLog.countDocuments({
      userId: threatLog.userId,
      uploadBlocked: true,
      createdAt: { $gte: last15Minutes },
    });

    if (repeatCount === 3 || repeatCount === 5) {
      createdAlerts.push(
        await createSecurityAlert({
          title: 'Repeated Failed Uploads',
          severity: repeatCount >= 5 ? 'High' : 'Medium',
          userId: threatLog.userId,
          managerId: threatLog.managerId || null,
          alertType: 'repeated-failed-uploads',
          description: `${repeatCount} blocked uploads were recorded from the same account within 15 minutes.`,
          threatLogId: threatLog._id,
          metadata: { repeatCount },
        })
      );
    }
  }

  const threatSpikeCount = await ThreatLog.countDocuments({
    uploadBlocked: true,
    riskLevel: 'HIGH RISK',
    createdAt: { $gte: last30Minutes },
  });

  if (threatSpikeCount === 5 || threatSpikeCount === 10) {
    createdAlerts.push(
      await createSecurityAlert({
        title: 'Threat Spike Detected',
        severity: 'Critical',
        userId: threatLog.userId,
        managerId: threatLog.managerId || null,
        alertType: 'threat-spike',
        description: `${threatSpikeCount} high-risk uploads were blocked platform-wide in the last 30 minutes.`,
        threatLogId: threatLog._id,
        metadata: { threatSpikeCount },
      })
    );
  }

  return createdAlerts;
};

module.exports = {
  createAlertsForThreat,
  createSecurityAlert,
  serializeSecurityAlert,
};
