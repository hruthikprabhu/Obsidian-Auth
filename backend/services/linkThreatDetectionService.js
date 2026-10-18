const net = require('net');

const SHORTENER_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'bit.do',
  'rebrand.ly',
  'is.gd',
  'buff.ly',
  'shorturl.at',
]);

const SUSPICIOUS_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'file:',
  'vbscript:',
]);

const SUSPICIOUS_KEYWORDS = [
  'login',
  'verify',
  'secure',
  'update',
  'account',
  'password',
  'signin',
  'wallet',
  'invoice',
  'payment',
  'sso',
];

const SUSPICIOUS_TLDS = ['.zip', '.mov', '.xyz', '.top', '.click', '.link'];
const URL_PATTERN = /\b((?:https?:\/\/|www\.)[^\s<>"'`]+)\b/gi;

const normalizeUrlCandidate = (value) => {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return '';
  }

  if (/^www\./i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  return trimmed;
};

const scoreUrl = (candidate) => {
  const reasons = [];
  let score = 0;

  try {
    const parsed = new URL(normalizeUrlCandidate(candidate));
    const protocol = String(parsed.protocol || '').toLowerCase();
    const hostname = String(parsed.hostname || '').toLowerCase();
    const pathname = `${parsed.pathname || ''}${parsed.search || ''}`.toLowerCase();

    if (SUSPICIOUS_PROTOCOLS.has(protocol)) {
      reasons.push(`Unsafe protocol detected (${protocol}).`);
      score += 40;
    }

    if (protocol && !['http:', 'https:'].includes(protocol)) {
      reasons.push(`Unsupported external protocol detected (${protocol}).`);
      score += 25;
    }

    if (SHORTENER_HOSTS.has(hostname)) {
      reasons.push('Shortened URL detected.');
      score += 18;
    }

    if (hostname.includes('xn--')) {
      reasons.push('Punycode domain detected.');
      score += 20;
    }

    if (net.isIP(hostname)) {
      reasons.push('Raw IP address used as external domain.');
      score += 16;
    }

    if (SUSPICIOUS_TLDS.some((tld) => hostname.endsWith(tld))) {
      reasons.push('High-risk top-level domain detected.');
      score += 18;
    }

    if (SUSPICIOUS_KEYWORDS.some((keyword) => hostname.includes(keyword) || pathname.includes(keyword))) {
      reasons.push('Phishing-style keyword detected inside the URL.');
      score += 12;
    }

    if (/(redirect|target|url|next|dest|continue)=https?:/i.test(parsed.search)) {
      reasons.push('Redirect parameter detected inside the URL.');
      score += 15;
    }

    return {
      candidate,
      hostname,
      parsed: parsed.toString(),
      reasons,
      score,
      suspicious: score > 0,
    };
  } catch (error) {
    return {
      candidate,
      hostname: '',
      parsed: '',
      reasons: ['Malformed or invalid URL detected.'],
      score: 12,
      suspicious: true,
    };
  }
};

const extractUrls = (content = '') => {
  const source = String(content || '');
  const matches = source.match(URL_PATTERN) || [];
  return [...new Set(matches.map((match) => match.trim()).filter(Boolean))].slice(0, 50);
};

const detectSuspiciousLinks = ({
  description = '',
  fileName = '',
  textPreview = '',
}) => {
  const links = extractUrls([description, fileName, textPreview].filter(Boolean).join('\n'));
  const results = links.map((link) => scoreUrl(link));
  const suspiciousResults = results.filter((result) => result.suspicious);
  const totalScore = suspiciousResults.reduce((sum, item) => sum + item.score, 0);

  return {
    hasSuspiciousLink: suspiciousResults.length > 0,
    links: results,
    reasons: [...new Set(suspiciousResults.flatMap((item) => item.reasons))],
    riskPoints: Math.min(40, totalScore),
  };
};

module.exports = {
  detectSuspiciousLinks,
};
