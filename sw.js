// Service Worker - كابيتال هوم
// إصدار الكاش: غيّر الرقم ده مع أي تحديث كبير للملفات الأساسية عشان
// المتصفح يجبر تحميل نسخة جديدة بدل ما يفضل شايل القديمة.
const CACHE_VERSION = 'v41-installment-calculator';
const SHELL_CACHE = `capital-home-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `capital-home-runtime-${CACHE_VERSION}`;
const SHEET_CACHE = `capital-home-sheet-${CACHE_VERSION}`;

// الملفات الأساسية (App Shell) اللي بتتخزن وقت التثبيت عشان الموقع
// يفتح حتى لو النت ضعيف أو مقطوع تماماً.
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.ico',
  '/brand-logo-144.webp',
  '/property-match-assistant.css',
  '/property-match-assistant.mjs',
  '/installment-calculator.css',
  '/installment-calculator.mjs',
  '/images/placeholder.webp',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png'
];

// أي طلب متجه لجوجل شيت (بيانات العقارات الحية)
function isSheetRequest(url) {
  return url.hostname === 'docs.google.com' && url.pathname.includes('/gviz/tq');
}

// صور العقارات المحلية
function isLocalImageRequest(url) {
  return url.origin === self.location.origin && (url.pathname.startsWith('/images/') || url.pathname.startsWith('/property-photos/'));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch((err) => console.warn('SW install cache error:', err))
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = [SHELL_CACHE, RUNTIME_CACHE, SHEET_CACHE];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => !validCaches.includes(key))
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 0) لوحة إدارة الصور والـ API: مبنخزنهمش خالص ومبنتدخلش فيهم (لازم دايماً من السيرفر).
  //    وكمان بنمنع قاعدة التنقل تحت من إنها تحفظ صفحة الأدمن مكان index.html.
  if (url.origin === self.location.origin &&
      (url.pathname.startsWith('/api/') || url.pathname.startsWith('/area/') || url.pathname.startsWith('/property/') || url.pathname === '/admin' || url.pathname.startsWith('/admin-photos'))) {
    return;
  }

  // 0.5) ملف معرض الصور المركزي: Network First (عشان الصور الجديدة تظهر بعد النشر)
  if (url.origin === self.location.origin && url.pathname === '/photo-gallery.json') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(SHEET_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 1) بيانات جوجل شيت: جرّب النت أولاً، ولو فشل رجّع آخر نسخة متخزنة
  //    (Network First مع fallback للكاش) عشان يفضل عندك آخر بيانات
  //    شغالة حتى لو النت اتقطع فجأة.
  if (isSheetRequest(url)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(SHEET_CACHE).then((cache) => cache.put(request, clone));
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 2) طلبات التنقل بين الصفحات:
  //    Network First مع fallback لآخر نسخة مخزنة من index.html.
  //    بنخزّن نسخة الصفحة الرئيسية بس تحت مفتاح index.html — مش أي صفحة
  //    تنقل (صفحة وحدة مثلاً) عشان منلوّثش نسخة الأوفلاين.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const isHome = url.pathname === '/' || url.pathname === '/index.html';
          if (isHome && response && response.ok) {
            const clone = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', clone));
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // 3) صور العقارات المحلية: بنعرض النسخة المخزنة فورًا، وفي نفس الوقت بنجيب
  //    نسخة جديدة في الخلفية (Stale While Revalidate). ومبنخزّنش أي رد مش ناجح
  //    (404/500): قبل كده كان بيخزّنها، فأي صورة فشلت مرة واحدة كانت تفضل
  //    مكسورة على الجهاز للأبد لحد ما نسخة الكاش تتغير.
  if (isLocalImageRequest(url)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request)
            .then((response) => {
              if (response && response.ok) {
                cache.put(request, response.clone());
                return response;
              }
              return cached || response;
            })
            .catch(() => cached || Response.error());
          return cached || network;
        })
      )
    );
    return;
  }

  // 4) باقي ملفات الـ Shell (manifest، أيقونات، الخط...) : Cache First
  if (SHELL_ASSETS.includes(url.pathname) || url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        return cached || fetch(request).then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
          }
          return response;
        }).catch(() => cached);
      })
    );
    return;
  }

  // 5) أي حاجة تانية (خطوط جوجل، Tailwind CDN...): جرّب النت، ولو فشل
  //    استخدم الكاش لو موجود، غير كده سيب المتصفح يتعامل معاها عادي.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
