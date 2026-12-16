import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cards = require('../../api/_lib/cards.js');
const sheetsource = require('../../api/_lib/sheetsource.js');
const properties = require('../../api/properties.js');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const INDEX_HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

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

// ===== السعر: المطلوب للدخول مقابل الإجمالي =====
// الشيت بيكتب في عمود السعر أحيانًا المدفوع/المطلوب للدخول مش الإجمالي.
// القاعدة: المطلوب للدخول = المدفوع + الأوفر، والإجمالي = المطلوب للدخول + المتبقي.
const PRICE_FIXTURE = gviz([
  ['P1', 'شقة', 'شقة ريسيل 148م', 438300, '438,300 جنيه', 'المنيا', '', '', '148م', 'سعر الشقة في العقد: 1,406,000 جنيه', '', '', 120000, 438300, 967700, '69,150', '', ''],
  ['P2', 'شقة', 'شقة كاش', 2000000, '2,000,000 جنيه', 'المنيا', '', '', '120م', '', '', '', '', '', '', '', '', ''],
  ['P3', 'شقة', 'وحدة مدفوع بس', 956163, 'مدفوع 956,163 جنيه + مطلوب أوفر 200,000 جنيه', 'المنيا', '', '', '159م', '', '', '', '', '', '', '', '', ''],
  ['P4', 'شقة', 'شقة بأوفر وسعر إجمالي', 3045000, '3,045,000 جنيه – أوفر 550,000 جنيه', 'المنيا', '', '', '145م', '', '', '', 550000, 1002000, 2042000, '', '', '']
]);

test('الإجمالي والمطلوب للدخول بيتحسبوا من خطة السداد مش من رقم الشيت الخام', () => {
  const byId = Object.fromEntries(cards.parseProperties(PRICE_FIXTURE).map((p) => [p.id, p]));
  const p1 = cards.priceBreakdown(byId.P1);
  assert.equal(p1.entry, 558300);   // 438,300 مدفوع + 120,000 أوفر
  assert.equal(p1.total, 1406000);  // 438,300 + 967,700 (سعر التعاقد بدون أوفر)
  assert.equal(p1.totalKnown, true);

  const p2 = cards.priceBreakdown(byId.P2);
  assert.equal(p2.total, 2000000);  // سعر عادي من غير خطة سداد
  assert.equal(p2.entry, 0);

  // الشيت بيقول 3,045,000 سعر التعاقد، فده الإجمالي زي ما هو (من غير الأوفر)
  const p4 = cards.priceBreakdown(byId.P4);
  assert.equal(p4.entry, 1552000);  // 1,002,000 + 550,000
  assert.equal(p4.total, 3045000);

  // وحدة رقمها في الشيت = المدفوع + الأوفر (مش المدفوع بس): الرقم ده هو المطلوب للدخول
  const p5 = cards.parseProperties(gviz([
    ['P5', 'شقة', 'إعادة بيع', 2901005, '2,901,005 جنيه شامل الأوفر', 'المنيا', '', '', '', '', '', '', 200000, 2701005, 5186520, '', '', '']
  ]))[0];
  const b5 = cards.priceBreakdown(p5);
  assert.equal(b5.entry, 2901005);
  assert.equal(b5.total, 7887525);  // 2,701,005 مدفوع + 5,186,520 متبقي
});

test('لو الشيت مفيهوش إجمالي، مبنخترعش رقم: بنقول الإجمالي في التفاصيل ونعرض نص السعر', () => {
  const byId = Object.fromEntries(cards.parseProperties(PRICE_FIXTURE).map((p) => [p.id, p]));
  const p3 = cards.priceBreakdown(byId.P3);
  assert.equal(p3.totalKnown, false);
  const shown = cards.priceDisplay(byId.P3);
  assert.equal(shown.main, 'الإجمالي في التفاصيل');
  assert.equal(shown.sub, 'مدفوع 956,163 جنيه + مطلوب أوفر 200,000 جنيه');
});

test('الكارت بيعرض الإجمالي كبير والمطلوب للدخول سطر صغير تحته', () => {
  const props = cards.parseProperties(PRICE_FIXTURE);
  const html = cards.renderHomeCardsHTML(props, { limit: 12 });
  assert.match(html, /text-2xl font-extrabold text-priceBlue tracking-tight">1,406,000 جنيه</);
  assert.match(html, /المطلوب للدخول: 558,300 جنيه/);
  assert.match(html, /الإجمالي في التفاصيل/);
});

test('الترتيب على الإجمالي، والوحدة اللي إجماليها مش معروف بتيجي بعدهم', () => {
  const props = cards.parseProperties(PRICE_FIXTURE);
  const picked = cards.defaultHomeSelection(props, 12).map((p) => p.id);
  // P1 إجماليه 1,406,000، P2 2,000,000، P4 3,045,000، وP3 مالوش إجمالي
  assert.deepEqual(picked, ['P1', 'P2', 'P4', 'P3']);
});

test('index.html فيه نفس قواعد السعر اللي في السيرفر', () => {
  assert.match(INDEX_HTML, /function priceBreakdown\(prop\)/);
  assert.match(INDEX_HTML, /const PRICE_NEAR_RATIO/);
  assert.match(INDEX_HTML, /المطلوب للدخول: /);
  // فلتر السعر والترتيب على الإجمالي
  assert.match(INDEX_HTML, /const total = priceBreakdown\(item\)\.total;/);
  assert.match(INDEX_HTML, /const ta = sortableTotal\(a\);/);
});

test('الكروت بتتحقن جوه شبكة العقارات ومعاها عددها في data-ssr-cards', () => {
  const html = '<div id="propertiesWrapper" class="properties-grid"></div>';
  const out = cards.injectCardsIntoHtml(html, '<article data-id="1">أ</article><article data-id="2">ب</article>');
  assert.match(out, /<div id="propertiesWrapper" class="properties-grid" data-ssr-cards="2"><!-- ssr-cards:start --><article data-id="1">أ<\/article><article data-id="2">ب<\/article><!-- ssr-cards:end --><\/div>/);
});

test('الحقن آمن لو اتشغّل أكتر من مرة: مفيش كروت مكررة ولا علامات متراكمة', () => {
  const html = '<div id="propertiesWrapper" class="properties-grid"><!-- ssr-cards:start --><!-- ssr-cards:end --></div>';
  const once = cards.injectCardsIntoHtml(html, '<article data-id="1">أ</article>');
  const twice = cards.injectCardsIntoHtml(once, '<article data-id="9">ج</article>');
  assert.equal((twice.match(/<article /g) || []).length, 1);
  assert.equal((twice.match(/ssr-cards:start/g) || []).length, 1);
  assert.match(twice, /data-ssr-cards="1"/);
  assert.match(twice, /data-id="9"/);
});

test('index.html نفسه فيه مكان للكروت وعلامة العدد', () => {
  assert.match(INDEX_HTML, /<div id="propertiesWrapper"[^>]*data-ssr-cards="\d+">\s*<!-- ssr-cards:start -->/);
});

// الحراسة الأهم: لو الشيت وقع، الجافاسكريبت ممنوع يمسح الكروت اللي جوه الصفحة
// ولا يحط رسالة خطأ فوقها. لو الحد ده اتشال من index.html الاختبار بيفشل.
test('الكروت اللي جوه الصفحة مبتتمسحش لو تحميل بيانات الشيت فشل', () => {
  const loadError = INDEX_HTML.slice(INDEX_HTML.indexOf('function renderLoadError'), INDEX_HTML.indexOf('function renderLoadError') + 500);
  assert.match(loadError, /serverCardsCount\(wrapper\) > 0/, 'renderLoadError لازم تسيب كروت الصفحة زي ما هي');
  assert.match(loadError, /bindServerCardLinks/, 'renderLoadError لازم تخلي كروت الصفحة تفتح صفحة الوحدة');

  const skeletons = INDEX_HTML.slice(INDEX_HTML.indexOf('function renderSkeletons'), INDEX_HTML.indexOf('function renderSkeletons') + 500);
  assert.match(skeletons, /serverCardsCount\(wrapper\) > 0/, 'renderSkeletons ممنوعة تمسح كروت الصفحة');
});

test('الصفحة الجاهزة فيها ١٢ كارت عقار جوه الـ HTML من غير جافاسكريبت', () => {
  const wrapperStart = INDEX_HTML.indexOf('<div id="propertiesWrapper"');
  const block = INDEX_HTML.slice(wrapperStart, INDEX_HTML.indexOf('<!-- ssr-cards:end -->', wrapperStart));
  assert.equal((block.match(/<article /g) || []).length, 12);
  assert.match(block, /itemprop="name"/);
  assert.match(block, /itemprop="price"/);
  assert.match(block, /href="\/property\//);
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

// بتنادي endpoint بنفس شكل Vercel (req/res) وبترجّع الحالة والهيدرات والرد.
function callProperties() {
  return new Promise((resolve) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader: (k, v) => { headers[k] = v; },
      end: (body) => resolve({ status: res.statusCode, headers, body: body === undefined ? '' : String(body) })
    };
    Promise.resolve(properties({ method: 'GET', headers: {}, url: '/api/properties' }, res));
  });
}
