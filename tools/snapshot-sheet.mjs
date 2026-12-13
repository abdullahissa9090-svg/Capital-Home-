// tools/snapshot-sheet.mjs
// بيحدّث النسخة المحفوظة من شيت الوحدات (api/_lib/sheet-snapshot.txt).
// النسخة دي آخر خط دفاع: بتتستخدم بس لو الشيت نفسه مش راضي يرد والكاش
// السيرفر فاضي (مثلاً أول طلب بعد نشر جديد).
//
// الاستخدام:  node tools/snapshot-sheet.mjs
// بعدها اعمل commit للملف api/_lib/sheet-snapshot.txt

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHEET_ID = '1ghSjffYNF3HaeokjO6kQTTAoL0o7AKZkyUbkJihqmSs';
const URL_GVIZ = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=0&headers=1`;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'api', '_lib', 'sheet-snapshot.txt');

const res = await fetch(URL_GVIZ);
if (!res.ok) {
  console.error('فشل تحميل الشيت: HTTP ' + res.status);
  process.exit(1);
}
const text = await res.text();
if (text.indexOf('"table"') === -1) {
  console.error('رد الشيت مش متوقع — الملف القديم زي ما هو.');
  process.exit(1);
}

let rows = 0;
try {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  rows = (JSON.parse(text.slice(start, end + 1)).table.rows || []).length;
} catch (e) {
  console.error('رد الشيت مش JSON صالح — الملف القديم زي ما هو.');
  process.exit(1);
}

fs.writeFileSync(OUT, text);
console.log(`اتحفظت ${rows} صف في ${path.relative(process.cwd(), OUT)} (${text.length} حرف)`);
