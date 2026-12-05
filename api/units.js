// /api/units.js
// بروكسي لكاش بيانات الشيت على إيدج فيرسل.
//
// قبل كده كل زائر كان بيستنى طلب مباشر لجوجل (docs.google.com) قبل ما أي كارت
// يظهر، وده كان بيخلي أكبر عنصر في الصفحة (LCP) يوصل ٥ ثواني على موبايل.
// دلوقتي الطلب بيروح لنفس الدومين وبيتكاش على الإيدج، فالزائر التاني وكل
// زائر بعد كده بياخد البيانات في أجزاء من الثانية، وجودل بيلاقي نفس المحتوى.

const SHEET_ID = '1ghSjffYNF3HaeokjO6kQTTAoL0o7AKZkyUbkJihqmSs';
const SHEET_GID = '0';
const SHEET_GVIZ_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&gid=${SHEET_GID}&headers=1`;

module.exports = async (req, res) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(SHEET_GVIZ_URL, { signal: controller.signal });
    const text = await response.text();
    if (!response.ok || text.indexOf('{') === -1) throw new Error('bad sheet response');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    // دقيقة كاش على الإيدج، وبعدها بيقدم النسخة القديمة لحد ما يجيب الجديدة
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(text);
  } catch (e) {
    console.error('units: sheet fetch failed:', e && e.message);
    res.statusCode = 502;
    res.setHeader('Cache-Control', 'no-store');
    res.end('sheet_unreachable');
  } finally {
    clearTimeout(timer);
  }
};
