'use strict';
// GET / (عبر rewrite في vercel.json)
// بيقدّم الصفحة الرئيسية زي ما هي بالظبط، بس بيحقن أول ١٢ كارت عقار جوه
// الـ HTML نفسه. الفايدة:
//   - الصفحة الرئيسية (أقوى صفحة في الموقع) بتبقى فيها وحدات حقيقية من غير
//     ما تستنى الجافاسكريبت يقرا الشيت.
//   - لو الشيت اتأخر أو الجافاسكريبت وقع، الزائر (وجوجل) بيلاقي وحدات
//     وأسعار في الصفحة بدل شبكة فاضية.
// الكروت اللي بتتحقن هنا هي نفس كروت الموقع بالظبط (نفس الماركب والكلاسات)،
// وأول ما بيانات الشيت توصل الجافاسكريبت بيرسم القايمة الكاملة مكانها.

const fs = require('fs');
const path = require('path');
const { getMainSheetText, originFromRequest, fetchText } = require('./_lib/sheetsource');
const { parseProperties, renderHomeCardsHTML } = require('./_lib/cards');

const HOME_CARDS = 12;
const CDN_CACHE = 'public, s-maxage=300, stale-while-revalidate=86400';
const INDEX_TIMEOUT_MS = 6000;
const WRAPPER_RE = /(<div id="propertiesWrapper"[^>]*>)(<\/div>)/;

// ملفات الموقع الثابتة: بنقراها من نسخة الدالة نفسها (أسرع، وبتشتغل حتى لو
// الصفحة محمية بجدار دخول زي نسخ المعاينة)، ولو مش موجودة بنجيبها من الموقع.
function readLocal(rel) {
  const roots = [process.cwd(), path.join(__dirname, '..'), path.join(__dirname, '../..')];
  for (const root of roots) {
    try {
      const text = fs.readFileSync(path.join(root, rel), 'utf8');
      if (text) return text;
    } catch (e) { /* جرّب المكان اللي بعده */ }
  }
  return '';
}

async function loadIndexHtml(origin) {
  const local = readLocal('index.html');
  if (local && local.indexOf('id="propertiesWrapper"') !== -1) return local;
  try {
    const fetched = await fetchText(origin + '/index.html', INDEX_TIMEOUT_MS);
    return fetched && fetched.indexOf('id="propertiesWrapper"') !== -1 ? fetched : '';
  } catch (e) {
    return '';
  }
}

async function loadPhotoGallery(origin) {
  try {
    const raw = readLocal('photo-gallery.json') || await fetchText(origin + '/photo-gallery.json', 4000);
    const data = JSON.parse(raw);
    return (data && data.galleries) || {};
  } catch (e) {
    return {};
  }
}

// بيحط الكروت جوه شبكة العقارات، وبيعلّم الشبكة نفسها إن اللي جواها كروت
// جاهزة من السيرفر (data-ssr-cards) عشان الجافاسكريبت ميمسحهاش وهي بتستنى
// بيانات الشيت. الكروت نفسها هي هي كروت الموقع من غير أي علامة زيادة.
function injectCards(html, cards) {
  if (!cards) return html;
  if (!WRAPPER_RE.test(html)) return html;
  const count = (cards.match(/<article /g) || []).length;
  return html.replace(WRAPPER_RE, (m, open) =>
    open.replace('<div id="propertiesWrapper"', `<div id="propertiesWrapper" data-ssr-cards="${count}"`) + cards + '</div>');
}

function sendHtml(res, status, html, cache, extraHeaders) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (extraHeaders) Object.keys(extraHeaders).forEach((k) => res.setHeader(k, extraHeaders[k]));
  res.end(html);
}

module.exports = async (req, res) => {
  const origin = originFromRequest(req);

  let html = await loadIndexHtml(origin);

  if (!html) {
    console.error('home: index.html not available');
    // أضمن رد: نودّي الزائر على ملف الصفحة الثابت بدل ما الرئيسية تفشل.
    res.statusCode = 302;
    res.setHeader('Location', '/index.html');
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return;
  }

  let cardCount = 0;
  try {
    const sheet = await getMainSheetText(origin);
    if (sheet.text) {
      const props = parseProperties(sheet.text);
      const photoGallery = await loadPhotoGallery(origin);
      const cards = renderHomeCardsHTML(props, { limit: HOME_CARDS, photoGallery });
      if (cards) {
        const next = injectCards(html, cards);
        if (next !== html) {
          html = next;
          cardCount = (cards.match(/<article /g) || []).length;
        } else {
          console.error('home: propertiesWrapper anchor not found in index.html');
        }
      }
    }
  } catch (e) {
    // أي مشكلة في البيانات: الصفحة بتتعرض زي ما هي والجافاسكريبت بيكمّل شغله
    console.error('home: card rendering failed:', e && e.message);
  }

  sendHtml(res, 200, html, CDN_CACHE, { 'X-Home-Cards': String(cardCount) });
};

module.exports._internals = { injectCards, WRAPPER_RE, HOME_CARDS };
