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

  var tasks = [];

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

  /* ---------- render ---------- */
  var ICON_X = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"></path></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"></path></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"></path></svg>';

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function render() {
    var done = tasks.filter(function (t) { return t.done; }).length;
    var total = tasks.length;
    countEl.textContent = done + '/' + total;
    countEl.classList.toggle('done', done === total);

    var html = '';
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      html += '<article class="task' + (t.done ? ' done' : '') + '" data-id="' + t.id + '">' +
        '<p>' + esc(t.text) + '</p>' +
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

  /* ---------- actions ---------- */
  function addTask(text) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX);
    if (!clean) return false;
    tasks.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      text: clean,
      done: false
    });
    render();
    return true;
  }

  function findTask(id) {
    for (var i = 0; i < tasks.length; i++) if (tasks[i].id === id) return i;
    return -1;
  }

  list.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn) return;
    var idx = findTask(btn.getAttribute('data-id'));
    if (idx < 0) return;
    if (btn.getAttribute('data-act') === 'toggle') {
      tasks[idx].done = !tasks[idx].done;
      render();
    } else {
      tasks.splice(idx, 1);
      render();
    }
  });

  $('clearAll').addEventListener('click', function () {
    if (!tasks.length) return;
    tasks = [];
    render();
  });

  /* ---------- add sheet ---------- */
  function openSheet() {
    sheet.hidden = false;
    input.value = '';
    updateChars();
    setTimeout(function () { input.focus(); }, 60);
  }
  function closeSheet() {
    sheet.hidden = true;
    input.blur();
  }
  function updateChars() {
    if (input.value.length > MAX) input.value = input.value.slice(0, MAX);
    chars.textContent = input.value.length + '/' + MAX;
  }

  $('fab').addEventListener('click', openSheet);
  $('scrim').addEventListener('click', closeSheet);
  input.addEventListener('input', updateChars);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { closeSheet(); }
  });
  $('add').addEventListener('click', submit);

  function submit() {
    if (addTask(input.value)) closeSheet();
    else input.focus();
  }

  /* ---------- boot ---------- */
  load();
  render();
  updateChars();
})();
