'use strict';
// api/_lib/cards.js
// بيحوّل نص استجابة Google Sheets (gviz) لقايمة عقارات، وبيبني كارت العقار
// بنفس الـ HTML اللي الصفحة الرئيسية بترسمه بالجافاسكريبت.
//
// ليه الكود مكرر؟ عشان السيرفر مبيشغّلش جافاسكريبت المتصفح. القواعد هنا
// منقولة حرفياً من index.html (rowToProperty + renderProperties)، ومفيش أي
// تغيير في منطق الموقع نفسه. لو اتغيّر شكل الكارت في index.html لازم يتغيّر
// هنا كمان — وفي tools/tests/home-cards.test.mjs اختبار بيحرس الشكل ده.

const AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

const PAYMENT_PLAN_KEYWORDS = [
  ['offer', 'الأوفر'],
  ['paid', 'المدفوع'],
  ['remaining', 'المتبقي'],
  ['value', 'قيمة القسط']
];

const REQUIRED_KEYS = ['id', 'category', 'title'];

const HTML_ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const HTML_UNESCAPE_MAP = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

function sanitizeSheetText(v) {
  return String(v).replace(/[&<>"']/g, (c) => HTML_ESCAPE_MAP[c]);
}

function decodeEntities(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&(amp|lt|gt|quot|#39);/g, (m, t) => HTML_UNESCAPE_MAP[t]);
}

function sanitizeUrl(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  const probe = s.replace(/[\u0000-\u001F\u007F-\u009F\s]/g, '');
  if (/^[a-z][a-z0-9+.\-]*:/i.test(probe) && !/^https?:/i.test(probe)) return '';
  return s;
}

function sanitizeId(v) {
  return String(v).replace(/[^\w\-. \u0600-\u06FF]/g, '');
}

const SHEET_URL_KEYS = new Set(['image', 'mapurl']);
const SHEET_ID_KEYS = new Set(['id', 'compoundid', 'mallid']);

function resolveColumnKey(label) {
  const raw = String(label || '').trim();
  if (!raw) return null;
  const parenMatch = raw.match(/\(([a-zA-Z]+)\)/);
  if (parenMatch) return parenMatch[1].toLowerCase();
  if (/^[a-zA-Z][a-zA-Z0-9]*$/.test(raw)) return raw.toLowerCase();
  for (const [key, keyword] of PAYMENT_PLAN_KEYWORDS) {
    if (raw.includes(keyword)) return key;
  }
  if (raw.includes('تحديث')) return 'priceupdated';
  return null;
}

function buildColumnIndexMap(cols) {
  const map = {};
  (cols || []).forEach((col, index) => {
    const key = resolveColumnKey(col && col.label);
    if (key && !(key in map)) map[key] = index;
  });
  return map;
}

function getCell(cells, colIndexMap, key) {
  const idx = colIndexMap[key];
  if (idx === undefined || !cells || !cells[idx]) return '';
  const cell = cells[idx];
  let v = cell.v;
  if (v === null || v === undefined) v = (cell.f !== null && cell.f !== undefined) ? cell.f : '';
  if (typeof v !== 'string') return v;
  if (SHEET_ID_KEYS.has(key)) return sanitizeId(v);
  if (SHEET_URL_KEYS.has(key)) return sanitizeSheetText(sanitizeUrl(v));
  if (key === 'gallery') {
    return v.split('|').map((x) => sanitizeUrl(x)).filter(Boolean).map(sanitizeSheetText).join('|');
  }
  return sanitizeSheetText(v);
}

function parsePrice(raw) {
  if (raw === undefined || raw === null || raw === '') return 0;
  const ascii = String(raw)
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/\u066B/g, '.')
    .replace(/[\u066C,\s]/g, '');
  const cleaned = ascii.replace(/[^\d.]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

function parseSheetDate(raw) {
  const s = String(raw === undefined || raw === null ? '' : raw).trim();
  if (!s) return null;
  const gviz = s.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})\)$/);
  if (gviz) return new Date(Number(gviz[1]), Number(gviz[2]), Number(gviz[3]));
  const ascii = s
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  let m = ascii.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = ascii.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    return new Date(year, Number(m[2]) - 1, Number(m[1]));
  }
  const normMonth = (t) => String(t).replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0629/g, '\u0647').replace(/\s+/g, '');
  const arMatch = ascii.match(/^(?:(\d{1,2})\s+)?([\u0600-\u06FF]+)\s+(\d{2,4})$/);
  if (arMatch) {
    const monthIndex = AR_MONTHS.findIndex((name) => normMonth(name) === normMonth(arMatch[2]));
    if (monthIndex >= 0) {
      let year = Number(arMatch[3]);
      if (year < 100) year += 2000;
      return new Date(year, monthIndex, arMatch[1] ? Number(arMatch[1]) : 1);
    }
  }
  const parsed = Date.parse(ascii);
  return isNaN(parsed) ? null : new Date(parsed);
}

function formatSheetDateAr(date, now) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return '';
  const today = now || new Date();
  const parts = [date.getDate(), AR_MONTHS[date.getMonth()]];
  if (date.getFullYear() !== today.getFullYear()) parts.push(date.getFullYear());
  return parts.join(' ');
}

function parseMetaList(raw) {
  if (!raw) return [];
  const text = String(raw).trim();
  if (text.startsWith('[') && text.endsWith(']')) {
    const quoted = [...text.matchAll(/&quot;(.*?)&quot;/g)].map((m) => m[1].trim()).filter(Boolean);
    if (quoted.length) return quoted;
  }
  return text.split('|').map((x) => x.trim()).filter(Boolean);
}

function parseBulletList(raw) {
  if (!raw) return [];
  let text = String(raw).replace(/\\n/g, '\n').replace(/\\(?=\S)/g, '\n');
  if (!text.includes('\n') && (text.match(/\|/g) || []).length >= 2) text = text.replace(/\|/g, '\n');
  return text.split('\n').map((x) => x.trim()).filter(Boolean);
}

const FINISHING_TEXT_FIXES = { 'علطوب': 'على الطوب', 'علي الطوب': 'على الطوب' };
function fixFinishingText(v) {
  const t = String(v || '').trim();
  return FINISHING_TEXT_FIXES[t] || t;
}

function rowToProperty(cells, colIndexMap, now) {
  const id = getCell(cells, colIndexMap, 'id');
  const category = getCell(cells, colIndexMap, 'category');
  const title = getCell(cells, colIndexMap, 'title');
  if (!String(id).trim() || !String(category).trim() || !String(title).trim()) return null;

  const metaRaw = getCell(cells, colIndexMap, 'meta');
  const bulletsRaw = getCell(cells, colIndexMap, 'bullets');
  const status = getCell(cells, colIndexMap, 'status');
  const offer = getCell(cells, colIndexMap, 'offer');
  const paid = getCell(cells, colIndexMap, 'paid');
  const remaining = getCell(cells, colIndexMap, 'remaining');
  const value = getCell(cells, colIndexMap, 'value');
  const specialOfferRaw = String(getCell(cells, colIndexMap, 'specialoffer') || '').trim().toLowerCase();

  const prop = {
    id: String(id).trim(),
    category: String(category).trim(),
    title: String(title).trim(),
    price: parsePrice(getCell(cells, colIndexMap, 'price')),
    priceText: String(getCell(cells, colIndexMap, 'pricetext') || '').trim(),
    // أعمدة اختيارية: لو موجودة في الشيت بتلغي الحساب التلقائي للسعر
    totalPrice: parsePrice(getCell(cells, colIndexMap, 'total')),
    entryPrice: parsePrice(getCell(cells, colIndexMap, 'entry')),
    priceUpdatedAt: parseSheetDate(getCell(cells, colIndexMap, 'priceupdated')),
    locationCategory: String(getCell(cells, colIndexMap, 'locationcategory') || '').trim(),
    finishing: fixFinishingText(String(getCell(cells, colIndexMap, 'finishing') || '').trim()),
    image: String(getCell(cells, colIndexMap, 'image') || '').trim(),
    meta: parseMetaList(metaRaw),
    bullets: parseBulletList(bulletsRaw),
    customContactText: String(getCell(cells, colIndexMap, 'customcontacttext') || '').trim(),
    isSpecialOffer: ['نعم', 'yes', 'true', '1'].includes(specialOfferRaw)
  };

  const statusNorm = String(status || '').trim().toLowerCase();
  prop.isReserved = /reserved|محجوز/.test(statusNorm);
  if (statusNorm === 'sold' || statusNorm.includes('مباع') || statusNorm.includes('تم البيع')) {
    prop.status = 'sold';
  } else if (statusNorm === 'negotiating' || statusNorm === 'negotiation' || statusNorm.includes('التفاوض')) {
    prop.status = 'negotiating';
  }

  const hasPaymentPlan = [offer, paid, remaining, value].some((v) => String(v).trim());
  if (hasPaymentPlan) {
    prop.paymentPlan = {
      offer: String(offer || '').trim(),
      paid: String(paid || '').trim(),
      remaining: String(remaining || '').trim(),
      value: String(value || '').trim()
    };
  }

  if (prop.priceUpdatedAt) {
    prop.priceUpdatedText = formatSheetDateAr(prop.priceUpdatedAt, now);
    prop.priceUpdatedLabel = prop.paymentPlan ? 'آخر تحديث للسعر والأقساط' : 'آخر تحديث للسعر';
  }

  return prop;
}

// نص استجابة gviz -> قايمة عقارات (بنفس ترتيب صفوف الشيت).
function parseProperties(text, now) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) throw new Error('bad gviz response');
  const data = JSON.parse(text.substring(start, end + 1));
  const cols = (data && data.table && data.table.cols) || [];
  const rows = (data && data.table && data.table.rows) || [];
  const colIndexMap = buildColumnIndexMap(cols);
  if (!REQUIRED_KEYS.every((key) => key in colIndexMap)) {
    throw new Error('missing required columns (id / category / title)');
  }
  return rows
    .map((r, i) => {
      const prop = rowToProperty(r && r.c, colIndexMap, now);
      if (prop) prop.order = i;
      return prop;
    })
    .filter(Boolean);
}

// ===== نفس دوال العرض اللي في index.html =====

function normalizeLocationCategory(loc) {
  const clean = String(loc || '').trim();
  if (!clean) return '';
  if (clean.includes('المنيا')) return clean.includes('الجديدة') ? 'المنيا الجديدة' : 'المنيا';
  return clean;
}

function getAvailability(prop) {
  if (prop && prop.status === 'sold') return 'sold';
  if (prop && prop.status === 'negotiating') return 'negotiating';
  return 'available';
}

const AVAILABILITY_LABELS = { available: 'متاحة', negotiating: 'تحت التفاوض', sold: 'مباعة' };
const AVAILABILITY_ICONS = { available: '🟢', negotiating: '🟠', sold: '🔴' };
const AVAILABILITY_TEXT_CLASS = { available: 'text-green-400', negotiating: 'text-amber-400', sold: 'text-red-400' };

const CMP_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
function cleanMetaText(s) {
  return String(s || '').replace(CMP_EMOJI_RE, '').replace(/\s+/g, ' ').trim();
}
const CMP_AREA_RE = /(\d+(?:[.,]\d+)?)\s*(?:م²|م2|متر|م)(?![\u0600-\u06FF])/;
function extractArea(prop) {
  const sources = [...(prop.meta || []), prop.title || ''];
  for (const s of sources) {
    const m = cleanMetaText(s).match(CMP_AREA_RE);
    if (m) {
      const n = parseFloat(m[1].replace(',', '.'));
      if (n >= 15 && n <= 20000) return { value: n, sourceItem: s };
    }
  }
  return null;
}
function extractFloor(prop) {
  const item = (prop.meta || []).find((s) => /الدور|أرضي|ارضي|بدروم|روف/.test(s));
  return item ? { text: cleanMetaText(item), sourceItem: item } : null;
}
function getAreaValue(prop) {
  const a = extractArea(prop);
  return a ? a.value : null;
}
function formatAreaNumber(n) { return String(Math.round(n * 10) / 10); }

// ===== السعر: المطلوب للدخول مقابل الإجمالي =====
// عمود "السعر رقم" في الشيت مش دايماً إجمالي سعر الوحدة: في وحدات الريسيل
// والتنازل الرقم اللي فيه هو المدفوع أو المطلوب للدخول، والمتبقي في عمود
// "المتبقي". عشان كده بنحسب الرقمين بقاعدة واحدة في كل الموقع:
//   المطلوب للدخول = المدفوع + الأوفر
//   الإجمالي       = المطلوب للدخول + المتبقي
// ولو الأرقام دي مش موجودة في الشيت، مش بنخترع إجمالي: بنعرض نص السعر اللي
// كتبه صاحب المكتب ونقول إن الإجمالي في التفاصيل. ولو اتضاف عمود
// "الإجمالي (total)" أو "المطلوب للدخول (entry)" في الشيت، الكود بيستخدمه
// على طول ويلغي الحساب.
const PRICE_NEAR_RATIO = 0.01;
function near(a, b) { return b > 0 && Math.abs(a - b) <= b * PRICE_NEAR_RATIO; }
const PLAN_HINT_RE = /مدفوع|المطلوب للدخول|مقدم|أوفر|اوفر|تقسيط|أقساط|اقساط|متبقي|متبقى|شامل|استكمال/;

function formatEgp(n) {
    return Number(n).toLocaleString('en-US') + ' جنيه';
}

// هل الشيت بيقول إن الرقم ده مش إجمالي؟ (خطة سداد، أو كلام عن المدفوع/الأوفر)
function hasPlanHint(prop) {
    if (prop && prop.paymentPlan) return true;
    // بنبص على سطر السعر والعنوان بس: التفاصيل الكاملة بتحكي عن خطط سداد
    // لوحدات سعرها إجمالي، فمينفعش نستدل بيها على إن الرقم مش إجمالي.
    const texts = [prop && prop.priceText, prop && prop.title, ...((prop && prop.meta) || [])];
    return texts.some(t => PLAN_HINT_RE.test(String(t || '')));
}

function priceBreakdown(prop) {
    const plan = (prop && prop.paymentPlan) || {};
    const price = parsePrice(prop && prop.price);
    const paid = parsePrice(plan.paid);
    const remaining = parsePrice(plan.remaining);
    const offer = parsePrice(plan.offer);
    const explicitTotal = parsePrice(prop && prop.totalPrice);
    const explicitEntry = parsePrice(prop && prop.entryPrice);

    // المطلوب للدخول: اللي بيتدفع للمالك دلوقتي. لو رقم الشيت = المدفوع بالظبط،
    // يبقى الأوفر لسه بره الرقم؛ ولو الرقم = المدفوع + الأوفر، يبقى هو نفسه.
    let entry = 0;
    if (explicitEntry > 0) entry = explicitEntry;
    else if (paid > 0 && price > 0 && near(price, paid)) entry = paid + offer;
    else if (paid > 0 && price > 0 && offer > 0 && near(price, paid + offer)) entry = price;
    else if (paid > 0) entry = paid + offer;

    // الإجمالي = المدفوع + المتبقي (سعر الوحدة بدون الأوفر). ولو رقم الشيت
    // أصلاً أكبر من أو يساوي المجموع ده، يبقى هو الإجمالي زي ما هو.
    const paidPlusRemaining = (paid > 0 && remaining > 0) ? paid + remaining : 0;
    let total = 0;
    if (explicitTotal > 0) total = explicitTotal;
    else if (paidPlusRemaining > 0 && price > 0 && price >= paidPlusRemaining * (1 - PRICE_NEAR_RATIO)) total = price;
    else if (paidPlusRemaining > 0) total = paidPlusRemaining;
    else if (price > 0 && !hasPlanHint(prop)) total = price;

    // فروق التقريب في الشيت (زي ألف جنيه في ٣ مليون) مش سبب نغيّر رقم صاحب المكتب
    if (total > 0 && price > 0 && Math.abs(price - total) <= total * PRICE_NEAR_RATIO) total = price;

    return {
        price, paid, remaining, offer, entry, total,
        totalKnown: total > 0,
        entryKnown: entry > 0 && (!total || entry < total)
    };
}

// اللي بيتعرض على الكارت: الرقم الكبير + سطر صغير تحته بيقول هو إيه.
function priceDisplay(prop) {
    const b = priceBreakdown(prop);
    if (b.totalKnown) {
        // سطر "المطلوب للدخول" بيظهر بس في الوحدات اللي رقم الشيت فيها كان
        // المطلوب للدخول (يعني اتغيّر الرقم الكبير). الوحدة اللي رقمها إجمالي
        // أصلاً (زي A60) بتفضل معروضة زي ما هي من غير أي سطر زيادة.
        const wasEntry = b.price > 0 && b.price < b.total;
        return {
            main: formatEgp(b.total),
            sub: (b.entryKnown && wasEntry) ? 'المطلوب للدخول: ' + formatEgp(b.entry) : '',
            big: true, total: b.total, entry: b.entry, known: true
        };
    }
    return {
        main: 'الإجمالي في التفاصيل',
        sub: String((prop && prop.priceText) || '').trim() || 'تواصل لمعرفة السعر',
        big: false, total: 0, entry: 0, known: false
    };
}

// رقم الترتيب والفلترة: الإجمالي لو معروف، وإلا مايتقارنش (آخر القايمة)
function sortableTotal(prop) {
    const b = priceBreakdown(prop);
    return b.totalKnown ? b.total : Infinity;
}

function cardPriceLabel(prop) {
    return priceDisplay(prop).main;
}

function buildPropertyPath(id) {
  return '/property/' + encodeURIComponent(id);
}

function resolveAssetPath(p) {
  const clean = String(p || '').trim();
  if (!clean) return '';
  if (/^(https?:)?\/\//i.test(clean) || clean.startsWith('/')) return clean;
  return '/' + clean;
}

function buildPhotoGalleryHTML(urls, altText, eagerFirst) {
  const n = urls.length;
  const slides = urls.map((u, i) =>
    `<div class="ch-slide"><img class="ch-slide-bg" src="${u}" alt="" aria-hidden="true" loading="lazy" decoding="async"><img class="ch-photo" src="${u}" alt="${altText}${n > 1 ? ' - صورة ' + (i + 1) : ''}" ${eagerFirst && i === 0 ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"'} decoding="async" width="400" height="300"></div>`
  ).join('');
  const nav = n > 1
    ? `<button type="button" class="ch-gallery-nav ch-gallery-prev" data-dir="-1" aria-label="الصورة السابقة">›</button><button type="button" class="ch-gallery-nav ch-gallery-next" data-dir="1" aria-label="الصورة التالية">‹</button>`
    : '';
  const counter = n > 1
    ? `<div class="ch-gallery-count" aria-hidden="true"><span class="ch-gallery-idx">1</span>/<span class="ch-gallery-total">${n}</span></div>`
    : '';
  return `<div class="ch-gallery relative mb-4 rounded-2xl overflow-hidden bg-zinc-800"><div class="ch-gallery-track" tabindex="0" role="group" aria-label="صور ${altText}">${slides}</div>${nav}${counter}</div>`;
}

// بيرجّع { className, style, attrs, innerHTML } لكارت واحد — نفس اللي
// renderProperties في index.html بيبنيه بالظبط.
function buildCardParts(prop, options) {
  const opts = options || {};
  const index = opts.index || 0;
  const photoGallery = opts.photoGallery || {};

  const isSold = prop.status === 'sold';
  const cardOpacityClass = isSold ? 'opacity-85 grayscale-[20%]' : '';
  const className = `card animate-enter relative bg-bgCard/75 backdrop-blur-md rounded-3xl border ${isSold ? 'border-red-900/50' : 'border-goldCustom/10'} overflow-hidden transition-all duration-300 hover:-translate-y-2 hover:border-goldCustom/30 hover:shadow-[0_15px_40px_rgba(212,175,55,0.1)] flex flex-col h-full focus:outline-none focus:border-goldCustom ${cardOpacityClass}`;
  const style = `animation-delay: ${index * 50}ms;`;

  const hiddenSEOUrl = `<a itemprop="url" href="${buildPropertyPath(prop.id)}" class="hidden">رابط الوحدة</a>`;
  const seoCategory = `<meta itemprop="category" content="${prop.category}" />`;
  const itemDescription = prop.description
    ? prop.description
    : `${prop.title} - ${prop.priceText} - ${prop.locationCategory}${prop.finishing ? ' - تشطيب ' + prop.finishing : ''}`;
  const seoDescription = `<meta itemprop="description" content="${itemDescription.replace(/"/g, '&quot;')}" />`;
  const bgDecorative = `<div class="absolute -top-12 -right-12 w-40 h-40 bg-gradient-to-br from-goldCustom/10 to-transparent rounded-full blur-3xl pointer-events-none transition-all duration-500 group-hover:from-goldCustom/20"></div>`;

  const metaBadges = prop.meta ? prop.meta.map((m) => {
    const isInstallment = m.includes('تقسيط');
    const styleClasses = isInstallment
      ? 'bg-goldCustom text-bgMain shadow-[0_0_10px_rgba(212,175,55,0.4)]'
      : 'bg-white/5 text-zinc-300 border border-white/5';
    return `<span class="${styleClasses} py-1.5 px-3.5 rounded-xl text-xs font-bold flex items-center justify-center">${m}</span>`;
  }).join('') : '';

  const badgeHTML = isSold
    ? `<div class="absolute top-4 right-4 bg-[#e74c3c] text-white px-3 py-1.5 rounded-lg text-sm font-extrabold z-20 shadow-lg border border-[#c0392b] tracking-wider">تم البيع</div>`
    : (getAvailability(prop) === 'negotiating'
      ? `<div class="absolute top-4 right-4 bg-amber-500 text-black px-3 py-1.5 rounded-lg text-sm font-extrabold z-20 shadow-lg">تحت التفاوض</div>`
      : '');

  const favBtnHTML = `
                    <button type="button"
                        class="fav-btn absolute top-4 left-4 z-20 w-11 h-11 rounded-full flex items-center justify-center text-lg transition-all duration-300 shadow-lg bg-black/50 text-white/70 hover:text-favRed"
                        data-id="${prop.id}"
                        aria-pressed="false"
                        aria-label="إضافة إلى المفضلة">
                        🤍
                    </button>`;

  const fallbackImage = '/images/placeholder.webp';
  const currentImage = prop.image ? resolveAssetPath(prop.image) : fallbackImage;
  const galleryUrls = photoGallery[prop.id] || [];
  const legacyImageHTML = `<img src="${currentImage}" onerror="if(this.dataset.fb){this.remove()}else{this.dataset.fb='1';this.src='${fallbackImage}'}" loading="lazy" decoding="async" alt="${prop.title}" width="400" height="300" class="w-full aspect-[4/3] object-cover rounded-2xl mb-4 bg-zinc-800" />`;
  const imageHTML = galleryUrls.length ? buildPhotoGalleryHTML(galleryUrls, prop.title, index === 0) : legacyImageHTML;

  const price = priceDisplay(prop);
  const priceSubLine = price.sub
    ? `<div class="mt-1 text-xs font-semibold ${price.known ? 'text-zinc-300' : 'text-zinc-400'}">${price.sub}</div>`
    : '';

  const priceUpdatedLine = (!isSold && prop.priceUpdatedText)
    ? `<div class="flex items-center gap-1 mt-1.5 text-xs font-semibold text-zinc-400"><span aria-hidden="true">🕒</span><span>${prop.priceUpdatedLabel}: ${prop.priceUpdatedText}</span></div>`
    : '';

  const summaryHTML = `
                    <div class="p-6 pb-5 cursor-pointer card-summary flex flex-col h-full z-10 relative group">
                        ${badgeHTML}
                        ${favBtnHTML}
                        ${imageHTML}
                        <div class="flex justify-between items-start mb-3 pl-12">
                            <h3 itemprop="name" class="text-xl font-bold text-white leading-tight group-hover:text-goldCustom transition-colors">${prop.title}</h3>
                        </div>
                        
                        <div itemprop="offers" itemscope itemtype="https://schema.org/Offer">
                            <meta itemprop="priceCurrency" content="EGP" />
                            <meta itemprop="price" content="${price.total || prop.price || 0}" />
                            <meta itemprop="availability" content="${isSold ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock'}" />
                            <div class="mb-4">
                                <div class="flex items-center gap-2">
                                    <div class="${price.big ? 'text-2xl' : 'text-base'} font-extrabold text-priceBlue tracking-tight">${price.main}</div>
                                    ${prop.isSpecialOffer ? '<span class="bg-red-500/15 text-red-400 border border-red-500/30 text-[11px] font-bold px-2 py-1 rounded-lg">🔥 عرض خاص</span>' : ''}
                                </div>
                                ${priceSubLine}
                                ${priceUpdatedLine}
                            </div>
                        </div>

                        <div class="flex flex-wrap gap-2 mt-auto pt-2">${metaBadges}</div>
                        ${isSold ? '' : // المسافة الأخيرة في الكلاس مقصودة: index.html بيسيب مكان كلاس is-active فاضي
`<div><button type="button" class="btn-cmp " data-id="${prop.id}" aria-pressed="false">⚖️ قارن</button></div>`}
                        
                        <div class="w-full flex items-center justify-center gap-2 mt-6 pt-4 border-t border-white/5 text-xs text-zinc-500 font-bold uppercase tracking-wider group-hover:text-goldCustom transition-colors">
                            اضغط لرؤية التفاصيل الكاملة
                            <svg class="w-4 h-4 transform group-hover:translate-y-1 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                        </div>
                    </div>
                `;

  const bulletItems = prop.bullets ? prop.bullets.map((b) => `<div class="text-sm text-zinc-300 font-medium flex items-start gap-2 before:content-['✓'] before:text-goldCustom before:text-base before:font-bold before:mt-[-2px]">${b}</div>`).join('') : '';
  const galleryHTML = `<div class="bg-goldCustom/5 border border-dashed border-goldCustom/30 p-4 rounded-xl text-center text-goldCustom text-xs font-semibold mb-6 flex items-center justify-center gap-2">🛡️ المعاينة الميدانية تتم بالتنسيق المسبق مع المالك عبر المكتب</div>`;

  const areaInfo = getAreaValue(prop);
  const floorInfo = extractFloor(prop);
  const locName = normalizeLocationCategory(prop.locationCategory);
  const availKey = getAvailability(prop);
  const specItems = [
    ['🏷️', 'النوع', prop.category, ''],
    [AVAILABILITY_ICONS[availKey], 'الحالة', AVAILABILITY_LABELS[availKey], AVAILABILITY_TEXT_CLASS[availKey]],
    areaInfo !== null ? ['📐', 'المساحة', formatAreaNumber(areaInfo) + ' م²', ''] : null,
    floorInfo ? ['🏢', 'الدور', floorInfo.text, ''] : null,
    prop.finishing ? ['🎨', 'التشطيب', prop.finishing, ''] : null,
    locName ? ['📍', 'المنطقة', locName, ''] : null
  ].filter((it) => it && it[2]);
  const specsHTML = `<div class="grid grid-cols-2 gap-2 mb-6">${specItems.map((it) => `<div class="bg-white/[0.03] border border-white/5 rounded-xl px-3 py-2.5"><span class="text-[11px] text-zinc-500 block mb-0.5">${it[0]} ${it[1]}</span><strong class="text-sm font-bold ${it[3] || 'text-white'}">${it[2]}</strong></div>`).join('')}</div>`;

  const planTiles = prop.paymentPlan ? [
    ['💰 الأوفر المطلوب:', prop.paymentPlan.offer, 'text-white'],
    ['💳 إجمالي المدفوع:', prop.paymentPlan.paid, 'text-white'],
    ['📅 الأقساط المتبقية:', prop.paymentPlan.remaining, 'text-white'],
    ['💵 قيمة القسط:', prop.paymentPlan.value, 'text-priceBlue']
  ].filter((t) => t[1]) : [];
  const paymentPlanHTML = planTiles.length ? `
                    <div class="mb-6 bg-gradient-to-l from-goldCustom/10 to-transparent border border-goldCustom/20 p-5 rounded-xl">
                        <h4 class="text-sm font-bold text-goldCustom mb-3 flex items-center gap-1.5">💳 خطة السداد المالية</h4>
                        <div class="grid grid-cols-2 gap-3 text-xs">
                            ${planTiles.map((t) => `<div class="bg-black/50 p-3 rounded-lg border border-white/5"><span class="text-zinc-400 block mb-1">${t[0]}</span><strong class="${t[2]} text-sm block">${t[1]}</strong></div>`).join('')}
                        </div>
                    </div>` : '';
  const bulletsBoxHTML = (prop.bullets && prop.bullets.length)
    ? `<div class="flex flex-col gap-3 bg-white/[0.02] p-5 rounded-xl border border-white/5 mb-6">${bulletItems}</div>` : '';

  const contactBtnText = isSold ? 'العقار مُباع' : (prop.customContactText ? prop.customContactText : 'احجز معاينة مجانية');
  const waMessageInfo = encodeURIComponent('مرحباً كابيتال هوم، أريد الاستفسار بخصوص: ' + decodeEntities(prop.title));
  const waMessageVideo = encodeURIComponent('مرحباً كابيتال هوم، أريد الحصول على فيديو المعاينة الواقعية لـ: ' + decodeEntities(prop.title));

  const waLink = isSold ? 'javascript:void(0);' : `https://wa.me/201555086599?text=${waMessageInfo}`;
  const waTarget = isSold ? '' : `target="_blank" rel="noopener noreferrer"`;

  const btnPrimaryClass = isSold
    ? 'w-full py-3.5 px-4 bg-red-900/40 text-white/50 cursor-not-allowed rounded-xl font-bold text-sm flex items-center justify-center gap-2'
    : 'w-full py-3.5 px-4 bg-whatsappGreen text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all hover:-translate-y-0.5 shadow-lg';

  const detailHTML = `
                    <div class="details-box px-6 bg-black/20 border-t border-white/5">
                        <div class="details-inner pb-6 pt-2">
                        ${specsHTML}${paymentPlanHTML}${bulletsBoxHTML}${galleryHTML}
                        <div class="grid grid-cols-1 gap-2">
                            <a class="${btnPrimaryClass}" href="${waLink}" ${waTarget}>💬 ${contactBtnText}</a>
                            <div class="flex gap-2">
                                <a class="flex-1 py-3 px-2 bg-goldCustom text-bgMain rounded-xl font-bold text-sm flex items-center justify-center gap-1 transition-all hover:brightness-110" href="https://wa.me/201555086599?text=${waMessageVideo}" target="_blank" rel="noopener noreferrer">🎬 طلب فيديو</a>
                                <a class="flex-1 py-3 px-2 bg-phoneBlue text-white rounded-xl font-bold text-sm flex items-center justify-center gap-1 transition-all hover:brightness-110" href="tel:+201555086599">📞 اتصال</a>
                                <button type="button" aria-label="مشاركة تفاصيل العقار" class="w-14 py-3 bg-white/5 border border-white/10 text-white rounded-xl font-bold text-lg flex items-center justify-center transition-all hover:bg-white/10 btn-sh" data-title="${prop.title}" data-id="${prop.id}">🔗</button>
                            </div>
                        </div>
                        </div>
                    </div>
                `;

  const innerHTML = hiddenSEOUrl + seoCategory + seoDescription + bgDecorative + summaryHTML + '<template class="ch-deferred-detail">' + detailHTML + '</template>';
  return { className, style, innerHTML, isSold, title: decodeEntities(prop.title), id: prop.id };
}

// كارت كامل كـ HTML جاهز للصق في الصفحة.
function buildCardHTML(prop, options) {
  const parts = buildCardParts(prop, options);
  const ariaLabel = `عرض تفاصيل ${parts.title}`;
  // نفس ترتيب الخصائص اللي المتصفح بيطلعه في index.html بالظبط
  return `<article itemscope="" itemtype="https://schema.org/Product" tabindex="0" role="button" aria-expanded="false" aria-label="${ariaLabel.replace(/"/g, '&quot;')}" class="${parts.className}" data-id="${parts.id}" style="${parts.style}">${parts.innerHTML}</article>`;
}

// نفس ترتيب الصفحة الافتراضي: المباع آخر القايمة، وبعده الأرخص أولاً.
// (الصفحة بتفتح على قسم "شقة" بدون أي فلتر.)
function defaultHomeSelection(props, limit) {
  const max = limit || 12;
  const items = props.filter((p) => p.category === 'شقة');
  items.sort((a, b) => {
    const aSold = a.status === 'sold';
    const bSold = b.status === 'sold';
    if (aSold && !bSold) return 1;
    if (!aSold && bSold) return -1;
    const ta = sortableTotal(a);
    const tb = sortableTotal(b);
    if (ta === tb) return 0;
    return ta - tb;
  });
  return items.slice(0, max);
}

// علامات بتحدد مكان الكروت جوه index.html، عشان أدوات البناء تعرف
// تمسح القديم وتحط الجديد من غير ما تلمس أي حاجة تانية في الصفحة.
const SSR_START = '<!-- ssr-cards:start -->';
const SSR_END = '<!-- ssr-cards:end -->';
const WRAPPER_OPEN_RE = /<div id="propertiesWrapper"([^>]*)>/;
const SSR_BLOCK_RE = /<!-- ssr-cards:start -->[\s\S]*?<!-- ssr-cards:end -->/;

// بيحط الكروت جوه شبكة العقارات في الصفحة، وبيسجّل عددها في data-ssr-cards
// عشان الجافاسكريبت يعرف إن فيه كروت جاهزة ميمسحهاش وهي بتستنى بيانات الشيت.
// الدالة آمنة لو اتشغلت أكتر من مرة: بتشيل البلوك القديم قبل ما تحط الجديد.
function injectCardsIntoHtml(html, cards) {
  if (!html || !WRAPPER_OPEN_RE.test(html)) return html;
  const count = (String(cards || '').match(/<article /g) || []).length;
  let out = html.replace(SSR_BLOCK_RE, '');
  out = out.replace(WRAPPER_OPEN_RE, (m, attrs) => {
    const cleanAttrs = attrs.replace(/\s*data-ssr-cards="[^"]*"/, '');
    return `<div id="propertiesWrapper"${cleanAttrs} data-ssr-cards="${count}">${SSR_START}${cards || ''}${SSR_END}`;
  });
  return out;
}

function renderHomeCardsHTML(props, options) {
  const opts = options || {};
  const list = defaultHomeSelection(props, opts.limit || 12);
  return list.map((prop, index) => buildCardHTML(prop, {
    index,
    photoGallery: opts.photoGallery || {}
  })).join('');
}

module.exports = {
  parseProperties,
  rowToProperty,
  resolveColumnKey,
  buildColumnIndexMap,
  getCell,
  buildCardParts,
  buildCardHTML,
  defaultHomeSelection,
  renderHomeCardsHTML,
  injectCardsIntoHtml,
  SSR_START,
  SSR_END,
  cardPriceLabel,
  priceDisplay,
  priceBreakdown,
  sortableTotal,
  formatEgp,
  extractArea,
  extractFloor,
  formatSheetDateAr,
  parseSheetDate,
  decodeEntities
};
