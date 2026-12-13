// tools/build-home-cards.mjs
// بيحط أول ١٢ كارت عقار جوه index.html نفسه (مكان محدد بعلامات ssr-cards).
//
// ليه؟ عشان الصفحة الرئيسية تبقى فيها وحدات حقيقية حتى لو الشيت اتأخر أو
// الجافاسكريبت لسه بيحمّل. الجافاسكريبت بيعرض القايمة الكاملة مكانها بعد كده.
//
// بيتشغّل تلقائياً وقت النشر (buildCommand في vercel.json)، وتقدر تشغّله يدوي:
//   node tools/build-home-cards.mjs
//
// لو الشيت مش متاح وقت البناء، الكروت اللي في الملف بتفضل زي ما هي
// والبناء بيكمل عادي — الأمر ده ميفشّلش النشر أبداً.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_PATH = path.join(ROOT, 'index.html');
const GALLERY_PATH = path.join(ROOT, 'photo-gallery.json');

const SHEET_ID = '1ghSjffYNF3HaeokjO6kQTTAoL0o7AKZkyUbkJihqmSs';
const GVIZ_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=0&headers=1`;
const HOME_CARDS = 12;

async function main() {
  const { parseProperties, renderHomeCardsHTML, injectCardsIntoHtml } = require(path.join(ROOT, 'api/_lib/cards.js'));

  const html = fs.readFileSync(INDEX_PATH, 'utf8');

  const res = await fetch(GVIZ_URL);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const text = await res.text();
  if (text.indexOf('"table"') === -1) throw new Error('unexpected sheet response');

  let galleries = {};
  try { galleries = JSON.parse(fs.readFileSync(GALLERY_PATH, 'utf8')).galleries || {}; } catch (e) { /* مفيش صور إدارة */ }

  const props = parseProperties(text);
  if (!props.length) throw new Error('no properties in the sheet');

  const cards = renderHomeCardsHTML(props, { limit: HOME_CARDS, photoGallery: galleries });
  const count = (cards.match(/<article /g) || []).length;
  if (!count) throw new Error('no cards rendered');

  if (!/<div id="propertiesWrapper"/.test(html)) throw new Error('propertiesWrapper not found in index.html');

  const next = injectCardsIntoHtml(html, cards);
  if (next === html) {
    console.log(`الكروت محدّثة بالفعل: ${count} كارت من ${props.length} عقار`);
    return;
  }

  fs.writeFileSync(INDEX_PATH, next);
  console.log(`اتحطوا ${count} كارت في index.html من ${props.length} عقار في الشيت`);
}

main().catch((e) => {
  // بناء الموقع ميفشلش عشان الشيت: بنكمل بالكروت اللي موجودة في الملف أصلاً.
  console.warn('build-home-cards: ' + (e && e.message) + ' — index.html زي ما هو');
});
