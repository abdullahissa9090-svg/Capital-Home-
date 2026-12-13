// /api/project-page.js
// صفحات المشاريع: /compound/:id للكمباوندات و /mall/:id للمولات.
//
// قبل كده الكمباوندات والمولات كانت بتتعرض جوه الصفحة الرئيسية بالجافاسكريبت بس،
// فمكانش ليها لينك ولا عنوان ولا وصف خاص بيها، وجوجل مش شايفها كصفحات.
//
// الدالة دي بترجّع صفحة مستقلة لكل مشروع: عنوان ووصف وكانونيكال وOG خاصين بيه،
// H1 باسم المشروع، الموقع والمطور والحالة، سعر المتر، الوصف، الخدمات، أنواع
// الوحدات، المساحات، أنظمة السداد، وحدات المشروع المتاحة، وزرار واتساب برسالة
// جاهزة فيها اسم المشروع وكوده. أي كود مش موجود في الشيت بيرجّع 404 حقيقي.

const {
  SITE_NAME,
  PHONE,
  PHONE_DISPLAY,
  esc,
  jsonForScript,
  pageShell,
  headerHTML,
  footerHTML
} = require('./_lib/page');

const BASE_URL = 'https://www.capitalhome-eg.com';
const ID_RE = /^[\w\-.]{1,60}$/;

const KINDS = {
  compound: {
    kind: 'compound',
    sheetId: '1C_hv-dtuI4hBhfP9n0K4C3cATAFACdHcYrKNJfud3BM',
    listTab: 'Compounds',
    unitsTab: 'CompoundUnits',
    label: 'كمباوند',
    plural: 'الكمباوندات',
    schemaType: 'ApartmentComplex'
  },
  mall: {
    kind: 'mall',
    sheetId: '1XrIuB5KGnmM8e-q5FkrsSUhpq75soZpu6Qq_p9uRvk8',
    listTab: 'Malls',
    unitsTab: 'MallUnits',
    label: 'مول',
    plural: 'المولات',
    schemaType: 'ShoppingCenter'
  }
};

const PAYMENT_PLAN_KEYWORDS = [
  ['offer', 'الأوفر'],
  ['paid', 'المدفوع'],
  ['remaining', 'المتبقي'],
  ['value', 'قيمة القسط']
];

function resolveColumnKey(label) {
  const raw = String(label || '').trim();
  if (!raw) return null;
  const parenMatch = raw.match(/\(([a-zA-Z]+)\)/);
  if (parenMatch) return parenMatch[1].toLowerCase();
  // عمود بعنوان إنجليزي بسيط من غير قوس، زي "gallery" (كان بيتجاهل قبل كده)
  if (/^[a-zA-Z][a-zA-Z0-9]*$/.test(raw)) return raw.toLowerCase();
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

// رقم صافي من خلية الشيت ("2,805,000" → 2805000) لحاسبة التقسيط
function toAmount(raw) {
  const text = String(raw == null ? '' : raw).replace(/[٬,]/g, '').trim();
  return /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : 0;
}

// نفس تشفير حاسبة التقسيط في index.html: base64 عشان أي علامة تنصيص
// في اسم الوحدة متكسرش الـHTML attribute.
function instPayload(unit) {
  const data = {
    total: unit.total,
    down: unit.downPayment,
    percent: unit.downPaymentPercent,
    years: unit.installmentPeriod,
    frequency: unit.paymentSystem,
    title: unit.title,
    code: unit.id
  };
  return Buffer.from(JSON.stringify(data), 'utf8').toString('base64');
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

function buildGvizUrl(sheetId, sheetName) {
  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheetName)}&headers=1`;
}

function columnMap(cols) {
  const map = {};
  (cols || []).forEach((c, i) => {
    const k = resolveColumnKey(c && c.label);
    if (k && !(k in map)) map[k] = i;
  });
  return map;
}

function splitList(raw) {
  return String(raw || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

// "يبدأ من 22,000 جنيه/م²" كان بيتكتب جنبه "يبدأ سعر المتر من" فيطلع النص مكرر.
// بنشيل البادئة من القيمة نفسها وبنسيب اللابل مرة واحدة.
function priceFromLabel(raw) {
  let text = String(raw || '').trim();
  if (!text) return '';
  text = text.replace(/^يبدأ\s+سعر\s+المتر\s+من\s*/, '');
  text = text.replace(/^يبدأ\s+من\s*/, '');
  return 'يبدأ سعر المتر من ' + text;
}

function assetUrl(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) return raw;
  return '/images/' + raw;
}

function imgSrc(name) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) return raw;
  return '/' + raw;
}

function cleanName(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

async function loadProject(kind, id) {
  const cfg = KINDS[kind];
  const text = await fetchText(buildGvizUrl(cfg.sheetId, cfg.listTab), 7000);
  const data = parseGviz(text);
  const cols = (data && data.table && data.table.cols) || [];
  const rows = (data && data.table && data.table.rows) || [];
  const map = columnMap(cols);
  if (map.id === undefined) throw new Error('no id column in ' + cfg.listTab);
  const get = (r, k) => (map[k] === undefined ? '' : cellText(r && r.c && r.c[map[k]]));

  const all = [];
  for (const r of rows) {
    const rowId = get(r, 'id');
    const name = cleanName(get(r, 'name'));
    if (!rowId || !name) continue;
    all.push({
      id: rowId,
      name,
      developer: get(r, 'developer'),
      location: get(r, 'location'),
      image: get(r, 'image'),
      gallery: splitList(get(r, 'gallery')),
      description: get(r, 'description'),
      services: splitList(get(r, 'services')),
      unitTypes: splitList(get(r, 'unittypes')),
      spaces: splitList(get(r, 'spaces')),
      priceFromText: priceFromLabel(get(r, 'pricefromtext')),
      paymentSystems: get(r, 'paymentsystems'),
      mapUrl: get(r, 'mapurl'),
      status: get(r, 'status')
    });
  }

  const wanted = String(id || '').trim().toLowerCase();
  const project = all.find((p) => p.id.toLowerCase() === wanted) || null;
  return { cfg, project, all };
}

async function loadUnits(kind, id) {
  const cfg = KINDS[kind];
  try {
    const text = await fetchText(buildGvizUrl(cfg.sheetId, cfg.unitsTab), 7000);
    const data = parseGviz(text);
    const cols = (data && data.table && data.table.cols) || [];
    const rows = (data && data.table && data.table.rows) || [];
    const map = columnMap(cols);
    // عمود ربط الوحدة بالمشروع اسمه compoundId في CompoundUnits وmallId في
    // MallUnits. قبل كده كان بيتأكد من compoundid بس، فصفحة المول كانت
    // بترجع من غير وحدات خالص.
    const ownerKey = map.compoundid !== undefined ? 'compoundid' : (map.mallid !== undefined ? 'mallid' : null);
    if (!ownerKey) return [];
    const get = (r, k) => (map[k] === undefined ? '' : cellText(r && r.c && r.c[map[k]]));
    const wanted = String(id || '').trim().toLowerCase();
    const out = [];
    for (const r of rows) {
      if (String(get(r, ownerKey)).trim().toLowerCase() !== wanted) continue;
      const title = cleanName(get(r, 'title'));
      if (!title) continue;
      const status = get(r, 'status');
      out.push({
        id: get(r, 'id'),
        title,
        unitType: get(r, 'unittype'),
        space: get(r, 'space'),
        price: get(r, 'totalprice'),
        total: toAmount(get(r, 'totalprice')),
        pricePerMeter: get(r, 'pricepermeter'),
        downPayment: get(r, 'downpayment'),
        downPaymentPercent: get(r, 'downpaymentpercent'),
        installmentPeriod: get(r, 'installmentperiod'),
        paymentSystem: get(r, 'paymentsystem'),
        deliveryDate: get(r, 'deliverydate'),
        status,
        sold: status.includes('مباع')
      });
    }
    return out;
  } catch (e) {
    console.error('project-page: units lookup failed:', e && e.message);
    return [];
  }
}

// مسارات الصور اللي لوحة الإدارة بتكتبها: /property-photos/<id>/<token>-<index>.webp
const PHOTO_URL_RE = /^\/property-photos\/[A-Za-z0-9~_\-]+\/[A-Za-z0-9_\-]+\.(?:webp|jpg)$/;

// صور اترفعت من لوحة الإدارة. photo-gallery.json شكله:
// {version, updatedAt, galleries: {"<id>": ["/property-photos/..."]}}
// (كان بيقرا all[id] على طول فمكانش بيلاقي حاجة، فالغلاف كان بيرجع لصورة الشيت).
async function loadGalleries(origin) {
  try {
    const text = await fetchText(origin + '/photo-gallery.json', 5000);
    const all = JSON.parse(text);
    const g = all && all.galleries;
    if (g && typeof g === 'object') return g;
  } catch (e) {
    /* مفيش صور مرفوعة من لوحة الإدارة: بنكمل بصور الشيت */
  }
  return {};
}

function galleryPhotos(galleries, id) {
  const list = galleries && galleries[id];
  if (!Array.isArray(list)) return [];
  return list
    .filter((u) => typeof u === 'string' && PHOTO_URL_RE.test(u))
    .slice(0, 8);
}

function buildTitle(cfg, project) {
  const place = project.location ? ' — ' + project.location.split('(')[0].trim() : '';
  return `${cfg.label} ${project.name}${place} | كابيتال هوم`;
}

function buildDescription(cfg, project) {
  const bits = [];
  bits.push(`${cfg.label} ${project.name}`);
  if (project.developer) bits.push(project.developer);
  if (project.location) bits.push(project.location.split('(')[0].trim());
  let text = bits.join(' · ');
  const extra = project.description ? ' — ' + project.description : '';
  text += extra;
  if (text.length > 190) text = text.slice(0, 187).trimEnd() + '...';
  return text;
}

function waLink(project, cfg) {
  const lines = [`مرحبا كابيتال هوم، مهتم بـ ${cfg.label} ${project.name} (كود ${project.id})`];
  if (project.priceFromText) lines.push(project.priceFromText);
  return 'https://wa.me/' + PHONE.replace('+', '') + '?text=' + encodeURIComponent(lines.join('\n'));
}

function chipsHtml(title, items) {
  if (!items.length) return '';
  return `<div class="section"><h2>${esc(title)}</h2><div class="badges">${items
    .map((s) => `<span class="chip">${esc(s)}</span>`)
    .join('')}</div></div>`;
}

function unitCard(unit, project, cfg, photo) {
  const waText = encodeURIComponent(
    `مرحبا كابيتال هوم، مهتم بوحدة ${unit.title} في ${cfg.label} ${project.name}` + (unit.id ? ` (كود ${unit.id})` : '')
  );
  const rows = [
    unit.unitType ? ['النوع', unit.unitType] : null,
    unit.space ? ['المساحة', unit.space] : null,
    unit.price ? ['السعر', unit.price] : null,
    unit.downPayment ? ['المقدم', unit.downPayment] : null,
    unit.installmentPeriod ? ['التقسيط', unit.installmentPeriod] : null,
    unit.deliveryDate ? ['التسليم', unit.deliveryDate] : null
  ].filter(Boolean);

  // زرار الحاسبة بيظهر على وحدات الكمبوندات والمولات اللي لها سعر إجمالي
  const canCalculate = !unit.sold && unit.total > 0;
  const calcHtml = canCalculate
    ? `<button type="button" class="ch-inst-open" data-ch-inst="${esc(instPayload(unit))}">🧮 احسب القسط</button>`
    : '';

  return `<article class="unit-card">
    ${photo ? `<img class="unit-photo" src="${esc(photo)}" alt="${esc(unit.title)}" loading="lazy">` : ''}
    <h3>${esc(unit.title)}${unit.sold ? ' <span class="badge-sold">تم البيع</span>' : ''}</h3>
    <div class="unit-rows">${rows
      .map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`)
      .join('')}</div>
    ${calcHtml}
    <a class="btn-wa" href="https://wa.me/${PHONE.replace('+', '')}?text=${waText}" rel="noopener">💬 اسأل عن الوحدة على واتساب</a>
  </article>`;
}

const EXTRA_CSS = `<style>
.cover{margin:14px 0 0;border-radius:20px;overflow:hidden;border:1px solid var(--line);background:#0a0a0b}
.cover img{width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;display:block}
.status-line{display:inline-block;font-size:12px;font-weight:800;padding:6px 12px;border-radius:10px;background:rgba(245,158,11,.16);color:#fbbf24;border:1px solid rgba(245,158,11,.3);margin:0 0 10px}
.units{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
@media(max-width:760px){.units{grid-template-columns:1fr}}
.unit-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px}
.unit-card h3{font-size:14px;margin:0 0 10px;font-weight:800;line-height:1.5}
.unit-rows{display:grid;grid-template-columns:repeat(2,1fr);gap:6px 10px;margin-bottom:12px}
.unit-rows div{font-size:12px;color:#e4e4e7;display:flex;justify-content:space-between;gap:8px;border-bottom:1px dashed rgba(255,255,255,.06);padding-bottom:4px}
.unit-rows span{color:var(--muted)}
.mini-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
@media(max-width:760px){.mini-grid{grid-template-columns:1fr}}
.mini-grid .mini{display:block;padding:10px;background:var(--card);border:1px solid var(--line);border-radius:14px}
.mini-grid .mini img{width:100%;height:96px;object-fit:cover;border-radius:10px;margin-bottom:8px}
.mini-grid .mini .ph{width:100%;height:96px;border-radius:10px;margin-bottom:8px;background:#1b1b1f;display:flex;align-items:center;justify-content:center;color:var(--gold);font-size:12px;font-weight:700}
.unit-photo{width:100%;height:140px;object-fit:cover;border-radius:12px;margin-bottom:10px;display:block}
.btn-map{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:700;padding:11px 16px;border-radius:12px;border:1px solid rgba(212,175,55,.4);color:var(--gold)}
.btn-wa.big{display:flex;margin:14px 0 10px}
</style>`;


// صور الشيت أحياناً بتشاور على ملفات مش مرفوعة، فبنتأكد من الصورة قبل ما نحطها
// بدل ما الزائر يشوف مربع أسود فاضي.
async function existingImages(origin, urls) {
  const out = [];
  const tried = new Set();
  const check = async (path) => {
    try {
      const r = await fetch(origin + path, { method: 'HEAD' });
      return r.ok ? path : '';
    } catch (e) {
      return '';
    }
  };
  for (const raw of urls.slice(0, 8)) {
    const u = String(raw || '').trim();
    if (!u || tried.has(u)) continue;
    tried.add(u);
    if (/^https?:\/\//i.test(u)) { out.push(u); continue; }
    const candidates = u.startsWith('/') ? [u] : ['/' + u, '/images/' + u];
    for (const c of candidates) {
      const ok = await check(c);
      if (ok) { out.push(ok); break; }
    }
    if (out.length >= 6) break;
  }
  return out;
}

function renderProjectPage(origin, cfg, project, units, siblings, photos, unitPhotos) {
  const url = origin + '/' + cfg.kind + '/' + encodeURIComponent(project.id);
  const canonical = BASE_URL + '/' + cfg.kind + '/' + encodeURIComponent(project.id);
  const title = buildTitle(cfg, project);
  const description = buildDescription(cfg, project);

  const gallery = photos || [];
  const cover = gallery[0] || '';

  const meta = [
    project.developer ? ['المطور', project.developer] : null,
    project.location ? ['الموقع', project.location] : null,
    project.status ? ['الحالة', project.status] : null
  ].filter(Boolean);

  const unitsAvailable = units.filter((u) => !u.sold);
  const unitsHtml = units.length
    ? `<div class="section"><h2>وحدات ${esc(project.name)} (${unitsAvailable.length} متاحة)</h2>
        <div class="units">${units.map((u) => unitCard(u, project, cfg, (unitPhotos || {})[u.id])).join('')}</div></div>`
    : '';

  const siblingsHtml = siblings.length
    ? `<div class="section"><h2>مشاريع تانية</h2><div class="mini-grid">${siblings
        .slice(0, 6)
        .map(
          (s) =>
            `<a class="mini" href="/${cfg.kind}/${encodeURIComponent(s.id)}">${
              s.image
                ? `<img src="${esc(imgSrc(s.image))}" alt="${esc(s.name)}" loading="lazy" onerror="this.onerror=null;var d=document.createElement('div');d.className='ph';d.textContent='صور';this.replaceWith(d)">`
                : '<div class="ph">صور</div>'
            }<h3>${esc(s.name)}</h3>${s.location ? `<div class="l">${esc(s.location.split('(')[0].trim())}</div>` : ''}</a>`
        )
        .join('')}</div></div>`
    : '';

  const body = `${EXTRA_CSS}<link rel="stylesheet" href="/installment-calculator.css">${headerHTML()}
<nav class="crumbs"><a href="/">الرئيسية</a> · <a href="/#${cfg.kind === 'mall' ? 'malls' : 'compounds'}">${esc(cfg.plural)}</a> · ${esc(project.name)}</nav>
<h1>${esc(cfg.label + ' ' + project.name)}</h1>
${project.status ? `<div class="status-line">${esc(project.status)}</div>` : ''}
${cover ? `<div class="cover"><img src="${esc(cover)}" alt="${esc(project.name)}" loading="eager"></div>` : `<div class="cover no-photo">${esc(project.name)}<small>صور المشروع قريباً</small></div>`}
${
  gallery.length > 1
    ? `<div class="thumbs">${gallery
        .slice(0, 6)
        .map((g) => `<img src="${esc(g)}" alt="${esc(project.name)} - صورة" loading="lazy">`)
        .join('')}</div>`
    : ''
}
${project.priceFromText ? `<div class="price">${esc(project.priceFromText)}</div>` : ''}
${meta.length ? `<div class="badges">${meta.map(([k, v]) => `<span class="chip">${esc(k)}: ${esc(v)}</span>`).join('')}</div>` : ''}
<a class="btn-wa big" href="${esc(waLink(project, cfg))}" rel="noopener">💬 اسأل عن ${esc(cfg.label)} ${esc(project.name)} على واتساب</a>
<a class="btn-call" href="tel:${PHONE}">📞 اتصل مباشر بالمكتب <span dir="ltr">${esc(PHONE_DISPLAY)}</span></a>
${project.description ? `<div class="section"><h2>عن المشروع</h2><p>${esc(project.description)}</p></div>` : ''}
${chipsHtml('الخدمات والمميزات', project.services)}
${chipsHtml('أنواع الوحدات', project.unitTypes)}
${chipsHtml('المساحات المتاحة', project.spaces)}
${project.paymentSystems ? `<div class="section"><h2>أنظمة السداد</h2><p>${esc(project.paymentSystems)}</p></div>` : ''}
${project.mapUrl ? `<div class="section"><a class="btn-map" href="${esc(project.mapUrl)}" target="_blank" rel="noopener">📍 اعرف الموقع على الخريطة</a></div>` : ''}
${unitsHtml}
${siblingsHtml}
${footerHTML()}
<script type="module" src="/installment-calculator.mjs"></script>`;

  const projectJsonLd = {
    '@type': cfg.schemaType,
    name: project.name,
    description: description,
    url: canonical,
    ...(cover ? { image: cover.startsWith('http') ? cover : BASE_URL + cover } : {}),
    ...(project.location
      ? { address: { '@type': 'PostalAddress', addressLocality: project.location, addressCountry: 'EG' } }
      : {})
  };
  const breadcrumbJsonLd = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: BASE_URL + '/' },
      { '@type': 'ListItem', position: 2, name: cfg.plural, item: BASE_URL + '/#' + (cfg.kind === 'mall' ? 'malls' : 'compounds') },
      { '@type': 'ListItem', position: 3, name: project.name, item: canonical }
    ]
  };
  const jsonLd = { '@context': 'https://schema.org', '@graph': [projectJsonLd, breadcrumbJsonLd] };

  return pageShell({
    title,
    description,
    canonical,
    image: cover ? (cover.startsWith('http') ? cover : BASE_URL + cover) : '',
    robots: 'index,follow',
    jsonLd,
    body,
    origin
  });
}

function renderNotFound(origin, cfg) {
  const body = `${headerHTML()}
<div class="msg">
  <div class="icon">🏗️</div>
  <h1>${esc(cfg.label)} غير موجود</h1>
  <p>الكود اللي بتدور عليه مش موجود عندنا. شوف باقي ${esc(cfg.plural)} على الصفحة الرئيسية.</p>
  <a class="btn-wa" href="/">كل ${esc(cfg.plural)}</a>
</div>
${footerHTML()}`;
  return pageShell({
    title: 'الصفحة غير موجودة | ' + SITE_NAME,
    description: 'الصفحة اللي بتدور عليها غير موجودة.',
    canonical: BASE_URL + '/',
    image: '',
    robots: 'noindex,follow',
    jsonLd: null,
    body,
    origin
  });
}

function pickOrigin(req) {
  const host = String((req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '')
    .split(',')[0]
    .trim();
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
const CACHE_FAIL = 'public, s-maxage=60, stale-while-revalidate=300';

module.exports = async (req, res) => {
  let kind = '';
  let id = '';
  try {
    const q = new URL(req.url, 'http://local').searchParams;
    kind = String(q.get('type') || '').trim().toLowerCase();
    id = decodeURIComponent(String(q.get('id') || '')).trim();
  } catch (e) {
    kind = '';
    id = '';
  }

  const cfg = KINDS[kind];
  const origin = pickOrigin(req);

  if (!cfg || !ID_RE.test(id)) {
    return send(res, 404, renderNotFound(origin, cfg || KINDS.compound), CACHE_404);
  }

  let data;
  try {
    data = await loadProject(kind, id);
  } catch (e) {
    console.error('project-page: sheet lookup failed:', e && e.message);
    return send(res, 503, renderNotFound(origin, cfg), CACHE_FAIL);
  }

  if (!data.project) {
    return send(res, 404, renderNotFound(origin, cfg), CACHE_404);
  }

  const [units, galleries] = await Promise.all([loadUnits(kind, data.project.id), loadGalleries(origin)]);
  // الأولوية: صور لوحة الإدارة، وبعدها عمود gallery في الشيت، وبعدها عمود image القديم.
  const images = await existingImages(origin, [
    ...galleryPhotos(galleries, data.project.id),
    ...data.project.gallery,
    data.project.image
  ]);
  const unitPhotos = {};
  for (const u of units) {
    const list = galleryPhotos(galleries, u.id);
    if (list.length) unitPhotos[u.id] = list[0];
  }
  const siblings = data.all.filter((p) => p.id !== data.project.id);

  const html = renderProjectPage(origin, cfg, data.project, units, siblings, images, unitPhotos);
  return send(res, 200, html, CACHE_OK);
};

// للاختبار فقط
module.exports._internals = { priceFromLabel, loadProject, renderProjectPage, KINDS, buildTitle };
