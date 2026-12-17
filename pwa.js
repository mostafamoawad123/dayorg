/* صديقك لتنظيم يومك — تسجيل الـ service worker + شريط تثبيت التطبيق */
(function () {
  'use strict';

  /* ---------- 1) service worker ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {});
    });
  }

  /* ---------- 2) install bar ---------- */
  var banner = document.getElementById('pwab');
  var goBtn = document.getElementById('pwabGo');
  var txt = document.getElementById('pwabTxt');
  if (!banner) return;

  var TXT_HTML = txt ? txt.innerHTML : '';
  var GO_TEXT = goBtn ? goBtn.textContent : 'تثبيت';

  var deferred = null;
  var step = 0;

  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isIOSSafari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  var isAndroid = /Android/i.test(ua);
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

  /* الشريط بيظهر في أي متصفح، والاستثناء الوحيد إن الموقع شغال كتطبيق متثبت */
  function canInstall() { return !standalone; }

  function reserveSpace() {
    if (!document.body) return;
    document.body.classList.add('pwab-open');
    document.body.style.setProperty('--pwab-h', banner.offsetHeight + 'px');
  }

  /* ارتفاع الشريط بيتقاس تاني بعد ما الخطوط تحمّل */
  function remeasure() {
    if (!banner.hidden) document.body.style.setProperty('--pwab-h', banner.offsetHeight + 'px');
  }

  function showBanner() {
    if (!canInstall() || banner.classList.contains('on')) return;
    banner.hidden = false;
    reserveSpace();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { banner.classList.add('on'); });
    });
  }

  function killBanner() {
    banner.classList.remove('on');
    if (document.body) {
      document.body.classList.remove('pwab-open');
      document.body.style.setProperty('--pwab-h', '0px');
    }
    setTimeout(function () { banner.hidden = true; }, 340);
  }

  function showSteps(html) {
    if (txt) txt.innerHTML = html;
    if (goBtn) goBtn.textContent = 'تمام';
    step = 1;
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    showBanner();
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    killBanner();
  });

  showBanner();
  window.addEventListener('load', remeasure);
  window.addEventListener('resize', remeasure);
  if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
    document.fonts.ready.then(remeasure).catch(function () {});
  }
  setTimeout(remeasure, 700);

  if (goBtn) {
    goBtn.addEventListener('click', function () {
      if (deferred) {
        var d = deferred;
        deferred = null;
        d.prompt();
        if (d.userChoice && d.userChoice.then) {
          d.userChoice.then(function (res) {
            if (res && res.outcome === 'accepted') killBanner();
          });
        }
        return;
      }
      if (step === 1) {
        if (txt) txt.innerHTML = TXT_HTML;
        goBtn.textContent = GO_TEXT;
        step = 0;
        return;
      }
      if (isIOSSafari) {
        showSteps('<b>من سفاري</b><span>زرار المشاركة ← «إضافة إلى الشاشة الرئيسية» ← «إضافة»</span>');
        return;
      }
      if (isAndroid) {
        showSteps('<b>من كروم</b><span>قائمة التلات نقط فوق ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية» ← «تثبيت»</span>');
        return;
      }
      showSteps('<b>من المتصفح</b><span>قائمة المتصفح ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»</span>');
    });
  }
})();
