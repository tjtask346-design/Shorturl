/**
 * Silent bot detection.
 *
 * Combines server-side header analysis (fast, always available) with
 * optional client-side beacon data (canvas/WebGL fingerprint) for
 * higher accuracy on site-entry paths.
 *
 * Philosophy: never block legitimate traffic. A likely-bot still gets
 * redirected normally, but its click is NOT counted in analytics.
 */
import crypto from 'crypto';

// ─── Known bot User-Agent patterns ─────────────
const BOT_UA_PATTERNS = [
  /bot\b/i, /crawler/i, /spider/i, /scraper/i, /slurp/i,
  /curl\//i, /wget\//i, /httpie/i,
  /python-requests/i, /python-urllib/i, /aiohttp/i,
  /go-http-client/i, /okhttp/i, /libwww/i, /java\//i, /apache-httpclient/i,
  /headlesschrome/i, /phantomjs/i, /slimerjs/i, /selenium/i,
  /puppeteer/i, /playwright/i, /electron\//i, /cef/i,
  /facebookexternalhit/i, /whatsapp/i, /telegrambot/i, /discordbot/i,
  /slackbot/i, /twitterbot/i, /linkedinbot/i, /skypeuripreview/i,
  /googlebot/i, /bingbot/i, /yandexbot/i, /baiduspider/i, /duckduckbot/i,
  /ahrefs/i, /semrush/i, /mj12bot/i, /dotbot/i, /petalbot/i,
  /uptimerobot/i, /pingdom/i, /statuscake/i, /monitoring/i,
  /zgrab/i, /masscan/i, /nmap/i, /nikto/i, /sqlmap/i,
];

// ─── Header scoring (works on every request) ───
export function scoreHeaders(req) {
  const ua = req.headers['user-agent'] || '';
  const accept = req.headers['accept'] || '';
  const acceptLang = req.headers['accept-language'] || '';
  const acceptEnc = req.headers['accept-encoding'] || '';
  const secChUa = req.headers['sec-ch-ua'];
  const secFetch = req.headers['sec-fetch-mode'];
  const connection = req.headers['connection'] || '';

  const labels = [];
  let score = 0;

  // ── Empty or short UA: strong signal ──
  if (!ua.trim()) {
    labels.push('empty_ua');
    score += 80;
  } else if (ua.length < 25) {
    labels.push('short_ua');
    score += 35;
  }

  // ── Known bot pattern ──
  for (const re of BOT_UA_PATTERNS) {
    if (re.test(ua)) {
      labels.push('known_bot_ua');
      score += 75;
      break;
    }
  }

  // ── Modern browsers send sec-ch-ua (Chrome 89+, Edge 89+) ──
  // If UA claims Chrome/Edge desktop but header missing → likely spoofed
  const claimsChromium = /Chrome\//.test(ua) || /Edg\//.test(ua);
  const isMobileUA = /Mobi|Android|iPhone|iPad/i.test(ua);
  if (claimsChromium && !isMobileUA && !secChUa) {
    labels.push('chrome_no_sec_ch_ua');
    score += 25;
  }

  // ── Missing standard headers (soft) ──
  if (!accept) {
    labels.push('no_accept');
    score += 12;
  }
  if (!acceptLang) {
    // Many legit mobile redirects lack accept-language — small penalty
    labels.push('no_accept_language');
    score += 10;
  }
  if (!acceptEnc) {
    labels.push('no_accept_encoding');
    score += 8;
  }

  // ── HTTP/1.0 style headers ──
  if (/^keep-alive$/i.test(connection) && !secFetch) {
    // Legacy but not necessarily bot — small signal
    score += 5;
  }

  const likelyBot = score >= 50;
  return {
    score,
    labels,
    likelyBot,
    confidence: likelyBot ? Math.min(100, score) : Math.max(0, 100 - score),
  };
}

// ─── Beacon scoring (client-side fingerprint data) ──
export function scoreBeacon(beacon) {
  if (!beacon || typeof beacon !== 'object') {
    return { score: 0, labels: [], skipped: true };
  }
  const labels = [];
  let score = 0;

  // Canvas fingerprint missing → headless / privacy-stripped
  if (!beacon.canvasHash) {
    labels.push('no_canvas');
    score += 25;
  }

  // No declared languages → classic bot
  if (!Array.isArray(beacon.langs) || beacon.langs.length === 0) {
    labels.push('no_langs');
    score += 20;
  }

  // hardwareConcurrency missing or =1 (real phones usually ≥4)
  if (!beacon.hc || beacon.hc < 1) {
    labels.push('no_hc');
    score += 15;
  }

  // Headless defaults: 800x600 or 1024x768 without devicePixelRatio info
  if (beacon.screen === '800x600' || beacon.screen === '1024x768') {
    labels.push('headless_screen');
    score += 22;
  }

  // WebGL vendor = null / Mesa / SwiftShader (headless defaults)
  if (beacon.webglVendor && /mesa|swiftshader|llvmpipe/i.test(beacon.webglVendor)) {
    labels.push('swiftshader_webgl');
    score += 30;
  }

  // UTC timezone but English locale → strong signal for datacenter bots
  if (beacon.tz === 'UTC' && Array.isArray(beacon.langs) && beacon.langs.length > 0 && !beacon.langs.some(l => /en|UTC/i.test(l))) {
    labels.push('tz_mismatch');
    score += 12;
  }

  return { score, labels };
}

// ─── Combined score ───
export function scoreRequest(req, beacon) {
  const headers = scoreHeaders(req);
  const beaconScore = scoreBeacon(beacon);

  const totalScore = Math.min(100, headers.score + (beaconScore.score || 0));
  const allLabels = [...headers.labels, ...(beaconScore.labels || [])];
  const likelyBot = totalScore >= 55;

  return {
    likelyBot,
    score: totalScore,
    labels: allLabels,
    confidence: likelyBot ? Math.min(100, totalScore) : Math.max(0, 100 - totalScore),
  };
}

// ─── Privacy-preserving visitor hash ───
export function visitorHash(req) {
  const ip = (req.headers['x-forwarded-for']?.split(',')[0].trim()
    || req.headers['x-real-ip']
    || req.socket?.remoteAddress
    || 'unknown');
  const ua = req.headers['user-agent'] || '';
  return crypto.createHash('sha256').update(`${ip}|${ua}`).digest('hex').slice(0, 16);
}
