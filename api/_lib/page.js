// /api/_lib/page.js
// أدوات مشتركة لصفحات المشاريع (كمباوندات ومولات): نفس ستايل صفحة الوحدة.
const SITE_NAME = 'كابيتال هوم';
const PHONE = '+201555086599';
const PHONE_DISPLAY = '015 5508 6599';

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonForScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

const PAGE_CSS = `
:root{--bg:#0c0c0e;--card:#141417;--gold:#d4af37;--blue:#38bdf8;--green:#22c55e;--wa:#25d366;--txt:#f4f4f5;--muted:#a1a1aa;--line:rgba(212,175,55,.14)}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--txt);font-family:'IBM Plex Sans Arabic',system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;line-height:1.7;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
.wrap{max-width:1060px;margin:0 auto;padding:0 16px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 0;border-bottom:1px solid rgba(255,255,255,.06);flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:16px}
.brand img{width:34px;height:34px;border-radius:8px}
.top-actions{display:flex;gap:8px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;padding:8px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.12)}
.pill-wa{background:var(--wa);color:#04210f;border-color:transparent}
.pill-call{border-color:rgba(212,175,55,.4);color:var(--gold)}
.crumbs{font-size:12px;color:var(--muted);padding:14px 0 6px}
.crumbs a{color:var(--muted)}
.crumbs span{color:var(--gold)}
.grid{display:grid;grid-template-columns:1.15fr .85fr;gap:22px;align-items:start;padding:10px 0 8px}
@media(max-width:860px){.grid{grid-template-columns:1fr;gap:16px}}
.card{background:var(--card);border:1px solid var(--line);border-radius:22px;overflow:hidden}
.gallery{position:relative;background:#0a0a0b}
.gallery-main{width:100%;height:auto;aspect-ratio:4/3;max-height:380px;object-fit:cover;display:block}
.thumbs{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:6px}
.thumbs img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:10px;display:block;opacity:.85}
.thumbs img:hover{opacity:1}
.no-photo{aspect-ratio:4/3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:var(--gold);background:linear-gradient(160deg,#111114,#1a1a1f);font-weight:700;font-size:14px;text-align:center;padding:20px}
.no-photo small{color:var(--muted);font-weight:600;font-size:12px}
.body{padding:18px 18px 20px}
h1{font-size:22px;line-height:1.45;margin:0 0 10px;font-weight:800}
@media(max-width:860px){h1{font-size:19px}}
.price{font-size:26px;font-weight:800;color:var(--blue);margin:2px 0 6px}
@media(max-width:860px){.price{font-size:23px}}
.price small{font-size:12px;color:var(--muted);font-weight:600;display:block;margin-top:2px}
.badges{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 4px}
.chip{font-size:12px;font-weight:700;padding:7px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.07);color:#d4d4d8}
.badge{font-size:12px;font-weight:800;padding:6px 12px;border-radius:10px}
.badge-available{background:rgba(34,197,94,.14);color:#4ade80;border:1px solid rgba(34,197,94,.3)}
.badge-negotiating{background:rgba(245,158,11,.16);color:#fbbf24;border:1px solid rgba(245,158,11,.3)}
.badge-sold{background:rgba(239,68,68,.16);color:#f87171;border:1px solid rgba(239,68,68,.35)}
.cta{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;font-weight:800;font-size:15px;padding:15px 18px;border-radius:14px;border:1px solid transparent;text-align:center}
.btn-wa{background:var(--wa);color:#04210f}
.btn-call{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.12);color:#fff;font-size:14px;padding:12px 18px}
.btn-gold{background:linear-gradient(90deg,var(--gold),#b8952b);color:#0c0c0e}
.btn-ghost{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.12);color:#fff;font-size:14px;padding:12px 18px}
.section{margin-top:18px}
.section h2{font-size:15px;margin:0 0 10px;font-weight:800;color:#fff}
.plan{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
@media(max-width:520px){.plan{grid-template-columns:1fr}}
.plan div{background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:10px 12px;font-size:13px}
.plan b{display:block;color:var(--gold);font-size:12px;margin-bottom:2px;font-weight:700}
ul.bullets{margin:0;padding:0 18px 0 0;list-style:none}
ul.bullets li{position:relative;padding-right:16px;margin-bottom:8px;font-size:14px;color:#e4e4e7}
ul.bullets li::before{content:'';position:absolute;right:0;top:10px;width:6px;height:6px;border-radius:50%;background:var(--gold)}
.side .card{padding:16px}
.side h2{font-size:15px;margin:0 0 12px}
.mini{display:flex;gap:10px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.06)}
.mini:last-child{border-bottom:0;padding-bottom:0}
.mini img,.mini .ph{width:74px;height:56px;border-radius:10px;object-fit:cover;flex:0 0 auto;background:#1b1b1f;display:flex;align-items:center;justify-content:center;color:var(--gold);font-size:11px;font-weight:700}
.mini h3{font-size:13px;margin:0 0 3px;font-weight:700;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mini .p{font-size:13px;font-weight:800;color:var(--blue)}
.mini .l{font-size:11px;color:var(--muted)}
.foot{border-top:1px solid rgba(255,255,255,.07);margin-top:26px;padding:20px 0 34px;font-size:12px;color:var(--muted);display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between}
.foot a{color:var(--gold)}
.note{font-size:12px;color:var(--muted);margin-top:8px}
.msg{max-width:560px;margin:60px auto;text-align:center;padding:0 16px}
.msg .icon{font-size:40px;margin-bottom:10px}
.msg h1{font-size:22px;margin-bottom:8px}
.msg p{color:var(--muted);font-size:14px;margin-bottom:18px}
`;

function pageShell({ title, description, canonical, image, robots, jsonLd, body, origin }) {
  return `<!DOCTYPE html>
<html lang="ar-EG" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="${esc(robots)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:site_name" content="${esc(SITE_NAME)}">
<meta property="og:locale" content="ar_EG">
${image ? `<meta property="og:image" content="${esc(image)}">\n<meta name="twitter:image" content="${esc(image)}">\n` : ''}<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="theme-color" content="#0c0c0e">
<meta name="geo.region" content="EG-MN">
<meta name="geo.placename" content="المنيا">
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="/manifest.json">
<link rel="preload" as="style" href="/fonts/fonts.css">
<link rel="stylesheet" href="/fonts/fonts.css">
<style>${PAGE_CSS}</style>
${jsonLd ? `<script type="application/ld+json">${jsonForScript(jsonLd)}</script>` : ''}
</head>
<body>
<div class="wrap">
${body}
</div>
</body>
</html>`;
}

function headerHTML() {
  return `<div class="top">
  <a class="brand" href="/"><img src="/brand-logo-144.webp" alt="كابيتال هوم" width="34" height="34"> كابيتال هوم</a>
  <div class="top-actions">
    <a class="pill pill-call" href="tel:${PHONE}">📞 <span dir="ltr">${PHONE_DISPLAY}</span></a>
    <a class="pill pill-wa" href="https://wa.me/${PHONE.replace('+', '')}" rel="noopener">واتساب</a>
  </div>
</div>`;
}

function footerHTML() {
  return `<div class="foot">
  <div>كابيتال هوم — عقارات المنيا والمنيا الجديدة · <a href="tel:${PHONE}"><span dir="ltr">${PHONE_DISPLAY}</span></a></div>
  <div><a href="/">كل الوحدات</a> · <a href="/area/minya">عقارات المنيا</a> · <a href="/area/new-minya">عقارات المنيا الجديدة</a></div>
</div>`;
}


module.exports = { SITE_NAME, PHONE, PHONE_DISPLAY, esc, jsonForScript, PAGE_CSS, pageShell, headerHTML, footerHTML };
