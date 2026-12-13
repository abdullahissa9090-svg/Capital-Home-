# Capital-Home-
Real Estate Website for Capital Home
Photos system testing

## بيانات الموقع (الشيت + الكاش)

- `api/properties.js` — `GET /api/properties`: بيرجّع بيانات شيت الوحدات الرئيسي بنفس صيغة gviz، من كاش السيرفر (٥ دقايق). لو الشيت اتقفل أو اتأخر بيرجّع آخر نسخة سليمة، ولو مفيش أي نسخة بيرجّع 503. الصفحة الرئيسية بتقرا الشيت من هنا.
- `api/_lib/sheetsource.js` — مصدر واحد لكل صفحات السيرفر (صفحة الوحدة، صفحات المناطق، sitemap): كاش السيرفر ← الشيت مباشرة ← النسخة المحفوظة.
- `api/_lib/sheet-snapshot.txt` — نسخة محفوظة من الشيت، آخر خط دفاع لو الشيت وقع والكاش فاضي. بتتحدّث بالأمر:

```
node tools/snapshot-sheet.mjs
```

  وبعدها commit للملف. الشيت نفسه هو مصدر البيانات الوحيد؛ الملف ده نسخة احتياطية بس.
- أول ١٢ كارت عقار مكتوبين جوه `index.html` نفسه (بين علامتي `ssr-cards:start` و `ssr-cards:end`) عشان الوحدات تبان حتى قبل ما الجافاسكريبت يشتغل أو لو الشيت اتأخر. بيتحدّثوا بالأمر:

```
node tools/build-home-cards.mjs
```

  والأمر ده بيشتغل تلقائياً وقت النشر (`buildCommand` في `vercel.json`). لو الشيت مش متاح وقت البناء، الكروت القديمة بتفضل زي ما هي والنشر بيكمل عادي. الجافاسكريبت بيعرض القايمة الكاملة مكانهم بعد ما بيانات الشيت توصل، ولو التحميل فشل الكروت بتفضل ظاهرة ومبتتمسحش.
- أي تغيير في شكل كارت العقار في `index.html` لازم يتعمل زيه في `api/_lib/cards.js`، والاختبارات في `tools/tests/home-cards.test.mjs` بتحرس ده.

### تشغيل الاختبارات

```
node --test tools/tests/installment-calculator.test.mjs tools/tests/property-match-assistant.test.mjs tools/tests/home-cards.test.mjs
```
