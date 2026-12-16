import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cards = require('../../api/_lib/cards.js');
const propertyPage = require('../../api/property-page.js')._internals;
const lead = require('../../api/lead.js')._internals;
const { matchProperties } = await import('../../property-match-assistant.mjs');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// ===== ١) حالة الوحدة =====
test('بيقرا حالات الوحدة بالعربي والإنجليزي وبيرجّع ٤ حالات بس', () => {
  const cases = {
    '': 'available', 'متاح': 'available', 'متاحة': 'available', 'available': 'available',
    'sold': 'sold', 'Sold': 'sold', 'مباع': 'sold', 'مباعة': 'sold', 'تم البيع': 'sold',
    'محجوز': 'reserved', 'محجوزة': 'reserved', 'reserved': 'reserved',
    'تحت التفاوض': 'negotiating', 'negotiating': 'negotiating',
    'حاجة غريبة': 'available'
  };
  for (const [raw, expected] of Object.entries(cases)) {
    assert.equal(cards.normalizeStatus(raw), expected, `status "${raw}"`);
  }
});

test('المحجوزة بتظهر محجوزة ومش بتترشح في البوت، والمباعة SoldOut', () => {
  assert.equal(cards.getAvailability({ status: 'reserved' }), 'reserved');
  assert.equal(cards.AVAILABILITY_LABELS.reserved, 'محجوزة');
  assert.equal(cards.schemaAvailability('محجوز'), 'https://schema.org/OutOfStock');
  assert.equal(cards.schemaAvailability('sold'), 'https://schema.org/SoldOut');
  assert.equal(cards.schemaAvailability(''), 'https://schema.org/InStock');

  const unit = { id: 'R1', title: 'شقة محجوزة', category: 'شقة', price: 1000000, area: 120, location: 'المنيا', status: 'reserved' };
  assert.deepEqual(matchProperties([unit], {}), []);
  assert.deepEqual(matchProperties([{ ...unit, status: 'available' }], {}).map(u => u.id), ['R1']);
});

test('صفحة الوحدة: شارة محجوزة، OutOfStock، وزرار بيقول إنها محجوزة', () => {
  const prop = {
    id: 'R2', category: 'شقة', title: 'شقة محجوزة', price: 1000000, priceText: '',
    locationCategory: 'المنيا', area: 'المنيا', finishing: '', image: '', meta: [], bullets: [],
    contactText: '', status: 'reserved', reserved: true, sold: false, negotiating: false,
    offer: '', paid: '', remaining: '', installment: '', priceUpdated: null
  };
  const html = propertyPage.renderPropertyPage('https://example.test', prop, []);
  assert.match(html, /محجوزة/);
  assert.match(html, /OutOfStock/);
  assert.match(html, /الوحدة محجوزة/);
  assert.doesNotMatch(html, /SoldOut/);
});

test('صفحة الوحدة: صورة مش موجودة = بلوك "الصور تتوفر" مش صورة مكسورة', () => {
  const prop = {
    id: 'NOPIC', category: 'شقة', title: 'شقة من غير صورة', price: 900000, priceText: '',
    locationCategory: 'المنيا', area: 'المنيا', finishing: '', image: 'images/definitely-missing.webp',
    meta: [], bullets: [], contactText: '', status: 'available', sold: false, reserved: false,
    negotiating: false, offer: '', paid: '', remaining: '', installment: '', priceUpdated: null
  };
  const html = propertyPage.renderPropertyPage('https://example.test', prop, []);
  assert.match(html, /صور الوحدة تتوفر عند الطلب/);
  assert.doesNotMatch(html, /definitely-missing\.webp/);
});

// ===== ٣) فورم الطلب =====
test('رقم التليفون بيتحقق فعلاً (مش أي نص)', () => {
  assert.equal(lead.normalizePhone('01091590130'), '01091590130');
  assert.equal(lead.normalizePhone('0109 159 0130'), '01091590130');
  assert.equal(lead.normalizePhone('+20 109 159 0130'), '01091590130');
  assert.equal(lead.normalizePhone('٠١٠٩١٥٩٠١٣٠'), '01091590130');
  assert.equal(lead.normalizePhone('01234567890'), '01234567890');
  for (const bad of ['abc', '', '123', '0109159013', '010915901300', 'hello 010']) {
    assert.equal(lead.normalizePhone(bad), '', `رقم "${bad}" لازم يترفض`);
  }
});

// ===== ٤) شيل الوعود القانونية =====
test('مفيش وعود قانونية على الموقع', () => {
  assert.doesNotMatch(INDEX, /بأمان قانوني كامل/);
  assert.doesNotMatch(INDEX, /فحص قانوني كامل/);
  assert.doesNotMatch(INDEX, /نضمن لك فحصاً قانونياً/);
  assert.doesNotMatch(INDEX, /بثقة مطلقة/);
  assert.match(INDEX, /والمراجعة النهائية قبل التعاقد مع محاميك/);
});

// ===== ٥) التتبع =====
test('التتبع متوصل في الصفحة الرئيسية وصفحة الوحدة', () => {
  assert.match(INDEX, /ch-analytics\.js/);
  assert.match(INDEX, /analytics\.config\.js/);
  const analytics = fs.readFileSync(path.join(ROOT, 'ch-analytics.js'), 'utf8');
  assert.match(analytics, /whatsapp_click/);
  assert.match(analytics, /phone_click/);
  const pp = fs.readFileSync(path.join(ROOT, 'api/property-page.js'), 'utf8');
  assert.match(pp, /ch-analytics\.js/);
});

// ===== ٦) صفحات المعلومات =====
test('صفحات من نحن وسياسة الخصوصية موجودة ومربوطة', () => {
  for (const f of ['about.html', 'privacy.html']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} لازم يكون موجود`);
  }
  assert.match(INDEX, /href="\/about"/);
  assert.match(INDEX, /href="\/privacy"/);
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const sources = vercel.rewrites.map((r) => r.source);
  assert.ok(sources.includes('/about'));
  assert.ok(sources.includes('/privacy'));
  const privacy = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
  assert.match(privacy, /Google Analytics/);
});

// ===== api/lead: الرد بيقول الحقيقة =====
function callLead(body, opts = {}) {
  const ghPath = require.resolve('../../api/_lib/github.js');
  const original = require.cache[ghPath];
  require.cache[ghPath] = {
    id: ghPath, filename: ghPath, loaded: true,
    exports: { appendLeadRow: opts.appendLeadRow || (async () => true) }
  };
  delete require.cache[require.resolve('../../api/lead.js')];
  const handler = require('../../api/lead.js');
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      end(payload) { resolve({ status: this.statusCode, body: JSON.parse(payload) }); }
    };
    const req = {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.' + Math.floor(Math.random() * 200) },
      body
    };
    handler(req, res).finally(() => { if (original) require.cache[ghPath] = original; else delete require.cache[ghPath]; });
  });
}

test('api/lead بيرفض رقم غلط ويقبل الصح ويقول إنه اتحفظ', async () => {
  const bad = await callLead({ name: 'عبدالله', phone: 'abc', request: 'شقة 120م' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, 'validation_failed');
  assert.equal(bad.body.fields.phone, 'invalid_phone');

  const good = await callLead({ name: 'عبدالله', phone: '0109 159 0130', request: 'شقة 120م' });
  assert.equal(good.status, 200);
  assert.equal(good.body.saved, true);
});

test('api/lead بيقول saved:false لو التخزين فشل، من غير ما يدّعي إنه حفظ', async () => {
  const res = await callLead({ name: 'عبدالله', phone: '01091590130', request: 'شقة' }, {
    appendLeadRow: async () => { throw new Error('github down'); }
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.saved, false);
});

test('loadPhotos: صورة مش موجودة على السيرفر مبتتحطش، والمرفوعة بتفضل', async () => {
  const http = await import('node:http');
  const server = http.createServer((req, res) => {
    if (req.url === '/property-photos/A52/ok.webp' || req.url === '/photo-gallery.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(req.url === '/photo-gallery.json' ? '{"galleries":{}}' : '');
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const missing = await propertyPage.loadPhotos(origin, { id: 'a5', image: 'images/a5.webp' });
    assert.deepEqual(missing, []);

    const real = await propertyPage.loadPhotos(origin, { id: 'A52', image: 'property-photos/A52/ok.webp' });
    assert.equal(real.length, 1);
    assert.match(real[0], /property-photos\/A52\/ok\.webp$/);
  } finally {
    server.close();
  }
});
