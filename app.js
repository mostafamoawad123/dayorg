/* صديقك لتنظيم يومك — كل حاجة بتتحفظ على الجهاز نفسه */
(function () {
  'use strict';

  var KEY = 'tasks.v1';
  var MAX = 60;

  var $ = function (id) { return document.getElementById(id); };
  var list = $('list');
  var countEl = $('count');
  var sheet = $('sheet');
  var input = $('input');
  var chars = $('chars');
  var whenEl = $('when');
  var whenLbl = $('whenLbl');
  var whenClear = $('whenClear');
  var whenRow = $('whenRow');

  var tasks = [];
  var editingId = null;
  var timerId = null;

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      var arr = raw ? JSON.parse(raw) : [];
      tasks = Array.isArray(arr) ? arr.filter(function (t) { return t && typeof t.text === 'string'; }) : [];
    } catch (e) { tasks = []; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(tasks)); } catch (e) {}
  }

  /* ---------- helpers ---------- */
  var DAYS = ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function whenTime(t) {
    if (!t || !t.when) return null;
    var ts = new Date(t.when).getTime();
    return isNaN(ts) ? null : ts;
  }

  function isDue(t) {
    var ts = whenTime(t);
    return ts !== null && !t.done && ts <= Date.now();
  }

  function fmtWhen(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var now = new Date();
    var a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var diff = Math.round((b - a) / 86400000);
    var day;
    if (diff === 0) day = 'النهاردة';
    else if (diff === 1) day = 'بكرة';
    else if (diff === -1) day = 'امبارح';
    else if (diff > 1 && diff < 7) day = DAYS[d.getDay()];
    else day = d.getDate() + '/' + (d.getMonth() + 1);
    var h = d.getHours();
    var m = d.getMinutes();
    var ap = h < 12 ? 'ص' : 'م';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return day + ' ' + h12 + ':' + (m < 10 ? '0' + m : m) + ' ' + ap;
  }

  function toInputValue(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* ---------- render ---------- */
  var ICON_X = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"></path></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"></path></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"></path></svg>';

  function render() {
    var done = tasks.filter(function (t) { return t.done; }).length;
    var total = tasks.length;
    countEl.textContent = done + '/' + total;
    countEl.classList.toggle('done', done === total);

    var html = '';
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      var when = whenTime(t);
      html += '<article class="task' + (t.done ? ' done' : '') + '" data-id="' + t.id + '">' +
        '<div class="txt">' +
          '<p>' + esc(t.text) + '</p>' +
          (when !== null
            ? '<button type="button" class="when' + (isDue(t) ? ' due' : '') + '" data-act="when" data-id="' + t.id + '" aria-label="غيّر ميعاد المهمة">' + esc(fmtWhen(t.when)) + '</button>'
            : '') +
        '</div>' +
        '<div class="acts">' +
          '<button type="button" class="toggle" data-act="toggle" data-id="' + t.id + '" aria-label="' + (t.done ? 'رجّعها' : 'خلصتها') + '" aria-pressed="' + (t.done ? 'true' : 'false') + '">' +
            (t.done ? ICON_CHECK : ICON_X) +
          '</button>' +
          '<button type="button" class="del" data-act="del" data-id="' + t.id + '" aria-label="امسح المهمة">' + ICON_TRASH + '</button>' +
        '</div>' +
      '</article>';
    }
    list.innerHTML = html;
    save();
  }

  function pushSchedule(t) {
    try { if (window.DayorgPush && t && t.when && !t.done) window.DayorgPush.schedule(t); } catch (e) {}
  }
  function pushCancel(id) {
    try { if (window.DayorgPush) window.DayorgPush.cancel(id); } catch (e) {}
  }
  function pushSyncAll() {
    for (var i = 0; i < tasks.length; i++) if (tasks[i].when && !tasks[i].done) pushSchedule(tasks[i]);
  }

  function findTask(id) {
    for (var i = 0; i < tasks.length; i++) if (tasks[i].id === id) return i;
    return -1;
  }

  /* ---------- notifications ---------- */
  var ASKED = false;

  function askPermission() {
    if (ASKED) return;
    ASKED = true;
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'default') return;
    try {
      var pr = Notification.requestPermission();
      if (pr && pr.then) pr.then(function (res) { if (res === 'granted') pushSyncAll(); });
    } catch (e) {}
  }

  function notify(title, body) {
    var opts = {
      body: body,
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      vibrate: [300, 120, 300],
      tag: 'dayorg-due',
      renotify: true,
      lang: 'ar'
    };
    try { if (navigator.vibrate) navigator.vibrate([300, 120, 300]); } catch (e) {}
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (navigator.serviceWorker && navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(function (reg) {
        try { reg.showNotification(title, opts); } catch (e) {}
      }).catch(function () {});
    } else {
      try { new Notification(title, opts); } catch (e) {}
    }
  }

  function dueNow() {
    var now = Date.now();
    return tasks.filter(function (t) {
      var ts = whenTime(t);
      return ts !== null && !t.done && !t.notified && ts <= now;
    });
  }

  function fireDue() {
    var due = dueNow();
    if (!due.length) return;
    for (var i = 0; i < due.length; i++) due[i].notified = true;
    save();
    var title, body;
    if (due.length === 1) {
      title = 'ميعاد مهمة';
      body = due[0].text;
    } else {
      title = 'فات معاد ' + due.length + ' مهام';
      body = due.slice(0, 3).map(function (t) { return '• ' + t.text; }).join('\n');
    }
    notify(title, body);
    render();
  }

  function schedule() {
    if (timerId) { clearTimeout(timerId); timerId = null; }
    var now = Date.now();
    var next = null;
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      if (t.done || t.notified) continue;
      var ts = whenTime(t);
      if (ts !== null && ts > now && (next === null || ts < next)) next = ts;
    }
    if (next !== null) {
      timerId = setTimeout(function () { fireDue(); schedule(); }, Math.max(400, Math.min(2147483000, next - now + 250)));
    }
  }

  /* ---------- actions ---------- */
  function addTask(text, whenIso) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX);
    if (!clean) return false;
    tasks.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      text: clean,
      done: false,
      when: whenIso || null,
      notified: false
    });
    render();
    return true;
  }

  list.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var idx = findTask(btn.getAttribute('data-id'));
    if (idx < 0) return;
    var act = btn.getAttribute('data-act');
    if (act === 'toggle') {
      tasks[idx].done = !tasks[idx].done;
      if (tasks[idx].done) { tasks[idx].notified = true; pushCancel(tasks[idx].id); }
      else { pushSchedule(tasks[idx]); }
      render();
      schedule();
    } else if (act === 'del') {
      var goneId = tasks[idx].id;
      tasks.splice(idx, 1);
      pushCancel(goneId);
      render();
      schedule();
    } else if (act === 'when') {
      openSheet(tasks[idx]);
    }
  });

  $('clearAll').addEventListener('click', function () {
    if (!tasks.length) return;
    for (var i = 0; i < tasks.length; i++) pushCancel(tasks[i].id);
    tasks = [];
    render();
    schedule();
  });

  /* ---------- add sheet ---------- */
  function updateWhenLbl() {
    var v = whenEl.value;
    if (v) {
      whenLbl.textContent = fmtWhen(new Date(v).toISOString());
      whenLbl.classList.add('set');
      whenClear.hidden = false;
    } else {
      whenLbl.textContent = 'ضيف ميعاد (اختياري)';
      whenLbl.classList.remove('set');
      whenClear.hidden = true;
    }
  }

  function openSheet(task) {
    sheet.hidden = false;
    editingId = task ? task.id : null;
    input.value = task ? task.text : '';
    whenEl.value = task && task.when ? toInputValue(task.when) : '';
    updateChars();
    updateWhenLbl();
    setTimeout(function () { input.focus(); }, 60);
  }
  function closeSheet() {
    sheet.hidden = true;
    editingId = null;
    input.blur();
  }
  function updateChars() {
    if (input.value.length > MAX) input.value = input.value.slice(0, MAX);
    chars.textContent = input.value.length + '/' + MAX;
  }

  $('fab').addEventListener('click', function () { openSheet(null); });
  $('scrim').addEventListener('click', closeSheet);
  input.addEventListener('input', updateChars);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { closeSheet(); }
  });
  $('add').addEventListener('click', submit);

  whenEl.addEventListener('change', function () {
    updateWhenLbl();
    if (whenEl.value) askPermission();
  });
  whenClear.addEventListener('click', function (e) {
    e.stopPropagation();
    whenEl.value = '';
    updateWhenLbl();
  });

  function submit() {
    var text = input.value.replace(/\s+/g, ' ').trim().slice(0, MAX);
    if (!text) { input.focus(); return; }
    var whenIso = null;
    if (whenEl.value) {
      var d = new Date(whenEl.value);
      if (!isNaN(d.getTime())) whenIso = d.toISOString();
    }
    if (editingId) {
      var i = findTask(editingId);
      if (i >= 0) {
        tasks[i].text = text;
        tasks[i].when = whenIso;
        tasks[i].notified = false;
      }
      render();
    } else if (!addTask(text, whenIso)) {
      input.focus();
      return;
    }
    if (whenIso) askPermission();
    if (editingId) {
      pushCancel(editingId);
      if (whenIso) {
        var ei = findTask(editingId);
        if (ei >= 0) pushSchedule(tasks[ei]);
      }
    } else if (whenIso && tasks.length) {
      pushSchedule(tasks[tasks.length - 1]);
    }
    schedule();
    fireDue();
    closeSheet();
  }

  /* ---------- wake ups ---------- */
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { fireDue(); render(); schedule(); }
  });
  window.addEventListener('focus', function () { fireDue(); render(); schedule(); });
  setInterval(function () { fireDue(); schedule(); }, 20000);

  /* ---------- boot ---------- */
  load();
  render();
  updateChars();
  updateWhenLbl();
  fireDue();
  schedule();
})();
