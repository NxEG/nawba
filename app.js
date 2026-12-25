/* نَوبَة — مولّد جدول المناوبات. بدون مكتبات خارجية. */
(function () {
  'use strict';

  var AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  var AR_DAYS = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
  var AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  var KEY = 'nawba-state-v1';

  function ar(n) {
    return String(n).replace(/\d/g, function (d) { return AR_DIGITS[+d]; });
  }

  function $(id) { return document.getElementById(id); }

  function toLatin(str) {
    return String(str).replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); });
  }

  function parseDays(v) {
    var n = parseInt(toLatin(v).replace(/[^\d]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  /* يقبل: «٢٥ ديسمبر ٢٠٢٦» أو «25 ديسمبر 2026» أو «2026-12-25» */
  function validYMD(y, m, d) {
    if (!(y >= 1000 && y <= 9999) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return null;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }

  function parseDate(v) {
    var t = toLatin(String(v || '')).trim();
    if (!t) return '';
    var iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (iso) return validYMD(+iso[1], +iso[2], +iso[3]) || '!BAD';
    var sl = t.match(/^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})$/);
    if (sl) return validYMD(+sl[3], +sl[2], +sl[1]) || '!BAD';
    var m = t.match(/^(\d{1,2})\s*\/?\s*([\u0600-\u06FFa-zA-Z\u0621-\u064A]+)?\s*\/?\s*(\d{4})$/);
    if (m) {
      var d = +m[1], mon = m[2], y = +m[3];
      var idx = mon ? AR_MONTHS.findIndex(function (x) { return x === mon || x.indexOf(mon) === 0; }) : -1;
      if (idx < 0) {
        var num = parseInt(mon, 10);
        idx = isNaN(num) ? -1 : num - 1;
      }
      if (idx < 0) return null;
      return validYMD(y, idx + 1, d) || '!BAD';
    }
    return null;
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function fmtDate(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    return ar(+p[2]) + ' ' + AR_MONTHS[+p[1] - 1] + ' ' + ar(+p[0]);
  }

  var state = {people: [], days: 7, start: '', shifts: ['صباحي', 'مسائي'], noDouble: true, fair: true};

  function readForm() {
    var people = $('people').value.split('\n')
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return s.length > 0; });
    var shifts = [];
    Array.prototype.forEach.call($('shifts').querySelectorAll('input[type=checkbox]'), function (cb) {
      if (cb.checked) shifts.push(cb.value);
    });
    return {
      people: people,
      days: parseDays($('days').value),
      start: parseDate($('startText').value),
      shifts: shifts,
      noDouble: $('noDouble').checked,
      fair: $('fair').checked
    };
  }

  function validate(s) {
    if (s.people.length === 0) return 'اكتب اسم واحد على الأقل في قائمة الفريق.';
    if (s.people.length > 60) return 'الحد الأقصى ٦٠ فرد في الجدول الواحد.';
    if (!s.days || s.days < 1 || s.days > 31) return 'عدد الأيام لازم يكون بين ١ و٣١.';
    if (s.start === null) return 'الصيغة مش مفهومة — اكتبه زي: ٢٥ ديسمبر ٢٠٢٦.';
    if (s.start === '!BAD') return 'التاريخ ده مش موجود في التقويم — راجع اليوم والشهر.';
    if (s.shifts.length === 0) return 'اختار وردية واحدة على الأقل.';
    if (s.noDouble && s.shifts.length > s.people.length) {
      return 'عدد الورديات أكتر من عدد الأفراد — إما زوّد أفراد أو شيل قاعدة «ورديتين في نفس اليوم».';
    }
    return '';
  }

  /* توزيع دوراني عادل: كل وردية في اليوم تاخد الشخص التالي، مع تخطي من عمل اليوم ده. */
  function build(s) {
    var rows = [];
    var used = {};            // counts per person (fairness)
    var cursor = 0;
    for (var d = 0; d < s.days; d++) {
      var busy = {};
      var row = {date: dateFor(s.start, d), shifts: []};
      for (var k = 0; k < s.shifts.length; k++) {
        var pick = null;
        for (var t = 0; t < s.people.length; t++) {
          var idx = (cursor + t) % s.people.length;
          var name = s.people[idx];
          if (s.noDouble && busy[name]) continue;
          if (s.fair) {
            /* اختار الأقل نصيبًا بين المرشحين المتاحين */
            var best = null, bestCount = Infinity, bestIdx = -1;
            for (var q = 0; q < s.people.length; q++) {
              var qi = (cursor + q) % s.people.length;
              var qn = s.people[qi];
              if (s.noDouble && busy[qn]) continue;
              var c = used[qn] || 0;
              if (c < bestCount) { bestCount = c; best = qn; bestIdx = qi; }
            }
            if (best) { pick = best; cursor = (bestIdx + 1) % s.people.length; }
          } else {
            pick = name;
            cursor = (idx + 1) % s.people.length;
          }
          break;
        }
        if (pick) {
          busy[pick] = true;
          used[pick] = (used[pick] || 0) + 1;
          row.shifts.push({shift: s.shifts[k], who: pick});
        } else {
          row.shifts.push({shift: s.shifts[k], who: ''});
        }
      }
      rows.push(row);
    }
    return {rows: rows, used: used};
  }

  function dateFor(startISO, offset) {
    if (!startISO) return null;
    var p = startISO.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    d.setUTCDate(d.getUTCDate() + offset);
    return d;
  }

  function label(d) {
    if (!d) return '';
    return AR_DAYS[d.getUTCDay()] + ' ' + ar(d.getUTCDate()) + ' ' + AR_MONTHS[d.getUTCMonth()];
  }

  var last = null;

  function render(s, out) {
    var head = $('head');
    head.innerHTML = '';
    var th0 = document.createElement('th');
    th0.textContent = 'اليوم';
    head.appendChild(th0);
    s.shifts.forEach(function (sh) {
      var th = document.createElement('th');
      th.textContent = sh;
      head.appendChild(th);
    });

    var body = $('body');
    body.innerHTML = '';
    out.rows.forEach(function (row, i) {
      var tr = document.createElement('tr');
      var td0 = document.createElement('td');
      td0.className = 'day';
      td0.textContent = label(row.date) || ('اليوم ' + ar(i + 1));
      tr.appendChild(td0);
      row.shifts.forEach(function (cell) {
        var td = document.createElement('td');
        if (cell.who) {
          td.textContent = cell.who;
        } else {
          td.className = 'empty';
          td.textContent = '—';
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });

    var counts = $('counts');
    counts.innerHTML = '';
    s.people.forEach(function (p) {
      var sp = document.createElement('span');
      sp.textContent = p + ': ' + ar(out.used[p] || 0);
      counts.appendChild(sp);
    });

    var total = out.rows.length * s.shifts.length;
    $('summary').textContent = ar(total) + ' وردية على ' + ar(s.people.length) + ' فرد في ' + ar(s.days) + ' يوم';
    $('out').hidden = false;
    $('print').disabled = false;
    $('csv').disabled = false;
    last = {s: s, out: out};
  }

  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { console.error(e); }
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !Array.isArray(s.people)) return null;
      return s;
    } catch (e) { console.error(e); return null; }
  }

  function applyState(s) {
    $('people').value = s.people.join('\n');
    $('days').value = ar(s.days);
    $('startText').value = fmtDate(s.start);
    Array.prototype.forEach.call($('shifts').querySelectorAll('input[type=checkbox]'), function (cb) {
      cb.checked = s.shifts.indexOf(cb.value) !== -1;
    });
    $('noDouble').checked = !!s.noDouble;
    $('fair').checked = !!s.fair;
  }

  function showErr(msg) {
    var e = $('err');
    if (!msg) { e.hidden = true; e.textContent = ''; return; }
    e.textContent = msg;
    e.hidden = false;
  }

  function generate() {
    var s = readForm();
    var bad = validate(s);
    if (bad) { showErr(bad); return; }
    showErr('');
    var out = build(s);
    render(s, out);
    save(s);
  }

  function csv() {
    if (!last) return;
    var lines = [];
    var header = ['اليوم'].concat(last.s.shifts);
    lines.push(header.map(quote).join(','));
    last.out.rows.forEach(function (row, i) {
      var cells = [label(row.date) || ('اليوم ' + (i + 1))];
      row.shifts.forEach(function (c) { cells.push(c.who || ''); });
      lines.push(cells.map(quote).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], {type: 'text/csv;charset=utf-8'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'nawba.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function quote(v) {
    var s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function init() {
    var saved = load();
    if (saved) { applyState(saved); }
    if (!$('startText').value) {
      var t = new Date();
      $('startText').value = ar(t.getDate()) + ' ' + AR_MONTHS[t.getMonth()] + ' ' + ar(t.getFullYear());
    }
    $('gen').addEventListener('click', generate);
    $('print').addEventListener('click', function () { window.print(); });
    $('csv').addEventListener('click', csv);
    $('theme').addEventListener('click', function () {
      var root = document.documentElement;
      var dark = root.getAttribute('data-theme') === 'dark' ||
        (!root.getAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.setAttribute('data-theme', dark ? 'light' : 'dark');
      try { localStorage.setItem('nawba-theme', dark ? 'light' : 'dark'); } catch (e) { console.error(e); }
    });
    try {
      var th = localStorage.getItem('nawba-theme');
      if (th) document.documentElement.setAttribute('data-theme', th);
    } catch (e) { console.error(e); }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.error(e); });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
