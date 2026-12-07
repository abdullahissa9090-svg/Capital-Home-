'use strict';
// مزامنة صورة/جاليري الكمبوند (والوحدة) مع صف الشيت.
//
// الكتابة في Google Sheets من السيرفر محتاجة صلاحية جوجل، والموقع مش بيحتفظ
// بواحدة. فبدل كده بنبعت التحديث لـ Apps Script Web App بسيط مربوط بالشيت
// (SHEET_SYNC_URL + SHEET_SYNC_SECRET). لو المتغيرين مش مضبوطين، الصور بتتحفظ
// عادي في photo-gallery.json وبس، والدالة بترجع skipped.
//
// أي فشل هنا مش بيفشّل الحفظ: الصور بتكون اتحفظت خلاص، والرد بيقول إن
// مزامنة الشيت فشلت عشان تظهر رسالة للمستخدم.

function config() {
  const url = process.env.SHEET_SYNC_URL || '';
  const secret = process.env.SHEET_SYNC_SECRET || '';
  if (!url || !secret) return null;
  // https دايمًا، وhttp مسموح للتجربة المحلية بس (127.0.0.1 / localhost)
  const isLocal = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url);
  if (!/^https:\/\//i.test(url) && !isLocal) return null;
  return { url, secret };
}

const SHEET_FOR_KIND = { compound: 'Compounds', compound_unit: 'CompoundUnits' };

async function syncSheetRow({ kind, id, cover, gallery }) {
  const cfg = config();
  if (!cfg) return { skipped: true };
  const sheet = SHEET_FOR_KIND[kind];
  if (!sheet) return { skipped: true };

  const fields = kind === 'compound'
    ? { image: cover || '', gallery: (gallery || []).join('|') }
    : { image: cover || '' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      // Apps Script بيقرا الجسم من e.postData.contents
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ secret: cfg.secret, sheet, id, fields }),
      signal: controller.signal
    });
    if (!res.ok) return { ok: false, error: 'sheet_sync_http_' + res.status };
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    if (json && json.ok === false) return { ok: false, error: String(json.error || 'sheet_sync_failed') };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e && e.name === 'AbortError' ? 'sheet_sync_timeout' : 'sheet_sync_error' };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { syncSheetRow };
