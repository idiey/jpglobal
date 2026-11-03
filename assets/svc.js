/* ==========================================================================
   svc.js — behaviour for the service pages.

   Everything here obeys the same three rules as the rest of the site:

   1. The scroll is never captured. Sections are tall and their stages are
      sticky, so a flick of the trackpad runs the story past at the reader's
      speed and carries straight on to the next section. Nothing waits for an
      animation to finish.
   2. Work is done only for what is on screen, and only while the tab is in
      front. Off-screen sections cost nothing.
   3. With prefers-reduced-motion set, none of it starts. The CSS unpins every
      stage and reveals every step, and the code below simply returns.
   ========================================================================== */
(function () {
  'use strict';

  var d = document;
  var E = window.Eng3D;
  var clamp = window.clampN;
  var calm = matchMedia('(prefers-reduced-motion: reduce)');
  var still = calm.matches;

  /* The caption sits beside the drawing on a wide screen and underneath it on a
     narrow one, so on a narrow one the drawing is given the band above the caption
     to live in. Everything below reads this through frameFor(). */
  /* the frames where the caption sits under the drawing rather than beside it:
     a narrow screen, and a phone held sideways, which is wide but very short */
  var narrowQ = matchMedia('(max-width:820px), (max-height:560px) and (pointer:coarse)');
  function navH() {
    var v = parseFloat(getComputedStyle(d.documentElement).getPropertyValue('--nav-h'));
    return v > 0 ? v : 84;
  }
  /* the free band inside a pinned frame: under the bar, above the caption and the
     corner readout. The tallest caption sets it, so it does not shift per step. */
  function freeBand(pin, blockers) {
    var pr = pin.getBoundingClientRect();
    if (!(pr.height > 200)) return null;
    var top = Math.min(pr.height * 0.3, navH() + 14);
    var bottom = pr.height - 12;
    for (var i = 0; i < blockers.length; i++) {
      var b = blockers[i];
      if (!b || !b.offsetHeight) continue;
      var r = b.getBoundingClientRect();
      var y = r.top - pr.top - 12;
      if (y < bottom) bottom = y;
    }
    return { top: top, bottom: Math.max(top + 180, bottom) };
  }
  /* run again when the frame itself changes shape: a rotation, a resize, and the
     address bar sliding away on a phone, which changes the height but not the width */
  function onFrameChange(fn) {
    window.addEventListener('resize', fn);
    window.addEventListener('orientationchange', fn);
    if (narrowQ.addEventListener) narrowQ.addEventListener('change', fn);
    else if (narrowQ.addListener) narrowQ.addListener(fn);
  }

  /* readers who scroll get one shared listener, not one per widget */
  var listeners = [];
  function onScroll(fn) { listeners.push(fn); }
  var ticking = false;
  function pump() {
    ticking = false;
    for (var i = 0; i < listeners.length; i++) listeners[i]();
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(pump); }
  }, { passive: true });
  window.addEventListener('resize', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(pump); }
  });

  /* -------------------------------------------------------------- card tilt
     The four service cards on the landing page lean toward the pointer. Only
     where there is a pointer: on a touch screen the CSS already shows the
     detail outright, because a card that only opens on hover is a card a phone
     can never open. */
  (function () {
    var cards = [].slice.call(d.querySelectorAll('.svcard'));
    if (!cards.length || still || !matchMedia('(hover:hover)').matches) return;
    cards.forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--tx', ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3));
        card.style.setProperty('--ty', ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3));
      });
      card.addEventListener('pointerleave', function () {
        card.style.setProperty('--tx', 0);
        card.style.setProperty('--ty', 0);
      });
    });
  })();

  /* ------------------------------------------------------------- parallax
     Anything carrying --f is handed how far it has travelled through the
     viewport, from -1 below to 1 above. The CSS decides what to do with it, so
     one listener drives every photograph, tile and number on the page. */
  (function () {
    var items = [].slice.call(d.querySelectorAll('[data-par]'));
    if (!items.length || still) return;
    var live = [];
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var i = live.indexOf(e.target);
        if (e.isIntersecting && i < 0) live.push(e.target);
        else if (!e.isIntersecting && i >= 0) live.splice(i, 1);
      });
    }, { rootMargin: '160px' });
    items.forEach(function (el) { io.observe(el); });
    onScroll(function () {
      var vh = window.innerHeight;
      for (var i = 0; i < live.length; i++) {
        var r = live[i].getBoundingClientRect();
        var f = clamp(((r.top + r.height / 2) - vh / 2) / (vh / 2), -1, 1);
        live[i].style.setProperty('--f', (-f).toFixed(3));
      }
    });
  })();

  /* ------------------------------------------------------------- the opening
     The first canvas on each page, played across the hero's own pinned travel
     so the camera move has two screenfuls to finish in rather than one. */
  (function () {
    var hero = d.querySelector('[data-hero-scene]');
    if (!hero || still) return;
    var cv = hero.querySelector('canvas');
    var opts = {};
    if (hero.dataset.heroOpts) {
      try { opts = JSON.parse(hero.dataset.heroOpts); } catch (e) { opts = {}; }
    }
    var ctl = E.mount(cv, hero.dataset.heroScene, opts);
    if (!ctl) return;
    var cue = hero.querySelector('.svcue');
    /* the hero's own copy is the only thing in front of the drawing */
    (function () {
      var box = hero.querySelector('.svheropin') || hero;
      var copy = box.querySelector('.wrap');
      function frame() {
        if (!ctl.frame) return;
        if (!narrowQ.matches) { ctl.frame(null, false); box.style.removeProperty('--ct'); return; }
        /* On a phone the copy fills most of the frame, and a drawing behind it sat
           under the headline and the paragraph (a switchboard through "behind the
           wall", hoops through the lede). So the drawing is fitted into the band
           above the copy, and --ct tells the veil where the copy begins, so the
           ground under the words is dark. */
        if (!copy || !copy.offsetHeight) { ctl.frame(null, 'x'); return; }
        ctl.frame(freeBand(box, [copy]), 'xy');
        var top = copy.getBoundingClientRect().top - box.getBoundingClientRect().top;
        box.style.setProperty('--ct', Math.max(0, Math.round(top)) + 'px');
      }
      onFrameChange(frame);
      frame();
      /* the headline's wrap, and so where the copy begins, settles once the fonts are in */
      if (d.fonts && d.fonts.ready) d.fonts.ready.then(frame);
    })();
    /* A hero with a sticky frame is measured across its pinned travel, exactly
       like the stages further down. The placeholder page has no frame, so it
       falls back to playing over its own height. */
    var pin = hero.querySelector('.svheropin');
    function at() {
      return pin ? E.pinned(hero, pin)
                 : clamp(window.scrollY / Math.max(1, hero.offsetHeight * 0.9), 0, 1);
    }
    onScroll(function () {
      var t = at();
      ctl.set(t);
      if (cue) cue.classList.toggle('gone', t > 0.05);
    });
    ctl.jump(at());
  })();

  /* ------------------------------------------------------- the pinned stages
     A stage is a tall section with a sticky child. Progress is measured across
     the pinned travel only, and handed to the scene, to the step captions and
     to the progress bar in the corner. */
  (function () {
    var stages = [].slice.call(d.querySelectorAll('.svstage'));
    if (!stages.length || still) return;

    stages.forEach(function (sec) {
      var pin = sec.querySelector('.svpin');
      var cv = sec.querySelector('canvas');
      if (!pin) return;

      var steps = [].slice.call(sec.querySelectorAll('.svover .step'));
      var syncs = [].slice.call(sec.querySelectorAll('.svsync'));
      var bar = sec.querySelector('.svhud .bar i');
      var now = sec.querySelector('.svhud .now');
      var cue = sec.querySelector('.svcue');
      var opts = {};
      if (sec.dataset.opts) { try { opts = JSON.parse(sec.dataset.opts); } catch (e) { opts = {}; } }
      var ctl = cv ? E.mount(cv, sec.dataset.scene, opts) : null;
      if (ctl && sec.dataset.layout) {
        ctl.opts.layout = sec.dataset.layout;
        /* the layout decides the shape of the scene — the solar system stands in a
           row or stacks up the page — so it has to be known before it is measured */
        if (ctl.remeasure) ctl.remeasure();
      }
      (function () {
        if (!ctl || !ctl.frame) return;
        var blockers = [].slice.call(sec.querySelectorAll('.svover .step'));
        var hud = sec.querySelector('.svhud');
        if (hud) blockers.push(hud);
        function frame() {
          if (!narrowQ.matches) { ctl.frame(null, false); return; }
          ctl.frame(freeBand(pin, blockers), 'xy');
        }
        onFrameChange(frame);
        frame();
      })();
      /* some scenes name what they are looking at; the page prints it */
      var label = sec.querySelector('.svapp');
      var seen = '';

      var shown = -1, first = true;
      function paint() {
        var t = E.pinned(sec, pin);
        if (ctl) ctl.set(t);
        /* the same number reaches the CSS, so a stage can be built out of
           elements instead of a canvas and still be driven by the scroll */
        pin.style.setProperty('--t', t.toFixed(4));
        if (bar) bar.style.setProperty('--p', t.toFixed(3));
        if (cue) cue.classList.toggle('gone', t > 0.04);

        /* which caption belongs to this moment. A scene can name its own step
           (the chain and the skyline do, because they know where the camera
           is); otherwise the steps simply divide the travel between them. */
        var i = (opts.step !== undefined && steps.length)
          ? clamp(opts.step, 0, steps.length - 1)
          : clamp(Math.floor(t * steps.length), 0, steps.length - 1);
        /* The corner label follows the scene when the scene names what it is
           looking at, and otherwise takes the name off the caption that is
           showing. Reading it only from the scene left it stuck on the first
           value any time the canvas had not drawn yet; checking it only when
           the step changed left it a whole step behind, because the scene
           names itself on its own frame and not on the scroll listener's. So
           it is checked every paint, and on the very first one — before the
           canvas has drawn at all — the markup's own value is left alone
           rather than being replaced by a headline. */
        if (label) {
          var nm = opts.label ||
            (first ? '' : (steps[i] && steps[i].querySelector('h3') || {}).textContent || '');
          nm = nm.toUpperCase();
          if (nm && nm !== seen) { seen = nm; label.textContent = nm; }
        }
        if (i !== shown) {
          shown = i;
          steps.forEach(function (s, n) { s.classList.toggle('on', n === i); });
          /* anything marked .svsync keeps its children in step with the copy,
             which is how a stage built out of elements stays in time with one
             built out of a canvas */
          syncs.forEach(function (grp) {
            [].slice.call(grp.children).forEach(function (c, n) {
              c.classList.toggle('on', n === i);
            });
          });
          if (now) now.textContent = ('0' + (i + 1)).slice(-2);
        }
        first = false;
      }
      onScroll(paint);
      paint();
    });
  })();

  /* ------------------------------------------------------- product chapters
     Three products on one pinned shelf. The plate in front is at full size and
     readable; the other two are held back in depth. Between chapters they
     cross, so the reader sees one become the next rather than one replace it. */
  (function () {
    var sec = d.querySelector('.svprod');
    if (!sec || still) return;
    var pin = sec.querySelector('.svprodpin');
    var items = [].slice.call(sec.querySelectorAll('.svitem'));
    var panes = [].slice.call(sec.querySelectorAll('.svcopy .pane'));
    var now = sec.querySelector('.svhud .now');
    var bar = sec.querySelector('.svhud .bar i');
    if (!pin || !items.length) return;
    var N = items.length, shown = -1;

    function paint() {
      var t = E.pinned(sec, pin);
      /* Half a chapter of lead-in, clamped at both ends: without the clamp the
         first product is still arriving at the moment the stage pins and the
         last one is already leaving at the bottom, so the two you most want
         seen are the two never shown at full size. */
      var head = clamp(t * N - 0.5, 0, N - 1);
      items.forEach(function (it, i) {
        /* distance from this product's own moment, in chapters */
        var dd = clamp(Math.abs(head - i), 0, 1.4);
        var near = 1 - dd;
        it.style.setProperty('--io', clamp(near * 1.35, 0, 1).toFixed(3));
        it.style.setProperty('--is', (0.72 + clamp(near, 0, 1) * 0.28).toFixed(3));
        it.style.setProperty('--iz', ((1 - clamp(near, 0, 1)) * -230).toFixed(1) + 'px');
        it.style.setProperty('--iy', ((head - i) * 46).toFixed(1) + 'px');
      });
      var i2 = clamp(Math.round(head), 0, N - 1);
      if (i2 !== shown) {
        shown = i2;
        panes.forEach(function (p, n) { p.classList.toggle('on', n === i2); });
        if (now) now.textContent = ('0' + (i2 + 1)).slice(-2);
      }
      if (bar) bar.style.setProperty('--p', t.toFixed(3));
    }
    onScroll(paint);
    paint();
  })();

  /* ---------------------------------------------------------- solutions ring
     Eleven real links standing on a ring the scroll turns. They are DOM nodes
     and not canvas drawing precisely so they stay links: focusable, readable
     by a screen reader, and openable in a new tab. A node facing away is taken
     out of the tab order's way by having its pointer events dropped, and the
     same eleven exist as a plain list for narrow screens. */
  (function () {
    var orb = d.querySelector('.svorbit');
    if (!orb || still) return;
    var ring = orb.querySelector('.ring');
    var nodes = [].slice.call(orb.querySelectorAll('.svnode'));
    if (!nodes.length) return;
    var N = nodes.length, TAU = Math.PI * 2;
    /* Eleven cards on one ring collide near the edges, where the circle is
       nearly edge-on and several of them project to almost the same x. A wide
       ring gives them room across, and a three-level stagger rather than a
       two-level one guarantees that neighbours never share a row. */
    var RX = 430, RZ = 320, RY = 96;
    var angle = 0, target = 0, raf = null, on = false, held = false;

    function place() {
      for (var i = 0; i < N; i++) {
        var a = angle + (i / N) * TAU;
        var s = Math.sin(a), c = Math.cos(a);
        var near = (c + 1) / 2;
        var el = nodes[i];
        el.style.setProperty('--x', (s * RX).toFixed(1) + 'px');
        el.style.setProperty('--y', ((i % 3 - 1) * RY - near * 8).toFixed(1) + 'px');
        el.style.setProperty('--z', ((c - 1) * RZ * 0.5).toFixed(1) + 'px');
        el.style.setProperty('--s', (0.68 + near * 0.32).toFixed(3));
        el.style.setProperty('--o', (0.26 + near * 0.74).toFixed(3));
        el.style.setProperty('--zi', String(10 + Math.round(near * 20)));
        el.style.pointerEvents = near > 0.55 ? 'auto' : 'none';
      }
    }
    function tick() {
      raf = null;
      angle += (target - angle) * 0.10;
      place();
      if (Math.abs(target - angle) > 0.0008) raf = requestAnimationFrame(tick);
    }
    function wake() { if (raf === null && on) raf = requestAnimationFrame(tick); }

    new IntersectionObserver(function (es) {
      on = es[0].isIntersecting;
      if (on) wake();
      else if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    }, { rootMargin: '120px' }).observe(orb);

    onScroll(function () {
      if (held) return;
      var r = orb.getBoundingClientRect();
      var vh = window.innerHeight;
      var t = clamp(((r.top + r.height / 2) - vh / 2) / vh, -1, 1);
      target = -t * TAU * 0.62;
      wake();
    });

    /* holding a node still while it is being read matters more than the turn */
    nodes.forEach(function (el) {
      el.addEventListener('pointerenter', function () { held = true; });
      el.addEventListener('focus', function () {
        held = true;
        var i = nodes.indexOf(el);
        target = -(i / N) * TAU;
        wake();
      });
      el.addEventListener('pointerleave', function () { held = false; });
      el.addEventListener('blur', function () { held = false; });
    });
    place();
  })();

  /* ------------------------------------------------------- the closing film
     A background loop is worth a few megabytes only if somebody reaches it, so
     nothing is fetched until the band is close, and the poster frame under it
     carries the design in the meantime. Readers who asked for less motion
     never get past the poster. */
  (function () {
    var v = d.querySelector('.svcloser .bg video');
    if (!v || still) return;
    v.muted = true;                     /* set in code too: iOS ignores autoplay without it */
    var started = false;
    new IntersectionObserver(function (es) {
      if (!es[0].isIntersecting || started) return;
      started = true;
      v.load();
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
      v.addEventListener('playing', function () { v.classList.add('on'); }, { once: true });
    }, { rootMargin: '400px' }).observe(v);
  })();

  /* --------------------------------------------------------------- counters
     The warranty figures count up once, when they arrive. They are periods in
     years taken straight off the company's own material, so they are written
     into the markup and only animated, never computed. */
  (function () {
    if (still) return;
    var nums = [].slice.call(d.querySelectorAll('.svnum .v[data-n]'));
    if (!nums.length) return;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target, to = +el.dataset.n, t0 = performance.now(), last = -1;
        (function step(now) {
          var t = clamp((now - t0) / 900, 0, 1);
          var v = Math.round(to * (t * t * (3 - 2 * t)));
          if (v !== last) { el.textContent = v; last = v; }
          if (t < 1) requestAnimationFrame(step);
        })(t0);
        io.unobserve(el);
      });
    }, { threshold: 0.5 });
    nums.forEach(function (n) { io.observe(n); });
  })();

  pump();
})();
