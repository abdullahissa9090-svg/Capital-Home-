// ch-analytics.js
// تتبع بسيط على Google Analytics 4: تحميل الوسم لو مش موجود، وتسجيل ضغطات
// واتساب والاتصال وإرسال الطلبات — عشان يبان أي وحدة/صفحة بتجيب تواصل.
//
// الإعداد في analytics.config.js. لو السياق فاضي، بيستخدم الوسم الموجود
// أصلاً على الموقع (G-W7G6EYXPE9).
(function () {
  'use strict';

  var cfg = window.CH_ANALYTICS || {};
  var GA_ID = String(cfg.ga4 || 'G-W7G6EYXPE9').trim();
  var enabled = cfg.enabled !== false && /^G-[A-Z0-9]{4,}$/.test(GA_ID);

  if (enabled && typeof window.gtag !== 'function') {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
    window.gtag('config', GA_ID);
  }

  function track(name, params) {
    if (!enabled || typeof window.gtag !== 'function') return;
    window.gtag('event', name, params || {});
  }
  window.chTrack = track;

  // مكان الزرار: عشان تعرف الكليك جاي من كارت ولا من صفحة الوحدة ولا من الفوتر
  function linkLocation(a) {
    if (a.closest('#compareSheet')) return 'compare';
    if (a.closest('#chMatchDialog')) return 'bot';
    if (a.closest('footer')) return 'footer';
    if (a.classList.contains('floating-whatsapp')) return 'floating';
    if (a.closest('.details-box')) return 'unit_details';
    if (a.closest('article[data-id]')) return 'card';
    if (a.closest('.cta')) return 'unit_cta';
    return 'other';
  }

  function unitId(a) {
    var card = a.closest('[data-id]');
    if (card && card.getAttribute('data-id')) return card.getAttribute('data-id');
    if (window.CH_PAGE && window.CH_PAGE.unit) return window.CH_PAGE.unit;
    var m = String(location.pathname).match(/^\/property\/([^/]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href.indexOf('wa.me') !== -1) {
      track('whatsapp_click', {
        link_location: linkLocation(a),
        unit_id: unitId(a),
        page_path: location.pathname
      });
    } else if (href.indexOf('tel:') === 0) {
      track('phone_click', {
        link_location: linkLocation(a),
        unit_id: unitId(a),
        page_path: location.pathname
      });
    }
  }, true);
})();
