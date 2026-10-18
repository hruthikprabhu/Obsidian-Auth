const net = require('net');

function toCandidates(value) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => toCandidates(item));
  }

  if (value === undefined || value === null) {
    return [];
  }

  return String(value)
    .split(',')
    .map((item) => normalizeIp(item))
    .filter(Boolean);
}

function normalizeIp(value) {
  if (value === undefined || value === null) {
    return '';
  }

  let ip = String(value).trim();
  if (!ip) {
    return '';
  }

  if (ip.startsWith('for=')) {
    ip = ip.slice(4);
  }

  ip = ip.replace(/^"|"$/g, '');
  ip = ip.replace(/^\[|\]$/g, '');

  const portMatch = ip.match(/^\[?([a-fA-F0-9:.]+)\]?:(\d+)$/);
  if (portMatch && net.isIP(portMatch[1])) {
    ip = portMatch[1];
  }

  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }

  const zoneIndex = ip.indexOf('%');
  if (zoneIndex >= 0) {
    ip = ip.slice(0, zoneIndex);
  }

  if (ip === '::1') {
    return '127.0.0.1';
  }

  return ip;
}

function isPrivateIp(value) {
  const ip = normalizeIp(value).toLowerCase();
  if (!ip || ip === 'unknown' || ip === 'localhost') {
    return true;
  }

  if (net.isIP(ip) === 4) {
    const [a, b] = ip.split('.').map((part) => Number(part));
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  if (net.isIP(ip) === 6) {
    return (
      ip === '::1' ||
      ip.startsWith('fc') ||
      ip.startsWith('fd') ||
      ip.startsWith('fe80:')
    );
  }

  return false;
}

function pickBestIp(candidates) {
  const normalized = candidates.map((item) => normalizeIp(item)).filter(Boolean);
  return normalized.find((ip) => !isPrivateIp(ip)) || normalized[0] || 'Unknown';
}

function getClientIp(req) {
  const requestIp = pickBestIp([
    ...toCandidates(req.headers['cf-connecting-ip']),
    ...toCandidates(req.headers['fly-client-ip']),
    ...toCandidates(req.headers['x-real-ip']),
    ...toCandidates(req.headers['x-forwarded-for']),
    req.ip,
    req.socket?.remoteAddress,
    req.connection?.remoteAddress,
  ]);

  const clientReportedIp = normalizeIp(req.headers['x-client-public-ip']);
  if (
    clientReportedIp &&
    !isPrivateIp(clientReportedIp) &&
    (requestIp === 'Unknown' || isPrivateIp(requestIp))
  ) {
    return clientReportedIp;
  }

  return requestIp;
}

function getLocationForIp(ip) {
  const normalizedIp = normalizeIp(ip);
  if (!normalizedIp || normalizedIp === 'Unknown') {
    return 'Unknown';
  }

  if (isPrivateIp(normalizedIp)) {
    return 'Local / Private Network';
  }

  try {
    const geoip = require('geoip-lite');
    const geo = geoip.lookup(normalizedIp);
    if (!geo) {
      return 'Unknown';
    }

    return [geo.city, geo.region, geo.country].filter(Boolean).join(', ') || 'Unknown';
  } catch (error) {
    return 'Unknown';
  }
}

module.exports = {
  getClientIp,
  getLocationForIp,
  isPrivateIp,
  normalizeIp,
};
