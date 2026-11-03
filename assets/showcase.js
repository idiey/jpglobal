/* The product showcase: three objects on a turntable, turned by the scrollbar.

   The section is three viewports tall and the stage is sticky inside it, so the
   page scrolls normally the whole way through. Nothing is captured, nothing is
   eased against the reader's input, and flicking past just spins the carousel by
   on the way. That was the requirement worth protecting: a scroll-jacked section
   is the fastest way to make a site feel broken on a trackpad.

   Positions come from one angle. Each product sits at its own third of a circle,
   the scroll adds to that angle, and x / z / scale / opacity all fall out of the
   sine and cosine of it. That is why the objects swap places smoothly rather than
   crossfading between three fixed arrangements: there are no states in here, only
   an angle, and the three "states" in the brief are simply where it happens to be
   at a third and two thirds of the way through.

   The angle is smoothed towards its target rather than followed exactly, which is
   what makes it feel like turning something heavy instead of dragging a slider. */
(function () {
  var d = document;
  /* There is more than one turntable on the home page now — the products and
     the services — so the whole thing is built per section rather than once
     against an id. Each keeps its own angle, its own caption and its own
     listeners; nothing is shared but the code. */
  [].slice.call(d.querySelectorAll('.showsec')).forEach(build);

  function build(sec) {
  var head  = sec.querySelector('.showhead');
  var stage = sec.querySelector('.showstage');
  var orbit = sec.querySelector('.showorbit');
  var items = [].slice.call(sec.querySelectorAll('.showitem'));
  var cap   = sec.querySelector('.showcap');
  var count = sec.querySelector('.showcount');
  var dots  = [].slice.call(sec.querySelectorAll('.showdots span'));
  if (!stage || !orbit || items.length < 2) return;

  var N = items.length;
  var TAU = Math.PI * 2;
  var calm = matchMedia('(prefers-reduced-motion: reduce)');
  var clamp = window.clampN;

  var RADIUS = 300;   /* px the objects stand out from the centre of the turntable */
  var DEPTH  = 340;   /* px they travel toward and away from the reader */
  var LIFT   = 26;    /* px the back objects rise, so they read as further off */

  /* On a phone a 300px radius put the side objects past both edges of a 390px
     screen, and between two products the middle of the stage stood empty with half
     an object at each edge. So a narrow screen gets a turntable sized to it, and
     the turn settles on each product rather than sweeping evenly past it. */
  var narrowQ = matchMedia('(max-width:760px)');
  function size() {
    if (narrowQ.matches) {
      RADIUS = Math.min(300, Math.round(window.innerWidth * 0.36));
      DEPTH = 220; LIFT = 18;
    } else {
      RADIUS = 300; DEPTH = 340; LIFT = 26;
    }
  }
  size();
  /* the scroll's share of the turn: even on a wide screen; on a narrow one it holds
     each product for the outer thirds of its stretch and turns in the middle */
  function turn(p) {
    if (!narrowQ.matches || N < 2) return p;
    var x = p * (N - 1), k = Math.min(N - 2, Math.floor(x)), f = x - k;
    var t = clamp((f - 0.3) / 0.4, 0, 1);
    return (k + t * t * (3 - 2 * t)) / (N - 1);
  }

  /* copy the per-product wording out of the markup, so the caption has one source */
  var COPY = items.map(function (a) {
    return {
      href: a.getAttribute('href'),
      tag:  a.dataset.tag  || '',
      name: a.dataset.name || '',
      desc: a.dataset.desc || '',
      ms:   { tag: a.dataset.tagMs || '', name: a.dataset.nameMs || '', desc: a.dataset.descMs || '' }
    };
  });

  var angle = 0, target = 0, raf = null, shown = -1, onScreen = false;
  var px = 0, py = 0, tpx = 0, tpy = 0;      /* pointer parallax */

  /* Progress is measured across the stage's pinned travel, not the whole section.
     The heading scrolls past first, and counting that stretch would spend a third
     of the turn before the objects were even centred.

     The head's height is taken from the head, not from stage.offsetTop: once a
     sticky element is stuck, offsetTop reports where it is stuck, not where it
     was laid out. Reading it fed the stage's own stuck offset back into the sum
     and collapsed the span to zero, which made progress infinite and froze the
     turntable on the first product. */
  function headHeight() {
    var pad = parseFloat(getComputedStyle(sec).paddingTop) || 0;
    return pad + (head ? head.offsetHeight : 0);
  }

  function progress() {
    var r = sec.getBoundingClientRect();
    var headH = headHeight();
    var span = sec.offsetHeight - headH - stage.offsetHeight;
    return span > 0 ? clamp((-r.top - headH) / span, 0, 1) : 0;
  }

  function place() {
    for (var i = 0; i < N; i++) {
      var a = angle + (i / N) * TAU;
      var s = Math.sin(a), c = Math.cos(a);
      var near = (c + 1) / 2;                     /* 1 at the front, 0 at the back */
      var it = items[i];
      it.style.setProperty('--x', (s * RADIUS + px * (18 + near * 26)).toFixed(1) + 'px');
      it.style.setProperty('--y', ((1 - near) * -LIFT + py * (8 + near * 10)).toFixed(1) + 'px');
      it.style.setProperty('--z', ((c - 1) * DEPTH * 0.5).toFixed(1) + 'px');
      it.style.setProperty('--ry', (-s * 22).toFixed(1) + 'deg');
      it.style.setProperty('--s', (0.62 + near * 0.38).toFixed(3));
      it.style.setProperty('--o', (0.30 + near * 0.70).toFixed(3));
      it.style.setProperty('--near', near.toFixed(3));
      it.style.setProperty('--zi', String(10 + Math.round(near * 10)));
      /* only the object in front should take the click */
      it.style.pointerEvents = near > 0.72 ? 'auto' : 'none';
    }
    front();
  }


  /* site.js translates by swapping innerHTML against a cached English original.
     The caption's text changes as the turntable turns, so the cache has to be
     rewritten with it, and the visible string chosen for whichever language is
     currently on. Calling applyLang here instead would re-read a stale cache. */
  function setText(el, en, ms) {
    if (!el) return;
    el.setAttribute('data-ms', ms || '');
    el.__en = en;
    el.innerHTML = (window.LANG === 'ms' && ms) ? ms : en;
  }

  function writeCap() {
    if (!cap || shown < 0) return;
    var m = COPY[shown];
    setText(cap.querySelector('.tag'), m.tag, m.ms.tag);
    setText(cap.querySelector('h3'),   m.name, m.ms.name);
    setText(cap.querySelector('p'),    m.desc, m.ms.desc);
    cap.querySelector('a').setAttribute('href', m.href);
  }

  function front() {
    /* whichever product is nearest the reader owns the caption */
    var best = 0, bestC = -2;
    for (var i = 0; i < N; i++) {
      var c = Math.cos(angle + (i / N) * TAU);
      if (c > bestC) { bestC = c; best = i; }
    }
    if (best === shown) return;
    shown = best;

    if (cap) {
      cap.classList.add('swap');
      setTimeout(function () { writeCap(); cap.classList.remove('swap'); }, 180);
    }
    if (count) count.innerHTML = '<b>0' + (shown + 1) + '</b> / 0' + N;
    dots.forEach(function (dt, i) { dt.classList.toggle('on', i === shown); });
  }

  function tick() {
    raf = null;
    /* ease toward the scroll's angle and the pointer's offset together */
    angle += (target - angle) * 0.12;
    px += (tpx - px) * 0.08;
    py += (tpy - py) * 0.08;
    place();
    if (Math.abs(target - angle) > 0.0006 ||
        Math.abs(tpx - px) > 0.002 || Math.abs(tpy - py) > 0.002) {
      raf = requestAnimationFrame(tick);
    }
  }
  function wake() { if (raf === null && onScreen) raf = requestAnimationFrame(tick); }

  /* A full turn was wrong twice over. Item i sits at angle a + i/N of a circle,
     so it is at the front when a is MINUS i/N of one - the angle has to run
     backwards for the products to arrive in document order, otherwise they front
     as 1, 3, 2. And a whole turn returns to the first product at the end, which
     put two of them level at the halfway mark with no clear hero. Sweeping
     (N-1)/N of a turn instead lands one product at the front at each end and
     each one in between: 01 at the start, 02 in the middle, 03 at the finish. */
  var SWEEP = TAU * (N - 1) / N;

  function onScroll() {
    target = -turn(progress()) * SWEEP;
    wake();
  }
  function onPointer(e) {
    var r = sec.getBoundingClientRect();
    tpx = clamp((e.clientX - r.width / 2) / (r.width / 2), -1, 1);
    tpy = clamp((e.clientY - r.top - r.height / 2) / (r.height / 2), -1, 1);
    wake();
  }
  function onLeave() { tpx = tpy = 0; wake(); }

  /* touch: a horizontal drag nudges the turntable, vertical is left to the page */
  var t0x = 0, t0y = 0, tAngle = 0, swiping = false;
  function tStart(e) {
    var t = e.touches[0];
    t0x = t.clientX; t0y = t.clientY; tAngle = target; swiping = false;
  }
  function tMove(e) {
    var t = e.touches[0], dx = t.clientX - t0x, dy = t.clientY - t0y;
    if (!swiping && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) swiping = true;
    if (!swiping) return;                 /* a vertical drag stays a page scroll */
    e.preventDefault();
    target = tAngle - (dx / window.innerWidth) * SWEEP;
    wake();
  }

  var io = new IntersectionObserver(function (es) {
    onScreen = es[0].isIntersecting;
    if (onScreen) { onScroll(); } else if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
  }, { rootMargin: '100px' });

  var bound = false;
  function enable() {
    if (bound) return; bound = true;
    io.observe(sec);
    window.addEventListener('scroll', onScroll, { passive: true });
    sec.addEventListener('pointermove', onPointer);
    sec.addEventListener('pointerleave', onLeave);
    sec.addEventListener('touchstart', tStart, { passive: true });
    sec.addEventListener('touchmove', tMove, { passive: false });
    angle = target = -turn(progress()) * SWEEP;
    place();
  }
  function disable() {
    if (!bound) return; bound = false;
    io.unobserve(sec);
    window.removeEventListener('scroll', onScroll);
    sec.removeEventListener('pointermove', onPointer);
    sec.removeEventListener('pointerleave', onLeave);
    sec.removeEventListener('touchstart', tStart);
    sec.removeEventListener('touchmove', tMove);
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    items.forEach(function (it) {
      ['--x','--y','--z','--ry','--s','--o','--near','--zi'].forEach(function (p) {
        it.style.removeProperty(p);
      });
      it.style.pointerEvents = '';
    });
  }

  var prevLangHook = window.onLangChange;
  window.onLangChange = function (l) {
    if (prevLangHook) prevLangHook(l);
    writeCap();
  };

  function apply() { if (calm.matches) disable(); else enable(); }
  calm.addEventListener('change', apply);
  window.addEventListener('resize', function () { size(); if (!calm.matches) { onScroll(); place(); } });
  apply();
  }
})();
