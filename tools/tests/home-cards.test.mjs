import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cards = require('../../api/_lib/cards.js');
const sheetsource = require('../../api/_lib/sheetsource.js');
const home = require('../../api/home.js');
const properties = require('../../api/properties.js');

// ===== فيكستشر صغير بنفس شكل استجابة gviz الحقيقية =====
const COLS = [
  'كود العقار (id)',
  'القسم (category)',
  'العنوان (title)',
  'السعر رقم (price)',
  'نص السعر (priceText)',
  'المنطقة (locationCategory)',
  'التشطيب (finishing)',
  'اسم صورة (image)',
  'مميزات مختصرة (meta) - افصل بـ |',
  'التفاصيل الكاملة (bullets) - كل سطر بند جديد',
  'نص زر التواصل (customContactText)',
  'الحالة (status) - اكتب sold لو مباع',
  'خطة سداد: الأوفر',
  'خطة سداد: المدفوع',
  'خطة سداد: المتبقي',
  'خطة سداد: قيمة القسط',
  'عرض خاص (specialOffer)',
  'آخر تحديث للسعر'
];

function gviz(rows) {
  const table = {
    cols: COLS.map((label, i) => ({ id: 'ABCDEFGHIJKLMNOPQR'.split('')[i], label, type: 'string' })),
    rows: rows.map((values) => ({ c: values.map((v) => (v === null ? null : { v })) }))
  };
  return `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ version: '0.6', status: 'ok', table })});`;
}

const FIXTURE = gviz([
  // id, category, title, price, priceText, location, finishing, image, meta, bullets, contactText, status, offer, paid, remaining, value, specialOffer, priceUpdated
  ['A1', 'شقة', 'شقة 120م', 900000, '', 'المنيا', 'علطوب', 'a1.jpg', '120م | الدور الثاني', 'بند أول\nبند ثاني', '', '', '', '', '', '', '', ''],
  ['A2', 'شقة', 'شقة 100م', 700000, '', 'المنيا الجديدة', '', '', '100م', '', '', '', '500,000', '200,000', '10', '5,000', 'نعم', '2026-11-12'],
  ['A3', 'شقة', 'شقة 90م', 600000, '', 'المنيا', '', '', '', '', '', 'sold', '', '', '', '', '', ''],
  ['V1', 'فيلا', 'فيلا 300م', 5000000, '', 'المنيا', '', '', '300م', '', '', '', '', '', '', '', '', ''],
  ['', 'شقة', 'صف ناقص', 100, '', '', '', '', '', '', '', '', '', '', '', '', '', '']
]);

test('بيقرا صفوف الشيت بنفس قواعد الموقع (سعر، خطة سداد، تشطيب، حالة)', () => {
  const props = cards.parseProperties(FIXTURE);
  assert.equal(props.length, 4); // الصف الناقص (من غير كود) بيتجاهل
  const byId = Object.fromEntries(props.map((p) => [p.id, p]));
  assert.equal(byId.A1.price, 900000);
  assert.equal(byId.A1.finishing, 'على الطوب'); // تصحيح خطأ كتابة معروف
  assert.equal(byId.A1.locationCategory, 'المنيا');
  assert.deepEqual(byId.A1.meta, ['120م', 'الدور الثاني']);
  assert.deepEqual(byId.A1.bullets, ['بند أول', 'بند ثاني']);
  assert.deepEqual(byId.A2.paymentPlan, { offer: '500,000', paid: '200,000', remaining: '10', value: '5,000' });
  assert.equal(byId.A2.isSpecialOffer, true);
  assert.equal(byId.A2.priceUpdatedLabel, 'آخر تحديث للسعر والأقساط');
  assert.equal(byId.A3.status, 'sold');
});

test('بيختار أول ١٢ كارت بنفس ترتيب الصفحة: الأرخص الأول والمباع آخر القايمة', () => {
  const props = cards.parseProperties(FIXTURE);
  const picked = cards.defaultHomeSelection(props, 12).map((p) => p.id);
  assert.deepEqual(picked, ['A2', 'A1', 'A3']); // شقة بس، الأرخص أولاً، والمباع آخر واحد
});

test('الكارت فيه نفس محتوى كارت الموقع (عنوان، سعر، صورة، خطة سداد، تفاصيل)', () => {
  const props = cards.parseProperties(FIXTURE);
  const html = cards.renderHomeCardsHTML(props, { limit: 12, photoGallery: { A1: ['/property-photos/A1/x.webp'] } });
  assert.equal((html.match(/<article /g) || []).length, 3);
  assert.match(html, /class="card animate-enter relative bg-bgCard\/75/);
  assert.match(html, /<h3 itemprop="name"[^>]*>شقة 120م<\/h3>/);
  assert.match(html, /text-2xl font-extrabold text-priceBlue tracking-tight">900,000 جنيه</);
  assert.match(html, /آخر تحديث للسعر والأقساط: 12 نوفمبر/);
  assert.match(html, /class="ch-gallery relative mb-4/);
  assert.match(html, /خطة السداد المالية/);
  assert.match(html, /<template class="ch-deferred-detail">/);
  assert.match(html, /تم البيع/); // شارة الوحدة المباعة
});

test('الكروت بتتحقن جوه شبكة العقارات ومعاها علامة إنها جاهزة من السيرفر', () => {
  const html = '<div id="propertiesWrapper" class="properties-grid">' + '</div>';
  const out = home._internals.injectCards(html, '<article data-id="1">أ</article><article data-id="2">ب</article>');
  assert.match(out, /<div id="propertiesWrapper" data-ssr-cards="2" class="properties-grid"><article data-id="1">أ<\/article><article data-id="2">ب<\/article><\/div>/);
});

test('لو الشيت مش راضي يرد، بنعرض آخر نسخة محفوظة بدل ما الصفحة تفضل فاضية', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('network down'); };
  try {
    const result = await sheetsource.getMainSheetText('https://example.invalid');
    assert.equal(result.source, 'snapshot');
    assert.equal(sheetsource.isSheetText(result.text), true);
    const props = cards.parseProperties(result.text);
    assert.ok(props.length > 10);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('كاش السيرفر بيرجّع الشيت الحي مرة واحدة ويفضل يخدم من الذاكرة', async () => {
  properties._internals.reset();
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return { ok: true, text: async () => FIXTURE };
  };
  try {
    const first = await callProperties();
    const second = await callProperties();
    assert.equal(first.status, 200);
    assert.equal(first.headers['X-Sheet-Source'], 'live');
    assert.equal(second.headers['X-Sheet-Source'], 'memory');
    assert.equal(calls, 1);
    assert.equal(first.body, FIXTURE);
  } finally {
    globalThis.fetch = realFetch;
    properties._internals.reset();
  }
});

test('لو الشيت وقع والذاكرة فاضية، كاش السيرفر بيرجّع النسخة المحفوظة', async () => {
  properties._internals.reset();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('sheet closed'); };
  try {
    const res = await callProperties();
    assert.equal(res.status, 200);
    assert.equal(res.headers['X-Sheet-Source'], 'snapshot');
    assert.ok(res.body.indexOf('"table"') !== -1);
  } finally {
    globalThis.fetch = realFetch;
    properties._internals.reset();
  }
});

test('لو مفيش أي نسخة سليمة خالص، كاش السيرفر بيقول 503 مش بيانات غلط', async () => {
  properties._internals.reset();
  const realFetch = globalThis.fetch;
  const realRead = sheetsource.readSnapshot;
  globalThis.fetch = async () => { throw new Error('sheet closed'); };
  sheetsource.readSnapshot = () => '';
  try {
    const res = await callProperties();
    assert.equal(res.status, 503);
    assert.match(res.body, /sheet_unavailable/);
  } finally {
    globalThis.fetch = realFetch;
    sheetsource.readSnapshot = realRead;
    properties._internals.reset();
  }
});

test('الصفحة الرئيسية بترجّع الكروت جوه الـ HTML نفسه', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/api/properties')) return { ok: true, text: async () => FIXTURE };
    if (u.includes('photo-gallery.json')) return { ok: true, text: async () => JSON.stringify({ galleries: {} }) };
    throw new Error('unexpected fetch: ' + u);
  };
  try {
    const res = await call(home, '/');
    assert.equal(res.status, 200);
    assert.equal((res.body.match(/<article /g) || []).length, 3);
    assert.match(res.body, /data-ssr-cards="3"/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// بتنادي endpoint بنفس شكل Vercel (req/res) وبترجّع الحالة والهيدرات والرد.
function call(handler, url) {
  return new Promise((resolve) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader: (k, v) => { headers[k] = v; },
      status(code) { res.statusCode = code; return res; },
      send(body) { resolve({ status: res.statusCode, headers, body: String(body) }); return res; },
      end: (body) => resolve({ status: res.statusCode, headers, body: body === undefined ? '' : String(body) })
    };
    Promise.resolve(handler({ method: 'GET', headers: { host: 'www.capitalhome-eg.com' }, url }, res));
  });
}

function callProperties() {
  return call(properties, '/api/properties');
}
