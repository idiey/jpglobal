/* The weight scale (#scale, farm-live/weight.html): the load-cell scale's newest
   reading on its own, large, standing on a drawn weighing platform.

   It has no endpoint and no data of its own. assets/farm-live.js shares every
   paint of the readings board above (the 'farmlive' event: new answers, the
   30-second freshness check, the language switch) and lends its formatters and
   its freshness rule (window.FarmLive), so the two sections never disagree and
   going live is still the board's one data-endpoint change. While this section
   is on screen the board keeps asking for answers, even if the board itself has
   scrolled away (FarmLive.watch).

   The reading is shown as the client asked (2026-10-05): the scale reports grams,
   the page shows kilograms to two decimals, and a reading below zero as 0 kg.
   It lands on the platform the first time it is seen and again whenever it
   changes; with reduced motion it is simply set. */
(function () {
  var d = document, w = window, F = w.FarmLive;
  var root = d.querySelector('[data-farm-weight]');
  if (!root || !F) return;

  var calm = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var T = {
    en: {
      live: 'Live', delayed: 'Delayed', awaiting: 'Awaiting data', demo: 'Demo data', down: 'Unavailable',
      liveNote: 'Current reading', delayedNote: 'Not updated recently', awaitingNote: 'No reading yet',
      demoNote: 'Sample reading, not live', downNote: 'The reading can’t be loaded right now',
      measured: 'Measured', tz: 'Malaysia time',
      note: 'Shown in kilograms; a reading below zero shows as 0\u00a0kg.',
      lost: 'Can’t reach the readings service; showing the last reading.',
      sr: 'Weight scale: {v}. {s}.',
      srDemo: 'Sample reading from {t}', srLive: 'Measured {t}', srDelayed: 'Delayed, measured {t}',
      srAwaiting: 'Awaiting data', srDown: 'The reading can’t be loaded right now'
    },
    ms: {
      live: 'Langsung', delayed: 'Tertangguh', awaiting: 'Menunggu data', demo: 'Data demo', down: 'Tidak tersedia',
      liveNote: 'Bacaan semasa', delayedNote: 'Tidak dikemas kini baru-baru ini', awaitingNote: 'Belum ada bacaan',
      demoNote: 'Bacaan contoh, bukan langsung', downNote: 'Bacaan tidak dapat dimuatkan buat masa ini',
      measured: 'Diukur', tz: 'Waktu Malaysia',
      note: 'Dipaparkan dalam kilogram; bacaan di bawah sifar dipaparkan sebagai 0\u00a0kg.',
      lost: 'Tidak dapat menghubungi perkhidmatan bacaan; memaparkan bacaan terakhir.',
      sr: 'Penimbang berat: {v}. {s}.',
      srDemo: 'Bacaan contoh dari {t}', srLive: 'Diukur {t}', srDelayed: 'Tertangguh, diukur {t}',
      srAwaiting: 'Menunggu data', srDown: 'Bacaan tidak dapat dimuatkan buat masa ini'
    }
  };
  function lang() { return w.LANG === 'ms' ? 'ms' : 'en'; }
  function t(key, vars) {
    var s = T[lang()][key] || T.en[key] || key;
    if (vars) for (var k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }

  var stage = root.querySelector('.fw-stage');
  var scale = root.querySelector('.fw-scale');
  var read = root.querySelector('.fw-read');
  var vEl = root.querySelector('.fw-v'), uEl = root.querySelector('.fw-u');
  var st = root.querySelector('.fw-st'), stB = st.querySelector('b'), stS = st.querySelector('span');
  var nameEl = root.querySelector('.fw-name'), whenEl = root.querySelector('.fw-when');
  var noteEl = root.querySelector('.fw-note'), sr = root.querySelector('.fw-sr');

  var shown;            /* the text on the platform, once there is one */
  var inView = false;

  function weightOf(data) {
    var found = null;
    (data.groups || []).forEach(function (g) {
      (g.sensors || []).forEach(function (s) { if (!found && (s.role === 'weight' || s.key === 'weight')) found = s; });
    });
    return found;
  }

  /* the figure takes the width it is given: a long reading steps down instead of
     running off a phone */
  function fit() {
    read.style.setProperty('--fw-k', '1');
    var room = scale.clientWidth * 0.94, need = read.scrollWidth;
    if (need > room && need > 0) read.style.setProperty('--fw-k', (room / need).toFixed(3));
  }

  function land() {
    if (calm.matches || !inView) return;
    root.classList.remove('fw-land');
    void root.offsetWidth;          /* restart the landing for a second change */
    root.classList.add('fw-land');
  }

  function setState(state, note) {
    root.setAttribute('data-s', state);
    st.setAttribute('data-s', state);
    stB.textContent = t(state);
    stS.textContent = note;
  }

  function paint() {
    var data = F.data();
    stage.removeAttribute('aria-busy');
    if (!data) {
      if (F.down()) {
        setState('down', t('downNote'));
        vEl.textContent = '—'; uEl.textContent = '';
        whenEl.textContent = ''; noteEl.textContent = '';
        sr.textContent = t('sr', { v: '—', s: t('srDown') });
        root.classList.add('fw-in');
      }
      return;
    }
    var s = weightOf(data);
    var state = s ? F.statusOf(s) : 'awaiting';
    if (state === 'fresh') state = 'live';
    var r = s ? F.kg(s.value) : null;
    var text = r ? r.text : '—', unit = r ? r.unit : '';

    setState(state, t(state + 'Note'));
    nameEl.textContent = data.farm && data.farm.name ? data.farm.name : '';

    var changed = shown !== text;
    vEl.textContent = text;
    uEl.textContent = unit;
    shown = text;
    fit();

    whenEl.textContent = '';
    if (s && s.measuredAt) {
      var tm = d.createElement('time');
      try { tm.setAttribute('datetime', new Date(s.measuredAt).toISOString()); } catch (e) {}
      tm.textContent = F.time(s.measuredAt, true);
      whenEl.appendChild(d.createTextNode(t('measured') + ' '));
      whenEl.appendChild(tm);
      whenEl.appendChild(d.createTextNode(' \u00b7\u00a0' + t('tz').replace(/ /g, '\u00a0')));
    }
    noteEl.textContent = F.lost() ? t('lost') : t('note');

    var when = s && s.measuredAt ? F.time(s.measuredAt, true) : '';
    var said = state === 'demo' ? t('srDemo', { t: when }) : state === 'live' ? t('srLive', { t: when })
      : state === 'delayed' ? t('srDelayed', { t: when }) : t('srAwaiting');
    sr.textContent = t('sr', { v: text + (unit ? ' ' + unit : ''), s: said });
    root.setAttribute('lang', lang());

    if (changed && r) land();
  }

  /* the first landing waits until the platform is actually in view */
  if (w.IntersectionObserver && !calm.matches) {
    var io = new IntersectionObserver(function (es) {
      var e = es[es.length - 1];
      if (!e.isIntersecting) return;
      inView = true;
      root.classList.add('fw-in');
      if (shown !== undefined && shown !== '—') land();
      io.disconnect();
    }, { threshold: 0.3 });
    io.observe(scale);
  } else {
    inView = true;
    root.classList.add('fw-in');
  }

  F.watch(root);
  d.addEventListener('farmlive', paint);
  if (F.data() || F.down()) paint();

  var rt = null;
  w.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { if (shown !== undefined) fit(); }, 150);
  });
})();
