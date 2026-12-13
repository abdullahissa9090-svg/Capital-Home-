'use strict';
// api/_lib/sheetsource.js
// مصدر واحد لبيانات شيت الوحدات الرئيسي لكل صفحات السيرفر.
//
// الترتيب:
//   1) /api/properties — كاش السيرفر (سريع، وبيرجّع آخر نسخة سليمة حتى لو الشيت وقع).
//   2) جوجل شيت مباشرة — لو الكاش مش متاح لأي سبب.
//   3) نسخة محفوظة جوه الريبو (sheet-snapshot.txt) — آخر خط دفاع عشان
//      الصفحات تفضل شغالة حتى لو الشيت اتقفل تماماً.
//
// الشيت لسه هو مصدر الحقيقة: النسخة المحفوظة بتتحدّث بأمر `node tools/snapshot-sheet.mjs`
// والكاش بيتحدّث لوحده من الشيت الحي.

const fs = require('fs');
const path = require('path');

const MAIN_SHEET_ID = '1ghSjffYNF3HaeokjO6kQTTAoL0o7AKZkyUbkJihqmSs';
const MAIN_SHEET_GID = '0';
const MAIN_GVIZ_URL = `https://docs.google.com/spreadsheets/d/${MAIN_SHEET_ID}/gviz/tq?tqx=out:json&gid=${MAIN_SHEET_GID}&headers=1`;
// النسخة المحفوظة جنب الملف ده. بنجرّب كذا مسار لأن فيرسل بيحزم الملفات
// المطلوبة بـ fs.readFileSync بس، وأحياناً بيتغيّر مكانها بعد الحزم.
const SNAPSHOT_PATHS = [
  path.join(__dirname, 'sheet-snapshot.txt'),
  path.join(process.cwd(), 'api', '_lib', 'sheet-snapshot.txt')
];
const SNAPSHOT_PATH = SNAPSHOT_PATHS[0];

const CACHE_ENDPOINT_TIMEOUT_MS = 3500;
const LIVE_SHEET_TIMEOUT_MS = 6000;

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

// نص استجابة gviz سليم = فيه جدول. أي حاجة تانية (رسالة خطأ، صفحة HTML) مرفوضة.
function isSheetText(text) {
  return typeof text === 'string' && text.indexOf('"table"') !== -1;
}

function readSnapshot() {
  for (const p of SNAPSHOT_PATHS) {
    try {
      const text = fs.readFileSync(p, 'utf8');
      if (isSheetText(text)) return text;
    } catch (e) { /* جرّب المسار اللي بعده */ }
  }
  return '';
}

function originFromRequest(req) {
  const host = String((req && req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || '')
    .split(',')[0].trim();
  if (host === 'capitalhome-eg.com' || host === 'www.capitalhome-eg.com') return 'https://www.capitalhome-eg.com';
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$/i.test(host) ? 'https://' + host : 'https://www.capitalhome-eg.com';
}

// بيرجّع { text, source } — source: cache | live | snapshot | unavailable
async function getMainSheetText(origin) {
  if (origin) {
    try {
      const text = await fetchText(origin + '/api/properties', CACHE_ENDPOINT_TIMEOUT_MS);
      if (isSheetText(text)) return { text, source: 'cache' };
    } catch (e) { /* نكمل للشيت مباشرة */ }
  }
  try {
    const text = await fetchText(MAIN_GVIZ_URL, LIVE_SHEET_TIMEOUT_MS);
    if (isSheetText(text)) return { text, source: 'live' };
  } catch (e) { /* نكمل للنسخة المحفوظة */ }
  const snapshot = readSnapshot();
  if (snapshot) return { text: snapshot, source: 'snapshot' };
  return { text: '', source: 'unavailable' };
}

module.exports = {
  MAIN_GVIZ_URL,
  SNAPSHOT_PATH,
  SNAPSHOT_PATHS,
  fetchText,
  isSheetText,
  readSnapshot,
  originFromRequest,
  getMainSheetText
};
