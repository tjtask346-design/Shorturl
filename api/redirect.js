const links = require('../links.json');

const RESERVED = new Set([
  'index', 'api', 'admin', 'links', 'favicon', 'robots', 'sitemap',
  'vercel', 'public', 'assets', 'static'
]);

export default function handler(req, res) {
  const { alias } = req.query;

  // ── 1. Validate input ────────────────────────────────────────
  if (!alias || typeof alias !== 'string') {
    return send404(res, null);
  }

  const normalized = alias.toLowerCase().replace(/^\/+|\/+$/g, '');

  if (!/^[a-z0-9-_]+$/.test(normalized) || RESERVED.has(normalized)) {
    return send404(res, normalized);
  }

  // ── 2. Lookup ─────────────────────────────────────────────────
  const entry = links[normalized];
  const targetUrl = typeof entry === 'string' ? entry : entry?.url;

  if (!targetUrl) {
    return send404(res, normalized);
  }

  // ── 3. Real HTTP redirect ────────────────────────────────────
  //  302 = temporary (আপনি যেকোনো সময় গন্তব্য বদলাতে পারবেন)
  //  301 = permanent (ব্রাউজার ক্যাশে করে রাখে, বদলানো কঠিন)
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
  return res.redirect(302, targetUrl);
}

// ── Utility: branded 404 page ──────────────────────────────────
function send404(res, alias) {
  res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(`<!DOCTYPE html>
<html lang="bn">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>লিঙ্ক পাওয়া যায়নি · AimShort</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&family=Hind+Siliguri:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{
    font-family:'Inter','Hind Siliguri',system-ui,sans-serif;
    background:#08080c;color:#f5f5f7;min-height:100vh;
    display:grid;place-items:center;padding:24px;
    background-image:radial-gradient(ellipse 70% 50% at 50% 0%,rgba(99,102,241,.2),transparent),radial-gradient(ellipse 60% 50% at 50% 100%,rgba(168,85,247,.15),transparent);
  }
  .box{
    width:100%;max-width:440px;padding:44px 32px;text-align:center;
    background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);
    border-radius:20px;backdrop-filter:blur(16px);
  }
  .code{
    font-size:88px;font-weight:800;letter-spacing:-.05em;line-height:1;
    background:linear-gradient(135deg,#6366f1 0%,#a855f7 100%);
    -webkit-background-clip:text;-webkit-text-fill-color:transparent;
    margin-bottom:16px;
  }
  h1{font-size:20px;font-weight:700;margin-bottom:10px}
  p{color:#8b8b9a;font-size:14.5px;line-height:1.6}
  .alias{margin-top:16px;padding:10px 16px;display:inline-block;
    background:rgba(129,140,248,.1);border:1px solid rgba(129,140,248,.25);
    border-radius:10px;font-size:13px;color:#c7d2fe;
    font-family:monospace;word-break:break-all;max-width:100%}
  .btn{
    display:inline-flex;align-items:center;gap:8px;margin-top:28px;
    padding:12px 26px;background:linear-gradient(135deg,#6366f1,#a855f7);
    color:white;text-decoration:none;border-radius:12px;
    font-weight:600;font-size:15px;transition:transform .2s;
    box-shadow:0 4px 20px rgba(99,102,241,.35);
  }
  .btn:hover{transform:translateY(-2px)}
</style>
</head>
<body>
  <div class="box">
    <div class="code">404</div>
    <h1>লিঙ্কটি পাওয়া যায়নি</h1>
    <p>সম্ভবত এটি এখনো তৈরি হয়নি, অথবা ভুল বানান।</p>
    ${alias ? `<div class="alias">/${alias}</div>` : ''}
    <div><a href="/" class="btn">← হোমে ফিরে যান</a></div>
  </div>
</body>
</html>`);
}
