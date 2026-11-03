/* Farm Pulse, live: the Telegram bot preview (#jp-farm-pulse) shows the farm's latest
   readings instead of the screenshots captured on 22 September 2026.

   It goes through the component's own documented hook,
   window.JPiOTFarmPulse.setDataProvider (telegram-integration-notes.md), so the bot's
   menus, layout and buttons are exactly the supplied ones. Its readings come from
   api/farm-readings.php, the same small JSON the readings board uses, which this
   server builds from what its scheduled task collected. The page never talks to the
   farm API and never sees a credential.

   What a reading shows, and why:
   - Current Value: the sensor's latest value, in the unit and with at least the
     decimals the real bot shows for it (from the supplied screenshots). The weight
     scale reports grams; as on the board, it is shown in kilograms to two decimals,
     with a reading below zero as 0 (the client's rule, 2026-10-05).
   - Status: how current the reading is (Live reading, Delayed reading, Awaiting
     data), never a judgement of the value. The bot's own judgements ("Too alkaline",
     "Very low nitrogen") come from rules this website does not have, so captured
     judgements are never put next to live values.
   - Suggestion: the bot's own general line, for the same reason.
   - Updated: when the sensor measured it, in Malaysia time, written as the bot does.

   Only pages whose bot carries the supplied JP Demo catalogue load this file. If it
   meets any other catalogue (the aquaculture and poultry pages carry their own), or
   an older copy of the component without setText, it leaves the bot alone.
   Kept ASCII: other characters are written as \u escapes. */
(function () {
  'use strict';
  var w = window, d = document;
  var bot = w.JPiOTFarmPulse, root = d.getElementById('jp-farm-pulse');
  if (!bot || !bot.setText || !root || !w.fetch) return;
  var me = d.currentScript;
  var ENDPOINT = (me && me.getAttribute('data-endpoint')) || 'api/farm-readings.php';
  var MAX_AGE = 30000;   /* a copy younger than this is used without asking again */

  /* catalogue system -> sensor -> [monitor id, the bot's unit, the bot's decimals] */
  var DEG = '\u00b0', US = '\u03bcS/cm';
  var MAP = {
    chemistry: { ph1: [10001, 'pH', 2], temp1: [10002, DEG + 'C', 1], ph2: [10003, 'pH', 2], temp2: [10004, DEG + 'C', 1],
                 ph3: [10005, 'pH', 2], temp3: [10006, DEG + 'C', 2], ec1: [10007, US, 2], ec2: [10008, US, 2] },
    water: { main: [20001, 'L', 2], mixing: [20002, 'L', 2], ab: [20003, '', 2] },
    pressure: { 'plot-a': [30001, 'PSI', 2], 'plot-b': [30002, 'PSI', 2] },
    npk: { moisture: [50001, '%', 1], ph: [50002, 'pH', 2], ec: [50003, US, 2], temperature: [50004, DEG + 'C', 1],
           potassium: [50005, 'ppm', 0], nitrogen: [50006, 'ppm', 0], phosphorus: [50007, 'ppm', 2] },
    meter: { voltage: [60001, '', 2], current: [60002, '', 2] },
    weight: { weight: [70001, 'Kg', 2] },
    weather: { co2: [40001, 'ppm', 2], temperature: [40002, DEG + 'C', 1], humidity: [40003, '', 2], light: [40004, '', 2],
               wind: [40005, 'm/s', 2], direction: [40006, DEG, 2], rain: [40007, 'mm', 2], ozone: [40008, '', 2] }
  };

  /* the supplied catalogue, and nothing else: every sensor known, 31 in all */
  var n = 0, known = true;
  bot.getSensorCatalog().forEach(function (s) {
    s.sensors.forEach(function (r) { n++; if (!(MAP[s.id] && MAP[s.id][r.id])) known = false; });
  });
  if (!known || n !== 31) return;

  var GENERAL = 'Monitor readings regularly and adjust farm practices as needed.';
  var DASH = '\u2014';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ------------------------------------------------------------ formatting */
  function myt(ms) { return new Date(ms + 8 * 3600e3); }   /* Malaysia keeps no summer time */
  function stamp(ms) { return myt(ms).toISOString().slice(0, 19).replace('T', ' '); }
  function day(ms) { var t = myt(ms); return t.getUTCDate() + ' ' + MONTHS[t.getUTCMonth()] + ' ' + t.getUTCFullYear(); }
  /* the value as reported, with at least the bot's decimals: 8.0 -> 8.00 for pH */
  function fixed(v, dp) {
    var s = String(v).trim(), x = Number(s), m = /\.(\d+)$/.exec(s);
    if (s === '' || !isFinite(x)) return s;
    return x.toFixed(Math.max(dp, m ? m[1].length : 0));
  }
  /* grams -> kilograms, two decimals, below zero as 0; rounded on the gram figure */
  function kg(v) {
    var x = Number(String(v).trim());
    if (!isFinite(x)) return String(v);
    return x <= 0 ? '0.00' : (Math.round(x / 10) / 100).toFixed(2);
  }

  /* ------------------------------------------------------------ readings */
  function sensorsOf(p) {
    var all = {};
    (p.groups || []).forEach(function (g) { (g.sensors || []).forEach(function (s) { all[s.id] = s; }); });
    (p.extra || []).forEach(function (s) { all[s.id] = s; });
    return all;
  }
  /* one reading for the bot; p is a payload, at when this browser received it */
  function readingFor(p, at, systemId, sensorId) {
    var m = MAP[systemId] && MAP[systemId][sensorId];
    var s = m && p ? sensorsOf(p)[m[0]] : null;
    if (!p) {
      return { value: DASH, unit: '', status: 'Reading unavailable right now', suggestion: 'Please try again shortly.',
               updated: DASH, tone: 'neutral' };
    }
    if (!s || s.value === null || s.value === undefined || !s.measuredAt) {
      return { value: DASH, unit: '', status: 'Awaiting data', suggestion: 'This sensor has not reported yet.',
               updated: DASH, tone: 'neutral' };
    }
    var now = p.serverTime + (Date.now() - at);
    var st = p.mode === 'demo' ? 'demo' : now - s.measuredAt <= p.freshForMs ? 'fresh' : 'delayed';
    return {
      value: systemId === 'weight' ? kg(s.value) : fixed(s.value, m[2]),
      unit: m[1],
      status: st === 'fresh' ? 'Live reading' : st === 'delayed' ? 'Delayed reading' : 'Sample reading',
      suggestion: GENERAL,
      updated: stamp(s.measuredAt),
      tone: st === 'fresh' ? 'green' : st === 'delayed' ? 'amber' : 'neutral'
    };
  }

  /* ------------------------------------------------------------ the data */
  var data = null, recvAt = 0, inflight = null;

  function load() {
    if (inflight) return inflight;
    var ctl = w.AbortController ? new AbortController() : null;
    var guard = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
    inflight = fetch(ENDPOINT, { headers: { Accept: 'application/json' }, credentials: 'same-origin', signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        if (!j || j.schema !== 1 || !Array.isArray(j.groups) || typeof j.serverTime !== 'number') throw new Error('bad payload');
        data = j; recvAt = Date.now();
      })
      ['catch'](function () { /* keep whatever was received before */ })
      .then(function () { clearTimeout(guard); inflight = null; label(); });
    return inflight;
  }
  /* the freshest copy available: asks again when the one held is older than MAX_AGE */
  function latest() {
    return data && Date.now() - recvAt < MAX_AGE ? Promise.resolve() : load();
  }
  /* settles as soon as the visitor leaves the reading (the component aborts) */
  function untilAbort(promise, signal) {
    if (!signal) return promise;
    return new Promise(function (resolve, reject) {
      var fail = function () { var e = new Error('aborted'); e.name = 'AbortError'; reject(e); };
      if (signal.aborted) { fail(); return; }
      signal.addEventListener('abort', fail);
      promise.then(resolve, reject);
    });
  }

  /* ------------------------------------------------------------ the bot's words */
  function label() {
    var t = {};
    if (!data) {
      t.apiReady = t.apiLive = 'Farm data unavailable';
      t.date = '';
    } else {
      var all = sensorsOf(data), now = data.serverTime + (Date.now() - recvAt), fresh = 0, any = 0, newest = 0;
      Object.keys(all).forEach(function (k) {
        var s = all[k];
        if (s.value === null || s.value === undefined || !s.measuredAt) return;
        any++;
        if (now - s.measuredAt <= data.freshForMs) fresh++;
        if (s.measuredAt > newest) newest = s.measuredAt;
      });
      t.apiReady = t.apiLive = data.mode === 'demo' ? 'Sample farm data' : fresh ? 'Live farm data' : any ? 'Delayed farm data' : 'Awaiting farm data';
      t.date = newest ? day(newest) : '';
      var mins = data.collection && data.collection.intervalS ? Math.round(data.collection.intervalS / 60) : 0;
      t.mainNote = 'Readings come from our demonstration farm' + (mins ? ', collected every ' + (mins === 1 ? 'minute' : mins + ' minutes') : '') + '.';
    }
    bot.setText(t);
  }

  bot.setText({
    welcome: 'Explore the Farm Pulse bot. Tap Start to browse the systems and the farm\u2019s latest sensor readings.',
    mainNote: 'Readings come from our demonstration farm.',
    apiReady: 'Live farm data', apiLive: 'Live farm data', apiDate: 'Source timestamp below', date: '',
    apiBrowse: 'Live farm data \u00b7 Select a sensor for its latest reading.',
    apiUpdated: 'Showing the latest reading received.'
  });
  bot.setDataProvider(function (a) {
    return untilAbort(latest(), a.signal).then(function () {
      return readingFor(data, recvAt, a.systemId, a.sensorId);
    });
  });
  /* setDataProvider opens the main menu; a page load starts on the Start screen */
  bot.reset();

  /* ask as the section approaches, so the first reading opens without a wait; while it is
     near the screen and the tab is visible, keep the copy (and the status bar) current, once a
     minute, as the board does. Elsewhere the status bar only goes on judging what it has. */
  var near = false;
  function wake() { if (near && d.visibilityState !== 'hidden') latest(); }
  if (w.IntersectionObserver) {
    new IntersectionObserver(function (es) {
      near = es[es.length - 1].isIntersecting;
      wake();
    }, { rootMargin: '800px 0px' }).observe(root);
  } else {
    near = true;
    load();
  }
  d.addEventListener('visibilitychange', wake);
  setInterval(function () { if (near && d.visibilityState !== 'hidden') latest(); else if (data) label(); }, 60000);

  /* for the page checks (farm-pulse/check-live.js): the same rules, on any payload */
  w.JPiOTFarmPulseLive = { readingFor: readingFor, map: MAP, endpoint: ENDPOINT };
})();
