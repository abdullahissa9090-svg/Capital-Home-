'use strict';
// POST /api/lead
// طلب العميل من فورم "لم تجد مواصفات عقارك". بيتحفظ في ملف leads/leads.jsonl
// في ريبو GitHub **خاص (private)** منفصل عن ريبو الموقع — مش في ريبو الموقع
// نفسه لأنه عام وأي حد يقدر يقراه. والرد بيقول بصراحة إذا اتحفظ ولا لأ.
// الفورم بيفتح واتساب كمان، فمفيش طلب بيضيع من غير ما العميل يشوفه.

const { send, readJsonBody } = require('./_lib/http');
const { appendLeadRow } = require('./_lib/github');

const MAX = { name: 80, phone: 20, request: 300, page: 300 };
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

function clientKey(req) {
  return String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || 'unknown')
    .split(',')[0].trim();
}

function rateLimited(req) {
  const key = clientKey(req);
  const now = Date.now();
  const rec = hits.get(key);
  if (!rec || now - rec.first > WINDOW_MS) { hits.set(key, { first: now, count: 1 }); return false; }
  rec.count += 1;
  return rec.count > MAX_PER_WINDOW;
}

// أرقام عربية/فارسية -> إنجليزي، وبعدها نتأكد إنه رقم مصري حقيقي
function normalizePhone(raw) {
  const ascii = String(raw || '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/[\s\-().]/g, '');
  if (/^\+?20(1[0125]\d{8})$/.test(ascii)) return '0' + ascii.replace(/^\+?20/, '');
  if (/^01[0125]\d{8}$/.test(ascii)) return ascii;
  if (/^0[2-9]\d{7,8}$/.test(ascii)) return ascii; // أرقام أرضية
  return '';
}

function clean(v, max) {
  return String(v === undefined || v === null ? '' : v).trim().slice(0, max);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'method_not_allowed' });
  }
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('application/json')) return send(res, 415, { error: 'json_required' });
  if (rateLimited(req)) return send(res, 429, { error: 'too_many_requests' });

  let body;
  try { body = await readJsonBody(req); }
  catch (e) { return send(res, 400, { error: 'bad_json' }); }

  // فخ للبوتات: خانة مخفية المفروض تفضل فاضية
  if (clean(body && body.hp, 40)) return send(res, 200, { ok: true, saved: false });

  const name = clean(body && body.name, MAX.name);
  const phoneRaw = clean(body && body.phone, MAX.phone);
  const request = clean(body && body.request, MAX.request);
  const page = clean(body && body.page, MAX.page);

  const errors = {};
  if (name.length < 2) errors.name = 'invalid_name';
  const phone = normalizePhone(phoneRaw);
  if (!phone) errors.phone = 'invalid_phone';
  if (request.length < 3) errors.request = 'invalid_request';
  if (Object.keys(errors).length) return send(res, 400, { error: 'validation_failed', fields: errors });

  const entry = {
    id: 'lead-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    at: new Date().toISOString(),
    name,
    phone,
    request,
    page,
  };

  let saved = false;
  let diag = null;
  try { saved = await appendLeadRow(entry); }
  catch (e) {
    console.error('lead: save failed:', e && e.message);
    diag = { status: (e && e.status) || null, code: (e && e.code) || null, msg: (e && e.message) || null };
    saved = false;
  }
  return send(res, 200, { ok: true, saved, id: entry.id, diag });
};

module.exports._internals = { normalizePhone, rateLimited, hits };
