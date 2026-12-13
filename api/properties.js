'use strict';
// GET /api/properties
// بيرجّع نص بيانات شيت الوحدات الرئيسي (نفس صيغة gviz اللي الموقع بيقراها)
// لكن من كاش السيرفر، مش من جوجل مباشرة لكل زائر.
//
// ليه؟ عشان الشيت يفضل مصدر البيانات الوحيد، لكن لو اتقفل أو اتأخر:
//   - الكاش بيرجّع آخر نسخة سليمة بدل ما الصفحة تفضل فاضية أو تفشل.
//   - الشيت بيتقرأ مرة كل ٥ دقايق بحد أقصى، مش مع كل زيارة.
// النسخة اللي بترجع هنا هي نفسها اللي الصفحة بتفكّها وتفهمها زي ما هي بالظبط.

const sheetsource = require('./_lib/sheetsource');

const TTL_MS = 5 * 60 * 1000;         // النسخة الحية تعتبر طازة ٥ دقايق
const FETCH_TIMEOUT_MS = 5000;        // أقصى انتظار لجوجل شيت
const CDN_CACHE = 'public, s-maxage=300, stale-while-revalidate=86400';

// كاش في الذاكرة: بيفضل شغال طول ما نسخة الدالة صاحية (Vercel بيعيد استخدامها).
let memory = null; // { text, fetchedAt }

async function refreshFromSheet() {
  const text = await sheetsource.fetchText(sheetsource.MAIN_GVIZ_URL, FETCH_TIMEOUT_MS);
  if (!sheetsource.isSheetText(text)) throw new Error('bad_sheet_response');
  memory = { text, fetchedAt: Date.now() };
  return text;
}

function ageSeconds() {
  return memory ? Math.round((Date.now() - memory.fetchedAt) / 1000) : null;
}

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'method_not_allowed' }));
    return;
  }

  let text = '';
  let source = '';

  const isFresh = memory && (Date.now() - memory.fetchedAt < TTL_MS);
  if (isFresh) {
    text = memory.text;
    source = 'memory';
  } else {
    try {
      text = await refreshFromSheet();
      source = 'live';
    } catch (e) {
      if (memory) {
        text = memory.text;
        source = 'memory-stale';
      } else {
        text = sheetsource.readSnapshot();
        source = text ? 'snapshot' : '';
      }
    }
  }

  if (!text) {
    // مفيش أي نسخة سليمة نعتمد عليها
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'sheet_unavailable' }));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', CDN_CACHE);
  res.setHeader('X-Sheet-Source', source);
  const age = ageSeconds();
  if (age !== null) res.setHeader('X-Sheet-Age', String(age));
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(req.method === 'HEAD' ? undefined : text);
};

module.exports._internals = { TTL_MS, reset: () => { memory = null; } };
