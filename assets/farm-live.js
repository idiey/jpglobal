/* The farm readings section: "A living view of the farm".

   It reads one small JSON document from this site (api/farm-readings.php),
   which the server builds from readings a scheduled task collected. The page
   never talks to the farm API and never sees a credential; however many people
   have it open, the farm API is asked by one collector on one schedule.

   What the page promises, and how it keeps the promise honest:
   - "Live" means the measurements are recent, not that a request succeeded.
     The server judges each reading's age when it answers, and the page keeps
     judging between answers, so a reading turns Delayed on time even if the
     next answer never comes.
   - A reading that has gone stale keeps its value and says when it was taken.
     A sensor that has never reported shows a dash and "Awaiting data", never 0.
   - Nothing is drawn that the data does not support: no units that have not
     been confirmed, no fill in a tank without a confirmed scale, no compass
     until the direction's encoding is known. The one unit the client has
     confirmed is the weight scale's: it reports grams, shown here in
     kilograms, with a reading below zero shown as 0 kg (kg() below).

   One control: a button that shows every sensor's measurement time. Values that
   change fade in; a visitor who asked for less motion gets the swap alone.
   Text follows the site's language switch (window.LANG / onLangChange). */
(function () {
  var d = document, w = window;
  var root = d.querySelector('[data-farm-live]');
  if (!root || !w.fetch) return;

  var ENDPOINT = root.getAttribute('data-endpoint') || 'api/farm-readings.php';
  var TZ = 'Asia/Kuala_Lumpur';
  var calm = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  /* ------------------------------------------------------------- words */
  var T = {
    en: {
      farm: 'Farm', sensors: '{n} sensors in {g} groups',
      live: 'Live', partial: 'Partly live', delayed: 'Delayed', awaiting: 'Awaiting data', demo: 'Demo data',
      current: '{f} of {n} sensors current', allCurrent: 'All {n} sensors current', noneCurrent: 'No current readings',
      demoNote: 'Sample readings, not live', latest: 'Latest measurement', collected: 'Collected',
      tz: 'Malaysia time', measured: 'Measured {t}',
      srFresh: 'current, measured {t}', srDelayed: 'delayed, measured {t}', srAwaiting: 'awaiting data', srDemo: 'sample reading from {t}',
      show: 'Show every sensor\u2019s time', hide: 'Hide sensor times',
      lost: 'Can\u2019t reach the readings service. Showing what was last received; retrying.',
      down: 'Readings are unavailable right now.'
    },
    ms: {
      farm: 'Ladang', sensors: '{n} penderia dalam {g} kumpulan',
      live: 'Langsung', partial: 'Sebahagian langsung', delayed: 'Tertangguh', awaiting: 'Menunggu data', demo: 'Data demo',
      current: '{f} daripada {n} penderia terkini', allCurrent: 'Kesemua {n} penderia terkini', noneCurrent: 'Tiada bacaan terkini',
      demoNote: 'Bacaan contoh, bukan langsung', latest: 'Ukuran terkini', collected: 'Dikumpul',
      tz: 'Waktu Malaysia', measured: 'Diukur {t}',
      srFresh: 'terkini, diukur {t}', srDelayed: 'tertangguh, diukur {t}', srAwaiting: 'menunggu data', srDemo: 'bacaan contoh dari {t}',
      show: 'Tunjuk masa setiap penderia', hide: 'Sembunyi masa penderia',
      lost: 'Tidak dapat menghubungi perkhidmatan bacaan. Memaparkan data terakhir yang diterima; mencuba semula.',
      down: 'Bacaan tidak tersedia buat masa ini.'
    }
  };
  function lang() { return w.LANG === 'ms' ? 'ms' : 'en'; }
  function t(key, vars) {
    var s = (T[lang()][key] || T.en[key] || key);
    if (vars) for (var k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }
  function word(pair) {
    if (!pair) return '';
    if (typeof pair === 'string') return pair;
    return pair[lang()] || pair.en || '';
  }

  /* --------------------------------------------------------- formatting */
  var nf = {};
  function locale() { return lang() === 'ms' ? 'ms-MY' : 'en-MY'; }
  /* a reading as the sensor reported it: its own decimals, grouped digits, a
     real minus sign. "0.0" stays "0.0". */
  function fmtValue(v) {
    if (v === null || v === undefined || v === '') return '\u2014';
    var s = String(v).trim();
    var m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(s);
    var n = Number(s);
    if (!isFinite(n)) return s;
    var dec = m && m[3] ? m[3].length : 0;
    var key = locale() + dec;
    try {
      if (!nf[key]) nf[key] = new Intl.NumberFormat(locale(), { minimumFractionDigits: dec, maximumFractionDigits: dec });
      return (n < 0 ? '\u2212' : '') + nf[key].format(Math.abs(n));
    } catch (e) { return s; }
  }
  /* the weight scale reports grams; the client has it shown in kilograms to two
     decimals, and a reading below zero as 0 kg (2026-10-05): 1501 -> 1.50 kg.
     The rounding is done on the gram figure, so 1505 g is 1.51 kg, not 1.50. */
  function kg(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(String(v).trim());
    if (!isFinite(n)) return null;
    if (n <= 0) return { text: '0', unit: 'kg' };
    var key = locale() + 'kg';
    var k = Math.round(n / 10) / 100;
    try {
      if (!nf[key]) nf[key] = new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return { text: nf[key].format(k), unit: 'kg' };
    } catch (e) { return { text: k.toFixed(2), unit: 'kg' }; }
  }
  var df = {};
  function dayKey(ms) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); }
    catch (e) { return new Date(ms + 8 * 3600e3).toISOString().slice(0, 10); }
  }
  /* times are always Malaysia time; a date is added when it is not today there,
     and always for sample data, which could otherwise pass for today's */
  function fmtTime(ms, withSeconds) {
    if (!ms) return '';
    var other = (data && data.mode === 'demo') || dayKey(ms) !== dayKey(serverNow());
    var key = lang() + (withSeconds ? 's' : '') + (other ? 'd' : '');
    try {
      if (!df[key]) {
        var o = { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false };
        if (withSeconds) o.second = '2-digit';
        if (other) { o.day = 'numeric'; o.month = 'short'; }
        df[key] = new Intl.DateTimeFormat(lang() === 'ms' ? 'ms-MY' : 'en-GB', o);
      }
      return df[key].format(new Date(ms));
    } catch (e) {
      return new Date(ms + 8 * 3600e3).toISOString().slice(other ? 5 : 11, withSeconds ? 19 : 16).replace('T', ' ');
    }
  }

  /* ------------------------------------------------------------- icons */
  var SVG = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
  var ICON = {
    main: '<svg ' + SVG + '><ellipse cx="16" cy="7" rx="9" ry="3"/><path d="M7 7v17c0 1.7 4 3 9 3s9-1.3 9-3V7"/><path d="M7 15c0 1.7 4 3 9 3s9-1.3 9-3" opacity=".45"/></svg>',
    mixing: '<svg ' + SVG + '><ellipse cx="16" cy="8" rx="9" ry="3"/><path d="M7 8v16c0 1.7 4 3 9 3s9-1.3 9-3V8"/><path d="M16 3v16"/><path d="M11 19.5l5-1.5 5 1.5"/></svg>',
    injector: '<svg ' + SVG + '><rect x="10" y="4" width="12" height="14" rx="2"/><path d="M13 18v4h6v-4"/><path d="M16 22v4"/><path d="M13 9h6M13 13h6" opacity=".45"/><path d="M16 28.5v.5"/></svg>',
    scale: '<svg ' + SVG + '><path d="M5 25h22l-2.5-11h-17z"/><path d="M11 14a5 5 0 0 1 10 0"/><path d="M16 14l2-3"/></svg>',
    temp: '<svg ' + SVG + '><path d="M14 18.5V6a2 2 0 0 1 4 0v12.5a4.5 4.5 0 1 1-4 0z"/><path d="M16 11v10"/></svg>',
    humidity: '<svg ' + SVG + '><path d="M16 4c4 5.5 7 9.3 7 13a7 7 0 0 1-14 0c0-3.7 3-7.5 7-13z"/><path d="M12.5 18.5a3.5 3.5 0 0 0 3.5 3.5" opacity=".6"/></svg>',
    co2: '<svg ' + SVG + '><circle cx="16" cy="16" r="4"/><circle cx="6.5" cy="16" r="3"/><circle cx="25.5" cy="16" r="3"/><path d="M9.5 16H12M20 16h2.5"/></svg>',
    light: '<svg ' + SVG + '><circle cx="16" cy="16" r="5"/><path d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1"/></svg>',
    wind: '<svg ' + SVG + '><path d="M4 12h15a3.5 3.5 0 1 0-3.5-3.5"/><path d="M4 17h20a3.5 3.5 0 1 1-3.5 3.5"/><path d="M4 22h8"/></svg>',
    direction: '<svg ' + SVG + '><path d="M16 5v22"/><path d="M16 7l7 4-7 4"/><path d="M11 27h10"/></svg>',
    rain: '<svg ' + SVG + '><path d="M9 19a5 5 0 0 1 .8-9.9A7 7 0 0 1 23 11a4 4 0 0 1 .5 8H9z"/><path d="M11 23l-1 3M16 23l-1 3M21 23l-1 3"/></svg>',
    ozone: '<svg ' + SVG + '><circle cx="16" cy="9" r="3.5"/><circle cx="8.5" cy="22" r="3.5"/><circle cx="23.5" cy="22" r="3.5"/><path d="M14.2 12L10.3 19M17.8 12l3.9 7"/></svg>'
  };
  /* a tall tank for the water level group; the fill only appears when the
     sensor has a confirmed scale in the configuration */
  function tankSvg() {
    return '<svg class="fl-tank-g" viewBox="0 0 64 104" fill="none" aria-hidden="true" focusable="false">' +
      '<path class="fl-tank-cap" d="M26 6h12v6H26z"/>' +
      '<rect class="fl-tank-body" x="6" y="14" width="52" height="84" rx="10"/>' +
      '<rect class="fl-tank-fill" x="7.5" y="96.5" width="49" height="0" rx="8.5"/>' +
      '<path class="fl-tank-tick" d="M58 35h3M58 56h3M58 77h3"/></svg>';
  }

  function el(tag, cls, html) {
    var e = d.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  /* ------------------------------------------------------------- state */
  var data = null;          /* the last good payload */
  var recvAt = 0;           /* when it arrived, by this browser's clock */
  var lastTry = 0, failures = 0, lost = false;
  var built = false, showTimes = false;
  var nodes = {};           /* sensor id -> its elements */
  var lastAnnounced = '';

  function serverNow() {
    return data ? data.serverTime + (Date.now() - recvAt) : Date.now();
  }
  /* the same rule the server applies, re-applied as time passes */
  function statusOf(s) {
    if (s.value === null || s.value === undefined) return 'awaiting';
    if (data.mode === 'demo') return 'demo';
    return (serverNow() - s.measuredAt) <= data.freshForMs ? 'fresh' : 'delayed';
  }
  function summarise(list) {
    var n = list.length, f = 0, a = 0;
    list.forEach(function (s) { var st = statusOf(s); if (st === 'fresh') f++; else if (st === 'awaiting') a++; });
    var st = data.mode === 'demo' ? 'demo' : (!n || a === n ? 'awaiting' : f === n ? 'live' : f > 0 ? 'partial' : 'delayed');
    return { status: st, fresh: f, awaiting: a, total: n };
  }
  function allSensors() {
    var out = [];
    data.groups.forEach(function (g) { out = out.concat(g.sensors); });
    return out;
  }

  /* ------------------------------------------------------------- build */
  var bar = root.querySelector('.fl-bar');
  var msg = root.querySelector('.fl-msg');     /* spoken: overall state changes only */
  var note = root.querySelector('.fl-note');   /* shown: connection trouble */
  var grid = root.querySelector('.fl-grid');

  function sensorItem(s, cls, opts) {
    opts = opts || {};
    var li = el('li', 'fl-s ' + (cls || ''));
    li.setAttribute('data-id', s.id);
    if (s.key) li.setAttribute('data-key', s.key);   /* a readable hook for the stylesheet's colours */
    var html = '';
    if (opts.icon) html += '<span class="fl-ic">' + opts.icon + '</span>';
    if (opts.symbol) html += '<span class="fl-sym" aria-hidden="true">' + esc(opts.symbol) + '</span>';
    if (opts.tank) html += '<span class="fl-tank-w">' + tankSvg() + '</span>';
    html += '<span class="fl-l"></span>' +
            '<span class="fl-vw"><span class="fl-v"></span><span class="fl-u"></span></span>' +
            '<span class="fl-m" aria-hidden="true"></span><span class="fl-sr"></span>';
    li.innerHTML = html;
    nodes[s.id] = {
      li: li, s: s, l: li.querySelector('.fl-l'), v: li.querySelector('.fl-v'), u: li.querySelector('.fl-u'),
      m: li.querySelector('.fl-m'), sr: li.querySelector('.fl-sr'), fill: li.querySelector('.fl-tank-fill'),
      labelFn: opts.labelFn || function () { return word(s.label); }, shown: undefined
    };
    return li;
  }

  function panelHead(panel, g, i) {
    panel.setAttribute('aria-labelledby', 'fl-g-' + g.key);
    var head = el('header', 'fl-ph',
      '<span class="fl-no" aria-hidden="true">' + ('0' + (i + 1)).slice(-2) + '</span>' +
      '<h3 class="fl-pt" id="fl-g-' + esc(g.key) + '"></h3>' +
      '<span class="fl-gs"><i aria-hidden="true"></i><b></b></span>');
    panel.appendChild(head);
    panel.appendChild(el('p', 'fl-pm'));
  }

  var BUILD = {
    npk: function (panel, g) {
      var trio = el('ul', 'fl-trio'), aux = el('ul', 'fl-aux'), wt = el('ul', 'fl-wt');
      var order = { n: 0, p: 1, k: 2 }, nut = [];
      g.sensors.forEach(function (s) {
        if (s.role in order) nut[order[s.role]] = s;
        else if (s.role === 'weight') wt.appendChild(sensorItem(s, 'fl-weight', { icon: ICON.scale }));
        else aux.appendChild(sensorItem(s, 'fl-auxi'));
      });
      nut.forEach(function (s) { if (s) trio.appendChild(sensorItem(s, 'fl-nut', { symbol: s.symbol })); });
      panel.appendChild(trio);
      var foot = el('div', 'fl-npk-foot');
      foot.appendChild(aux); foot.appendChild(wt);
      panel.appendChild(foot);
    },
    tanks: function (panel, g) {
      var wrap = el('div', 'fl-stations'), loose = el('ul', 'fl-loose');
      var stations = data.stations || {}, measures = data.measures || {}, lists = {};
      Object.keys(stations).forEach(function (k) {
        var sec = el('section', 'fl-sta');
        sec.setAttribute('data-station', k);
        sec.innerHTML = '<div class="fl-sta-h"><span class="fl-ic">' + (ICON[k] || ICON.main) + '</span><h4></h4></div>';
        lists[k] = el('ul', 'fl-sta-r');
        sec.appendChild(lists[k]);
        wrap.appendChild(sec);
      });
      g.sensors.forEach(function (s) {
        if (s.station && lists[s.station]) {
          lists[s.station].appendChild(sensorItem(s, 'fl-row', {
            labelFn: function () { return word(measures[s.measure]) || word(s.label); }
          }));
        } else {
          loose.appendChild(sensorItem(s, 'fl-row fl-loose-i', { icon: ICON.temp }));
        }
      });
      panel.appendChild(wrap);
      if (loose.children.length) panel.appendChild(loose);
    },
    water: function (panel, g) {
      var ul = el('ul', 'fl-tanks');
      g.sensors.forEach(function (s) { ul.appendChild(sensorItem(s, 'fl-tank', { tank: true })); });
      panel.appendChild(ul);
    },
    weather: function (panel, g) {
      var lead = el('ul', 'fl-wx-lead'), rest = el('ul', 'fl-wx');
      g.sensors.forEach(function (s) {
        var item = sensorItem(s, s.role === 'lead' ? 'fl-wx-big' : 'fl-wx-i', { icon: ICON[s.icon] || ICON.light });
        (s.role === 'lead' ? lead : rest).appendChild(item);
      });
      panel.appendChild(lead);
      panel.appendChild(rest);
    }
  };

  function build() {
    nodes = {};
    grid.innerHTML = '';
    data.groups.forEach(function (g, i) {
      var panel = el('article', 'fl-panel');
      panel.setAttribute('data-group', g.key);
      panelHead(panel, g, i);
      (BUILD[g.key] || function (p, grp) {
        var ul = el('ul', 'fl-aux');
        grp.sensors.forEach(function (s) { ul.appendChild(sensorItem(s, 'fl-auxi')); });
        p.appendChild(ul);
      })(panel, g);
      grid.appendChild(panel);
    });
    bar.innerHTML =
      '<div class="fl-farm"><span class="fl-k"></span><b class="fl-name"></b><span class="fl-c"></span></div>' +
      '<div class="fl-live"><span class="fl-dot" aria-hidden="true"></span><span class="fl-lt"><b></b><span></span></span></div>' +
      '<div class="fl-when"><span class="fl-w1"></span><span class="fl-w2"></span></div>' +
      '<button class="fl-tog" type="button" aria-pressed="false"></button>';
    bar.querySelector('.fl-tog').addEventListener('click', function () {
      showTimes = !showTimes;
      this.setAttribute('aria-pressed', showTimes ? 'true' : 'false');
      root.classList.toggle('fl-times', showTimes);
      paint(false);
    });
    root.removeAttribute('aria-busy');
    built = true;
  }

  /* ------------------------------------------------------------- paint */
  var STATE_WORD = { live: 'live', partial: 'partial', delayed: 'delayed', awaiting: 'awaiting', demo: 'demo' };

  function paintSensor(n, animate) {
    var s = n.s, st = statusOf(s), unit = word(s.unit);
    var text = fmtValue(s.value);
    var w8 = s.role === 'weight' ? kg(s.value) : null;
    if (w8) { text = w8.text; unit = w8.unit; }
    n.l.textContent = n.labelFn();
    if (n.shown !== undefined && n.shown !== text && animate && !calm.matches) {
      n.v.classList.remove('is-new');
      void n.v.offsetWidth;          /* restart the fade for a second change */
      n.v.classList.add('is-new');
    }
    n.v.textContent = text;
    n.shown = text;
    n.u.textContent = s.value === null || s.value === undefined ? '' : (unit || '');
    n.li.setAttribute('data-st', st);
    var when = fmtTime(s.measuredAt, true);
    /* "Delayed - 12:05": the word and the time each stay whole when space is short */
    n.m.innerHTML = st === 'awaiting' ? esc(t('awaiting'))
      : st === 'delayed' ? '<span>' + esc(t('delayed')) + '</span> <span>\u00b7 ' + esc(fmtTime(s.measuredAt, false)) + '</span>'
      : esc(when);
    var full = word(s.label);
    n.sr.textContent = ' (' + (st === 'awaiting' ? t('srAwaiting') : st === 'delayed' ? t('srDelayed', { t: when })
      : st === 'demo' ? t('srDemo', { t: when }) : t('srFresh', { t: when })) + ')';
    if (n.l.textContent !== full) n.sr.textContent = ' \u2014 ' + full + n.sr.textContent;
    /* a tank fills only against a confirmed scale: {min, max} in the config */
    if (n.fill) {
      var f = s.fill, v = Number(s.value), p = 0;
      if (f && isFinite(f.min) && isFinite(f.max) && f.max > f.min && s.value !== null && isFinite(v)) {
        p = Math.max(0, Math.min(1, (v - f.min) / (f.max - f.min)));
      }
      n.fill.setAttribute('y', (96.5 - 81 * p).toFixed(1));
      n.fill.setAttribute('height', (81 * p).toFixed(1));
      n.li.classList.toggle('fl-has-fill', p > 0);
    }
  }

  function paint(animate) {
    if (!data) return;
    if (!built) build();
    var L = lang();
    Object.keys(nodes).forEach(function (id) { paintSensor(nodes[id], animate); });

    [].forEach.call(grid.querySelectorAll('.fl-panel'), function (panel, i) {
      var g = data.groups[i];
      var sum = summarise(g.sensors);
      panel.querySelector('.fl-pt').textContent = word(g.title);
      var gs = panel.querySelector('.fl-gs');
      gs.setAttribute('data-s', STATE_WORD[sum.status]);
      gs.querySelector('b').textContent = sum.status === 'partial'
        ? t('partial') + ' \u00b7 ' + sum.fresh + '/' + sum.total
        : t(sum.status);
      var latest = null;
      g.sensors.forEach(function (s) { if (s.measuredAt && (latest === null || s.measuredAt > latest)) latest = s.measuredAt; });
      panel.querySelector('.fl-pm').textContent = latest ? t('measured', { t: fmtTime(latest, true) }) : '';
      [].forEach.call(panel.querySelectorAll('.fl-sta'), function (sec) {
        var k = sec.getAttribute('data-station');
        sec.querySelector('h4').textContent = word((data.stations || {})[k]);
      });
      panel.removeAttribute('aria-busy');
    });

    var all = summarise(allSensors());
    var groups = data.groups.length;
    bar.querySelector('.fl-k').textContent = t('farm');
    bar.querySelector('.fl-name').textContent = data.farm && data.farm.name ? data.farm.name : '';
    bar.querySelector('.fl-c').textContent = t('sensors', { n: all.total, g: groups });
    var live = bar.querySelector('.fl-live');
    live.setAttribute('data-s', STATE_WORD[all.status]);
    live.querySelector('b').textContent = t(all.status);
    live.querySelector('.fl-lt span').textContent =
      all.status === 'demo' ? t('demoNote')
      : all.fresh === all.total ? t('allCurrent', { n: all.total })
      : all.fresh === 0 ? t('noneCurrent')
      : t('current', { f: all.fresh, n: all.total });
    var latestAll = null;
    allSensors().forEach(function (s) { if (s.measuredAt && (latestAll === null || s.measuredAt > latestAll)) latestAll = s.measuredAt; });
    bar.querySelector('.fl-w1').innerHTML = latestAll
      ? esc(t('latest')) + ' <time>' + esc(fmtTime(latestAll, true)) + '</time>' : '';
    var col = data.collection && data.collection.lastSuccessAt;
    bar.querySelector('.fl-w2').innerHTML = (col && data.mode !== 'demo'
      ? esc(t('collected')) + ' <time>' + esc(fmtTime(col, true)) + '</time> \u00b7 ' : '') + esc(t('tz'));
    var tog = bar.querySelector('.fl-tog');
    tog.textContent = showTimes ? t('hide') : t('show');

    root.setAttribute('data-s', STATE_WORD[all.status]);
    root.classList.toggle('fl-lost', lost);
    note.textContent = lost ? t('lost') : '';
    /* the live region speaks only when the overall state changes, not every minute,
       and not at all for the first paint */
    var say = t(all.status) + (lost ? '. ' + t('lost') : '');
    if (say !== lastAnnounced) {
      if (lastAnnounced) msg.textContent = say;
      lastAnnounced = say;
    }
    root.setAttribute('lang', L);
    share('paint');
  }

  function paintDown() {
    root.removeAttribute('aria-busy');
    root.setAttribute('data-s', 'down');
    note.textContent = t('down');
    msg.textContent = t('down');
    share('down');
  }

  /* ------------------------------------------------------------- the weight scale
     farm-live/weight.html (#scale) shows the scale's reading on its own, under this
     board. It has no endpoint of its own: assets/farm-weight.js paints from what
     this board received, after every paint here (new answers, the 30-second
     freshness check, the language switch), so the two never disagree and going
     live stays one data-endpoint change. */
  function share(kind) {
    var ev;
    try { ev = new CustomEvent('farmlive', { detail: { kind: kind } }); }
    catch (e) { ev = d.createEvent('CustomEvent'); ev.initCustomEvent('farmlive', false, false, { kind: kind }); }
    d.dispatchEvent(ev);
  }

  /* ------------------------------------------------------------- fetch */
  var timer = null, inflight = false, visible = false, shape = '';

  /* the sensor map can change on the server; the panels are rebuilt if it does */
  function shapeOf(j) {
    return j.groups.map(function (g) {
      return g.key + ':' + g.sensors.map(function (s) { return s.id; }).join(',');
    }).join('|');
  }

  function load() {
    if (inflight) return;
    inflight = true;
    clearTimeout(timer); timer = null;
    lastTry = Date.now();
    var ctl = w.AbortController ? new AbortController() : null;
    var guard = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
    fetch(ENDPOINT, { headers: { Accept: 'application/json' }, credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (j) {
        clearTimeout(guard);
        if (!j || j.schema !== 1 || !Array.isArray(j.groups) || typeof j.serverTime !== 'number') throw new Error('bad payload');
        var first = !data, sh = shapeOf(j);
        data = j; recvAt = Date.now(); failures = 0; lost = false;
        if (sh !== shape) { built = false; shape = sh; }
        else allSensors().forEach(function (s) { if (nodes[s.id]) nodes[s.id].s = s; });
        paint(!first && built);
        inflight = false;
        schedule(j.pollMs || 60000);
      })
      ['catch'](function () {
        clearTimeout(guard);
        inflight = false;
        failures++;
        if (data) { lost = true; paint(false); } else paintDown();
        schedule(Math.min(30000 * Math.pow(2, failures - 1), 300000));
      });
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      if (visible && d.visibilityState !== 'hidden') load();
      /* otherwise wait: wake() picks it up when the section or the tab returns */
    }, ms);
  }

  /* between answers, keep judging freshness against the clock */
  setInterval(function () { if (data && visible) paint(false); }, 30000);

  function wake() {
    if (!visible || d.visibilityState === 'hidden' || inflight) return;
    var due = data ? (data.pollMs || 60000) : 0;
    if (timer === null || Date.now() - lastTry > due) load();
  }
  /* the board asks while it, or the weight scale under it, is near the screen */
  var seen = [];
  function watch(el) {
    var i = seen.length;
    seen.push(false);
    if (!w.IntersectionObserver) { seen[i] = true; visible = true; wake(); return; }
    new IntersectionObserver(function (es) {
      seen[i] = es[es.length - 1].isIntersecting;
      visible = seen.indexOf(true) > -1;
      if (visible) wake();
    }, { rootMargin: '600px 0px' }).observe(el);
  }
  watch(root);
  d.addEventListener('visibilitychange', wake);

  w.FarmLive = {
    data: function () { return data; },
    lost: function () { return lost; },
    down: function () { return !data && root.getAttribute('data-s') === 'down'; },
    statusOf: function (s) { return data ? statusOf(s) : 'awaiting'; },
    value: fmtValue, kg: kg, time: fmtTime, word: word, watch: watch
  };

  root.setAttribute('aria-busy', 'true');

  var prevLang = w.onLangChange;
  w.onLangChange = function (l) {
    if (prevLang) prevLang(l);
    nf = {}; df = {};
    if (data) paint(false); else if (root.getAttribute('data-s') === 'down') note.textContent = t('down');
  };
})();
