/* صديقك لتنظيم يومك — إشعارات الويب (web push)
   ------------------------------------------------------------------
   التطبيق بيسجّل اشتراك المتصفح في المجدول (Cloudflare Worker) وبعدين
   بيطلب منه يبعت إشعار كل مهمة في ميعادها، حتى لو التطبيق مقفول خالص.
   لو ENDPOINT فاضي، الملف ده مبيسويش أي حاجة والتطبيق بيفضل زي ما هو.
*/
(function () {
  'use strict';

  var ENDPOINT = 'https://dayorg-push.mwd77785.workers.dev';                    /* https://dayorg-push.<account>.workers.dev */
  var SID_KEY = 'dayorg.sid.v1';
  var VAPID_KEY = 'dayorg.vapid.v1';

  var sid = null;
  var vapidKey = null;
  var busy = null;

  function supported() {
    return !!ENDPOINT &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
  }

  function b64uToBytes(s) {
    var str = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function getSid() {
    if (sid) return sid;
    try { sid = localStorage.getItem(SID_KEY) || null; } catch (e) { sid = null; }
    return sid;
  }

  function post(path, body) {
    return fetch(ENDPOINT + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  function publicKey() {
    if (vapidKey) return Promise.resolve(vapidKey);
    try {
      var cached = localStorage.getItem(VAPID_KEY);
      if (cached) { vapidKey = cached; return Promise.resolve(cached); }
    } catch (e) {}
    return fetch(ENDPOINT + '/vapid').then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.key) throw new Error('no vapid key');
      vapidKey = j.key;
      try { localStorage.setItem(VAPID_KEY, j.key); } catch (e) {}
      return j.key;
    });
  }

  /* بيسجّل الاشتراك من جديد في كل مرة يفتح التطبيق، وبيصلّح أي تسجيل قديم باظ */
  function refresh() {
    if (!supported()) return Promise.resolve(null);
    if (busy) return busy;
    busy = Promise.resolve().then(function () {
      if (Notification.permission !== 'granted') return null;
      return navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) return sub;
          return publicKey().then(function (key) {
            return reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: b64uToBytes(key)
            });
          });
        });
      }).then(function (sub) {
        if (!sub) return null;
        return post('/subscribe', { subscription: sub.toJSON() }).then(function (j) {
          if (j && j.sid) {
            sid = j.sid;
            try { localStorage.setItem(SID_KEY, j.sid); } catch (e) {}
            return sid;
          }
          return null;
        });
      });
    }).then(function (v) { busy = null; return v; }, function () { busy = null; return null; });
    return busy;
  }

  function ensure() {
    if (!supported()) return Promise.resolve(null);
    return refresh();
  }

  function schedule(task) {
    if (!supported() || !task || !task.when || task.done) return;
    var at = Date.parse(task.when);
    if (!at || at <= Date.now()) return;
    ensure().then(function (id) {
      if (!id) return;
      return post('/schedule', {
        sid: id,
        at: at,
        title: 'صديقك لتنظيم يومك',
        body: task.text,
        tag: task.id
      });
    }).catch(function () {});
  }

  function cancel(taskId) {
    if (!supported() || !taskId) return;
    var id = getSid();
    if (!id) return;
    post('/cancel', { sid: id, tag: taskId }).catch(function () {});
  }

  /* إصلاح تلقائي: كل فتح للتطبيق يعيد تسجيل الجهاز عند السيرفر */
  function autoRefresh() {
    try { setTimeout(function () { refresh().catch(function () {}); }, 900); } catch (e) {}
  }
  if (document.readyState === 'complete') autoRefresh();
  else window.addEventListener('load', autoRefresh);

  window.DayorgPush = { schedule: schedule, cancel: cancel, ready: supported, refresh: refresh };
})();
