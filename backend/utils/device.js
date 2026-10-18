const crypto = require('crypto');
const net = require('net');
const UAParser = require('ua-parser-js');

const { getClientIp, getLocationForIp, normalizeIp, isPrivateIp } = require('./ip');

const normalizeFingerprint = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-f0-9]/g, '')
    .slice(0, 128);

const hashFingerprint = (value) =>
  crypto
    .createHash('sha256')
    .update(String(value || ''))
    .digest('hex');

const parseUserAgent = (ua, preferredName = '') => {
  const parser = new UAParser(String(ua || ''));
  const result = parser.getResult();
  const browser = result.browser?.name || 'Unknown';
  const browserVersion = result.browser?.version || '';
  const os = result.os?.name || 'Unknown';
  const osVersion = result.os?.version || '';
  const deviceType = result.device?.type || 'desktop';
  const deviceModel = result.device?.model || '';
  const deviceVendor = result.device?.vendor || '';
  const deviceName =
    String(preferredName || '').trim() ||
    [deviceVendor, deviceModel].filter(Boolean).join(' ').trim() ||
    (deviceType === 'mobile'
      ? 'Mobile device'
      : deviceType === 'tablet'
        ? 'Tablet'
        : 'Desktop');

  return {
    browser,
    browserVersion,
    os,
    osVersion,
    deviceName,
    deviceType,
    userAgent: String(ua || ''),
  };
};

const getIpSegments = (ip) => {
  const normalized = normalizeIp(ip);
  const family = net.isIP(normalized);
  if (!family) {
    return [];
  }

  if (family === 4) {
    return normalized.split('.');
  }

  return normalized.split(':').filter(Boolean);
};

const hasSignificantIpChange = (previousIp, currentIp) => {
  const previous = normalizeIp(previousIp);
  const current = normalizeIp(currentIp);

  if (!previous || !current || previous === current) {
    return false;
  }

  if (isPrivateIp(previous) || isPrivateIp(current)) {
    return previous !== current;
  }

  const previousFamily = net.isIP(previous);
  const currentFamily = net.isIP(current);
  if (!previousFamily || !currentFamily || previousFamily !== currentFamily) {
    return true;
  }

  const previousSegments = getIpSegments(previous);
  const currentSegments = getIpSegments(current);
  const sharedSegmentCount = previousFamily === 4 ? 3 : 4;

  return previousSegments.slice(0, sharedSegmentCount).join(':') !== currentSegments.slice(0, sharedSegmentCount).join(':');
};

const upsertIpHistory = (history, ipAddress, limit = 10) => {
  const normalizedIp = normalizeIp(ipAddress);
  if (!normalizedIp || normalizedIp === 'Unknown') {
    return Array.isArray(history) ? history : [];
  }

  const now = new Date();
  const existingHistory = Array.isArray(history)
    ? history.map((entry) => ({
        ipAddress: normalizeIp(entry?.ipAddress),
        firstSeenAt: entry?.firstSeenAt ? new Date(entry.firstSeenAt) : now,
        lastSeenAt: entry?.lastSeenAt ? new Date(entry.lastSeenAt) : now,
        location: entry?.location || getLocationForIp(entry?.ipAddress),
      }))
    : [];

  const existingEntry = existingHistory.find((entry) => entry.ipAddress === normalizedIp);
  if (existingEntry) {
    existingEntry.lastSeenAt = now;
    return existingHistory
      .sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime())
      .slice(0, limit);
  }

  existingHistory.unshift({
    ipAddress: normalizedIp,
    firstSeenAt: now,
    lastSeenAt: now,
    location: getLocationForIp(normalizedIp),
  });

  return existingHistory
    .sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime())
    .slice(0, limit);
};

const getDeviceContext = (req) => {
  const userAgent = req.headers['user-agent'] || '';
  const parsed = parseUserAgent(userAgent, req.headers['x-device-name']);
  const clientFingerprint = normalizeFingerprint(req.headers['x-device-fingerprint']);
  const fallbackFingerprint = hashFingerprint(
    [
      userAgent,
      req.headers['accept-language'] || '',
      req.headers['sec-ch-ua-platform'] || '',
      req.headers['sec-ch-ua-mobile'] || '',
      req.headers['x-device-timezone'] || '',
      req.headers['x-device-name'] || '',
    ].join('|')
  );
  const fingerprint = clientFingerprint || fallbackFingerprint;
  const ipAddress = getClientIp(req);

  return {
    ipAddress,
    location: getLocationForIp(ipAddress),
    browser: parsed.browser,
    browserVersion: parsed.browserVersion,
    os: parsed.os,
    osVersion: parsed.osVersion,
    deviceName: parsed.deviceName,
    deviceType: parsed.deviceType,
    userAgent: parsed.userAgent,
    deviceFingerprint: fingerprint,
    fingerprintSource: clientFingerprint ? 'client' : 'fallback',
  };
};

module.exports = {
  getDeviceContext,
  getIpSegments,
  hasSignificantIpChange,
  hashFingerprint,
  normalizeFingerprint,
  parseUserAgent,
  upsertIpHistory,
};
