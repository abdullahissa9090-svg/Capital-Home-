// /api/property-page.js
// صفحة الوحدة (/property/:id) — صفحة حقيقية بسيرفر-سايد لكل عقار.
//
// قبل كده كان كل لينك عقار بيرجّع نفس HTML الصفحة الرئيسية: نفس العنوان والوصف
// والكانونيكال وصورة المشاركة، والزائر بيشوف صفحة فيها الرئيسية كلها. النتيجة:
// جوجل بيشوف صفحة رئيسية مكررة 75 مرة، وواتساب/فيسبوك بيعرضوا صورة البراند
// بدل صورة الوحدة، ومفيش أي زرار تواصل جنب السعر.
//
// الدالة دي بترجّع صفحة مستقلة للوحدة: عنوان ووصف وكانونيكال وOG خاصين بيها،
// H1 باسم الوحدة، السعر، الصور، التفاصيل، زرار واتساب برسالة جاهزة فيها كود
// الوحدة واسمها وسعرها، وProduct schema للوحدة دي بس. أي كود مش موجود في
// الشيت بيرجّع 404 حقيقي بدل الصفحة الرئيسية.

const SHEET_ID = '1ghSjffYNF3HaeokjO6kQTTAoL0o7AKZkyUbkJihqmSs';
const SHEET_GID = '0';
const SHEET_GVIZ_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=${SHEET_GID}&headers=1`;
const BASE_URL = 'https://www.capitalhome-eg.com';
const SITE_NAME = 'كابيتال هوم';
const PHONE = '+201555086599';
const PHONE_DISPLAY = '015 5508 6599';
const { getMainSheetText } = require('./_lib/sheetsource');
const { normalizeStatus, schemaAvailability } = require('./_lib/cards');
const fs = require('fs');
const path = require('path');

const ID_RE = /^[\w\-. \u0600-\u06FF]{1,60}$/;

const PAYMENT_PLAN_KEYWORDS = [
  ['offer', 'الأوفر'],
  ['paid', 'المدفوع'],
  ['remaining', 'المتبقي'],
  ['value', 'قيمة القسط']
];

// تصحيحات عرض بسيطة لبعض القيم المكتوبة في الشيت (من غير تعديل الشيت نفسه)
const FINISHING_FIXES = {
  'علطوب': 'على الطوب',
  'علي الطوب': 'على الطوب'
};

function resolveColumnKey(label) {
  const raw = String(label || '').trim();
  if (!raw) return null;
  const parenMatch = raw.match(/\(([a-zA-Z]+)\)/);
  if (parenMatch) return parenMatch[1].toLowerCase();
  for (const [key, keyword] of PAYMENT_PLAN_KEYWORDS) {
    if (raw.includes(keyword)) return key;
  }
  return null;
}

function cellText(cell) {
  if (!cell) return '';
  if (cell.v !== null && cell.v !== undefined) return String(cell.v).trim();
  return cell.f !== null && cell.f !== undefined ? String(cell.f).trim() : '';
}

function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonForScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/-->/g, '--\\u003e');
}

async function fetchText(url, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const r = await fetch(url, { signal: controller.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally {
    clearTimeout(timer);
  }
}

function parseGviz(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end < start) throw new Error('bad gviz response');
  return JSON.parse(text.substring(start, end + 1));
}

function parseBulletList(raw) {
  if (!raw) return [];
  let text = String(raw).replace(/\\n/g, '\n').replace(/\\(?=\S)/g, '\n');
  if (!text.includes('\n') && (text.match(/\|/g) || []).length >= 2) text = text.replace(/\|/g, '\n');
  return text.split('\n').map((x) => x.trim()).filter(Boolean);
}

function parseMetaList(raw) {
  if (!raw) return [];
  const text = String(raw).trim();
  if (text.startsWith('[') && text.endsWith(']')) {
    const quoted = [...text.matchAll(/"(.*?)"/g)].map((m) => m[1].trim()).filter(Boolean);
    if (quoted.length) return quoted;
  }
  return text.split('|').map((x) => x.trim()).filter(Boolean);
}

function parseSheetDate(raw) {
  const s = String(raw || '').trim();
  const gviz = s.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})\)$/);
  if (gviz) return new Date(Number(gviz[1]), Number(gviz[2]), Number(gviz[3]));
  return null;
}

function formatDate(date) {
  if (!date) return '';
  try {
    return date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
  } catch (e) {
    return '';
  }
}

function normalizeLocation(loc) {
  const clean = String(loc || '').trim();
  if (!clean) return '';
  if (clean.includes('المنيا')) return clean.includes('الجديدة') ? 'المنيا الجديدة' : 'المنيا';
  return clean;
}

function rowToProperty(get) {
  const id = get('id');
  const title = get('title');
  const category = get('category');
  if (!id || !title || !category) return null;
  const statusRaw = get('status').toLowerCase();
  const finishing = get('finishing');
  return {
    id,
    category,
    title,
    price: Number(String(get('price')).replace(/[^\d.]/g, '')) || 0,
    priceText: get('pricetext'),
    locationCategory: get('locationcategory'),
    area: normalizeLocation(get('locationcategory')),
    finishing: FINISHING_FIXES[finishing] || finishing,
    image: get('image'),
    meta: parseMetaList(get('meta')),
    bullets: parseBulletList(get('bullets')),
    contactText: get('customcontacttext'),
    status: normalizeStatus(statusRaw),
    sold: normalizeStatus(statusRaw) === 'sold',
    reserved: normalizeStatus(statusRaw) === 'reserved',
    negotiating: normalizeStatus(statusRaw) === 'negotiating',
    offer: get('offer'),
    paid: get('paid'),
    remaining: get('remaining'),
    installment: get('value'),
    priceUpdated: parseSheetDate(get('priceupdated'))
  };
}

// بيرجّع { prop }
// sheetText: نص الشيت (من كاش السيرفر). لو مش موجود بنقراه مباشرة زي الأول.
async function loadProperty(id, sheetText) {
  const data = parseGviz(sheetText || await fetchText(SHEET_GVIZ_URL, 6000));
  const cols = (data && data.table && data.table.cols) || [];
  const rows = (data && data.table && data.table.rows) || [];
  const map = {};
  cols.forEach((c, i) => {
    const k = resolveColumnKey(c && c.label);
    if (k && !(k in map)) map[k] = i;
  });
  if (map.id === undefined) throw new Error('sheet_unreachable');
  const make = (r) => rowToProperty((k) => (map[k] === undefined ? '' : cellText(r && r.c && r.c[map[k]])));

  const all = rows.map(make).filter(Boolean);
  const prop = all.find((p) => p.id === id) || null;
  return { prop };
}

// الصورة اللي في الشيت ممكن تكون اسم ملف مش مرفوع (أو مسار مش موجود).
// ملفات الموقع الثابتة مش جوه دالة السيرفر على فيرسل، فبنحوّل المسار لرابط
// كامل ونسأل السيرفر نفسه (HEAD) قبل ما نحط الصورة. لو مش موجودة بنعرض بلوك
// "الصور تتوفر عند الطلب" بدل أيقونة صورة مكسورة.
async function urlExists(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    return res.ok;
  } catch (e) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function loadPhotos(origin, prop) {
  const out = [];
  try {
    const gallery = JSON.parse(await fetchText(origin + '/photo-gallery.json', 4000));
    const list = (gallery && gallery.galleries && gallery.galleries[prop.id]) || [];
    // صور لوحة الإدارة مرفوعة فعلاً، فبناخدها زي ما هي
    list.forEach((p) => {
      const abs = toAbsolute(origin, p);
      if (abs) out.push(abs);
    });
  } catch (e) { /* الشيت فيه صورة احتياطية */ }
  if (!out.length) {
    const abs = toAbsolute(origin, prop.image);
    if (abs && await urlExists(abs)) out.push(abs);
  }
  return out;
}

function toAbsolute(origin, p) {
  const v = String(p || '').trim();
  if (!v) return '';
  if (/^https:\/\//i.test(v)) return v;
  if (/^http:\/\//i.test(v) || v.startsWith('//')) return '';
  return origin + (v.startsWith('/') ? v : '/' + v);
}

function formatPrice(prop) {
  if (prop.priceText) return prop.priceText;
  if (prop.price > 0) return prop.price.toLocaleString('en-US') + ' جنيه';
  return 'تواصل لمعرفة السعر';
}

function sizeOf(prop) {
  const fromMeta = prop.meta.map((m) => m.match(/(\d{2,4})\s*(?:متر|م(?![a-zA-Z\u0600-\u06FF]))/)).find(Boolean);
  if (fromMeta) return fromMeta[1];
  const fromBullets = prop.bullets.map((b) => b.match(/المساحة[^\d]{0,12}([\d,\.]+)/)).find(Boolean);
  return fromBullets ? fromBullets[1].replace(/[^\d]/g, '') : '';
}

function roomsOf(prop) {
  const hit = prop.bullets.concat(prop.meta).map((b) => b.match(/(\d{1,2})\s*(?:غرفة|غرف)/)).find(Boolean);
  return hit ? Number(hit[1]) : 0;
}

function areaLabel(prop) { return prop.area || 'المنيا'; }

function areaPath(prop) { return areaLabel(prop) === 'المنيا الجديدة' ? 'new-minya' : 'minya'; }

function escapeRe(s) { return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function stripLeading(text, words) {
  let out = String(text || '').trim();
  words.filter(Boolean).forEach((w) => {
    out = out.replace(new RegExp('^\\s*' + escapeRe(w) + '\\s*'), '');
  });
  return out.replace(/^[\s\u2013\-\u2014\u00b7:,]+/, '').trim();
}

// العنوان اللي جوجل بيعرضه: النوع + المساحة + "للبيع في" + المنطقة، وبعده أوضح وصف للوحدة
function buildSeoHead(prop) {
  const size = sizeOf(prop);
  return [prop.category || 'عقار', size ? size + 'م' : '', 'للبيع في ' + areaLabel(prop)].filter(Boolean).join(' ');
}

function trimToBudget(text, budget) {
  const clean = String(text || '').trim();
  if (clean.length <= budget) return clean;
  let cut = clean.slice(0, budget);
  const space = cut.lastIndexOf(' ');
  if (space > 8) cut = cut.slice(0, space);
  return cut.replace(/[\s\u2013\-\u2014\u00b7:,]+$/, '').trim();
}

function cleanTail(text, size) {
  let out = String(text || '').replace(/\s+/g, ' ').trim();
  if (size) out = out.split(size + 'م').join(' ').split(size).join(' ');
  out = out.replace(/\s*[|\u00b7]\s*/g, ' ').replace(/\s*[\u2013\u2014]\s*/g, ' \u2013 ');
  out = out.replace(/\s+/g, ' ').trim();
  return out.replace(/^[\s\u2013\u2014|\u00b7:,]+/, '').replace(/[\s\u2013\u2014|\u00b7:,]+$/, '');
}

function buildSeoTitle(prop) {
  const brand = ' | ' + SITE_NAME;
  const head = buildSeoHead(prop);
  const raw = String(prop.title || '').trim();
  const size = sizeOf(prop);
  const hasSale = /للبيع|للإيجار|للتمليك/.test(raw);
  const hasArea = raw.includes(areaLabel(prop));
  const budget = 70 - brand.length;
  if (hasSale && hasArea) {
    const base = trimToBudget(raw, budget);
    return (base || head) + brand;
  }
  const tail = cleanTail(stripLeading(raw, [prop.category, size ? size + 'م' : '', size]), size);
  const sep = ' — ';
  const room = budget - head.length - sep.length;
  if (tail && room >= 10) {
    const cut = trimToBudget(tail, room);
    if (cut.length >= 8) return head + sep + cut + brand;
  }
  return head + brand;
}

function buildDescription(prop) {
  const bits = [buildSeoHead(prop)];
  const price = formatPrice(prop);
  if (price) bits.push(price);
  if (prop.finishing) bits.push('تشطيب ' + String(prop.finishing).replace(/^تشطيب\s*/, ''));
  const rooms = roomsOf(prop);
  if (rooms) bits.push(rooms + ' غرف');
  const extra = prop.bullets.find((b) => !/^المساحة/.test(b) && !/\d{1,2}\s*(?:غرفة|غرف)/.test(b));
  if (extra) bits.push(extra);
  bits.push('كود الوحدة ' + prop.id);
  let text = bits.join(' · ');
  if (text.length > 158) text = text.slice(0, 155).trimEnd() + '\u2026';
  return text;
}

function waLink(prop) {
  const price = formatPrice(prop);
  const msg = `مرحبًا كابيتال هوم، عايز أستفسر عن الوحدة كود ${prop.id}: ${prop.title}${price ? ' - ' + price : ''}`;
  return 'https://wa.me/' + PHONE.replace('+', '') + '?text=' + encodeURIComponent(msg);
}

// نفس حالات الموقع: متاحة / تحت التفاوض / محجوزة / مباعة
function statusInfo(prop) {
  const key = normalizeStatus(prop.status || (prop.sold ? 'sold' : prop.negotiating ? 'negotiating' : ''));
  if (key === 'sold') return { key, label: 'تم البيع', cls: 'badge-sold' };
  if (key === 'reserved') return { key, label: 'محجوزة', cls: 'badge-reserved' };
  if (key === 'negotiating') return { key, label: 'تحت التفاوض', cls: 'badge-negotiating' };
  return { key, label: 'متاحة', cls: 'badge-available' };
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
.grid{display:grid;grid-template-columns:1fr;gap:22px;align-items:start;padding:10px 0 8px}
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
.badge-reserved{background:rgba(234,179,8,.16);color:#facc15;border:1px solid rgba(234,179,8,.35)}
.badge-sold{background:rgba(239,68,68,.16);color:#f87171;border:1px solid rgba(239,68,68,.35)}
.cta{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;font-weight:800;font-size:15px;padding:15px 18px;border-radius:14px;border:1px solid transparent;text-align:center}
.btn-wa{background:var(--wa);color:#04210f}
.btn-call{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.12);color:#fff;font-size:14px;padding:12px 18px}
.btn-gold{background:linear-gradient(90deg,var(--gold),#b8952b);color:#0c0c0e}
.section{margin-top:18px}
.section h2{font-size:15px;margin:0 0 10px;font-weight:800;color:#fff}
.plan{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
@media(max-width:520px){.plan{grid-template-columns:1fr}}
.plan div{background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:10px 12px;font-size:13px}
.plan b{display:block;color:var(--gold);font-size:12px;margin-bottom:2px;font-weight:700}
ul.bullets{margin:0;padding:0 18px 0 0;list-style:none}
ul.bullets li{position:relative;padding-right:16px;margin-bottom:8px;font-size:14px;color:#e4e4e7}
ul.bullets li::before{content:'';position:absolute;right:0;top:10px;width:6px;height:6px;border-radius:50%;background:var(--gold)}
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
<script src="/analytics.config.js"></script>
<script src="/ch-analytics.js" defer></script>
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

function renderPropertyPage(origin, prop, photos) {
  const canonical = BASE_URL + '/property/' + encodeURIComponent(prop.id);
  const title = buildSeoTitle(prop);
  const description = buildDescription(prop);
  const price = formatPrice(prop);
  const st = statusInfo(prop);
  const mainImage = photos[0] || '';
  const wa = waLink(prop);
  const updated = prop.priceUpdated ? formatDate(prop.priceUpdated) : '';

  const thumbs = photos.slice(1, 5).map((src, i) =>
    `<img src="${esc(src)}" alt="${esc(prop.title)} - صورة ${i + 2}" loading="lazy" width="200" height="150" onerror="this.remove()">`
  ).join('');

  const galleryHTML = mainImage
    ? `<div class="gallery"><img class="gallery-main" src="${esc(mainImage)}" alt="${esc(prop.title)}" loading="eager" fetchpriority="high" width="800" height="600" onerror="this.style.visibility='hidden'">${thumbs ? `<div class="thumbs">${thumbs}</div>` : ''}</div>`
    : `<div class="no-photo">صور الوحدة تتوفر عند الطلب على واتساب<small>كود الوحدة: ${esc(prop.id)}</small></div>`;

  const chips = [];
  if (prop.category) chips.push('🏠 ' + prop.category);
  prop.meta.forEach((m) => chips.push(m));
  if (prop.finishing) chips.push('🧱 ' + prop.finishing);
  if (prop.locationCategory) chips.push('📍 ' + prop.locationCategory);

  const planRows = [
    ['الأوفر', prop.offer],
    ['المدفوع', prop.paid],
    ['المتبقي', prop.remaining],
    ['قيمة القسط', prop.installment]
  ].filter(([, v]) => v);
  const planHTML = planRows.length
    ? `<div class="section"><h2>خطة السداد</h2><div class="plan">${planRows.map(([k, v]) => `<div><b>${esc(k)}</b>${esc(v)}</div>`).join('')}</div></div>`
    : '';

  const bulletsHTML = prop.bullets.length
    ? `<div class="section"><h2>التفاصيل الكاملة</h2><ul class="bullets">${prop.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>`
    : '';

  const ctaHTML = prop.sold
    ? `<div class="cta">
    <a class="btn btn-gold" href="/">شوف وحدات متاحة تانية</a>
    <a class="btn btn-call" href="tel:${PHONE}">📞 اسأل عن وحدة مشابهة</a>
  </div>`
    : (prop.reserved
      ? `<div class="cta">
    <a class="btn btn-wa" href="${esc(wa)}" rel="noopener">💬 الوحدة محجوزة — اسأل عن وحدة مشابهة</a>
    <a class="btn btn-call" href="tel:${PHONE}">📞 اتصال مباشر بالمكتب</a>
  </div>`
      : `<div class="cta">
    <a class="btn btn-wa" href="${esc(wa)}" rel="noopener">💬 اسأل عن الوحدة على واتساب</a>
    <a class="btn btn-call" href="tel:${PHONE}">📞 اتصال مباشر بالمكتب</a>
  </div>`);

  const body = `${headerHTML()}
<div class="crumbs"><a href="/">الرئيسية</a> › <a href="/area/${prop.area === 'المنيا الجديدة' ? 'new-minya' : 'minya'}">عقارات ${esc(prop.area || 'المنيا')}</a> › <span>${esc(prop.title)}</span></div>
<div class="grid">
  <div>
    <div class="card">
      ${galleryHTML}
      <div class="body">
        <div class="badges"><span class="badge ${st.cls}">${st.label}</span></div>
        <h1>${esc(prop.title)}</h1>
        <div class="price">${esc(price)}${updated ? `<small>آخر تحديث للسعر: ${esc(updated)}</small>` : ''}</div>
        <div class="badges">${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>
        ${ctaHTML}
        <div class="note">كود الوحدة: ${esc(prop.id)} — التفاصيل والسعر بيتأكدوا معاك قبل أي معاينة.</div>
        ${planHTML}
        ${bulletsHTML}
      </div>
    </div>
  </div>
</div>
${footerHTML()}`;

  const images = photos.slice(0, 6);
  const propSize = sizeOf(prop);
  const propRooms = roomsOf(prop);
  const additionalProperty = [];
  if (propSize) additionalProperty.push({ '@type': 'PropertyValue', name: 'المساحة', value: propSize, unitCode: 'MTK', unitText: 'متر مربع' });
  if (propRooms) additionalProperty.push({ '@type': 'PropertyValue', name: 'عدد الغرف', value: propRooms });
  if (prop.finishing) additionalProperty.push({ '@type': 'PropertyValue', name: 'التشطيب', value: prop.finishing });
  if (prop.area) additionalProperty.push({ '@type': 'PropertyValue', name: 'المنطقة', value: prop.area });
  const productJsonLd = {
    '@type': 'Product',
    name: prop.title,
    description,
    sku: prop.id,
    category: prop.category,
    url: canonical,
    ...(images.length ? { image: images } : {}),
    brand: { '@type': 'Brand', name: SITE_NAME },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'EGP',
      price: prop.price || 0,
      availability: schemaAvailability(prop.status || (prop.sold ? 'sold' : prop.reserved ? 'reserved' : '')),
      url: canonical,
      seller: { '@type': 'RealEstateAgent', name: SITE_NAME, telephone: PHONE }
    },
    ...(prop.locationCategory ? {
      address: {
        '@type': 'PostalAddress',
        addressLocality: prop.locationCategory,
        addressRegion: 'محافظة المنيا',
        addressCountry: 'EG'
      }
    } : {}),
    ...(additionalProperty.length ? { additionalProperty } : {})
  };
  const breadcrumbJsonLd = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: BASE_URL + '/' },
      { '@type': 'ListItem', position: 2, name: 'عقارات ' + areaLabel(prop), item: BASE_URL + '/area/' + areaPath(prop) },
      { '@type': 'ListItem', position: 3, name: prop.title, item: canonical }
    ]
  };
  const jsonLd = { '@context': 'https://schema.org', '@graph': [productJsonLd, breadcrumbJsonLd] };

  return pageShell({
    title,
    description,
    canonical,
    image: mainImage,
    robots: prop.sold ? 'noindex, follow' : 'index, follow, max-image-preview:large',
    jsonLd,
    body,
    origin
  });
}

function render404(origin) {
  const body = `${headerHTML()}
<div class="msg">
  <div class="icon">🔍</div>
  <h1>الوحدة دي مش متاحة</h1>
  <p>الكود مش موجود عندنا أو الوحدة اتشالت من القائمة. شوف الوحدات المتاحة دلوقتي على الصفحة الرئيسية.</p>
  <a class="btn btn-gold" href="/">شوف كل الوحدات المتاحة</a>
</div>
${footerHTML()}`;
  return pageShell({
    title: 'الوحدة مش متاحة | ' + SITE_NAME,
    description: 'الوحدة المطلوبة مش موجودة على كابيتال هوم. تصفح الوحدات المتاحة للبيع في المنيا والمنيا الجديدة.',
    canonical: BASE_URL + '/',
    image: '',
    robots: 'noindex, follow',
    jsonLd: null,
    body,
    origin
  });
}

function renderUnavailable(origin) {
  const body = `${headerHTML()}
<div class="msg">
  <div class="icon">⏳</div>
  <h1>الصفحة مش متاحة دلوقتي</h1>
  <p>حصلت مشكلة مؤقتة في تحميل بيانات الوحدة. جرّب تحديث الصفحة بعد شوية.</p>
  <a class="btn btn-gold" href="/">رجوع للصفحة الرئيسية</a>
</div>
${footerHTML()}`;
  return pageShell({
    title: 'الصفحة مش متاحة دلوقتي | ' + SITE_NAME,
    description: 'مشكلة مؤقتة في تحميل بيانات الوحدة على كابيتال هوم.',
    canonical: BASE_URL + '/',
    image: '',
    robots: 'noindex, follow',
    jsonLd: null,
    body,
    origin
  });
}

function pickOrigin(req) {
  const host = String((req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '').split(',')[0].trim();
  if (host === 'capitalhome-eg.com') return 'https://www.capitalhome-eg.com';
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$/i.test(host) ? 'https://' + host : BASE_URL;
}

function send(res, status, html, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(html);
}

const CACHE_OK = 'public, s-maxage=600, stale-while-revalidate=3600';
const CACHE_404 = 'public, s-maxage=300, stale-while-revalidate=3600';

module.exports = async (req, res) => {
  const origin = pickOrigin(req);
  let id = '';
  try {
    const q = new URL(req.url, 'http://local').searchParams.get('id') || '';
    id = decodeURIComponent(q).trim();
  } catch (e) { id = ''; }

  if (!ID_RE.test(id)) return send(res, 404, render404(origin), CACHE_404);

  let loaded;
  let sheetSource = '';
  try {
    // بنقرا الشيت من كاش السيرفر: لو الشيت اتقفل أو اتأخر بنعرض آخر نسخة سليمة.
    const sheet = await getMainSheetText(origin);
    sheetSource = sheet.source;
    if (!sheet.text) throw new Error('sheet_unavailable');
    loaded = await loadProperty(id, sheet.text);
  } catch (e) {
    console.error('property-page: sheet lookup failed:', e && e.message);
    res.setHeader('Retry-After', '60');
    return send(res, 503, renderUnavailable(origin), 'no-store');
  }

  // لو بنعرض من النسخة المحفوظة والوحدة مش موجودة فيها، فده مش دليل إنها
  // اتشالت من الشيت — بنقول "مش متاحة دلوقتي" بدل 404.
  if (!loaded.prop && sheetSource === 'snapshot') {
    res.setHeader('Retry-After', '60');
    return send(res, 503, renderUnavailable(origin), 'no-store');
  }

  if (!loaded.prop) return send(res, 404, render404(origin), CACHE_404);

  const photos = await loadPhotos(origin, loaded.prop);
  return send(res, 200, renderPropertyPage(origin, loaded.prop, photos), CACHE_OK);
};

// للاختبار فقط
module.exports._internals = { rowToProperty, buildDescription, buildSeoTitle, buildSeoHead, sizeOf, roomsOf, renderPropertyPage, render404, formatPrice, waLink, loadPhotos, urlExists };
