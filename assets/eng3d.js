/* ==========================================================================
   eng3d.js — the scroll-driven engineering scenes on the service pages.

   Why this and not a 3D library: every scene here is made of flat panels,
   straight runs and points of light. A general purpose renderer would ship
   several hundred kilobytes to draw a few hundred quads, and the site's whole
   argument is that it loads fast on a phone in a field. So this is a small
   perspective camera and a painter's-algorithm draw list, about six kilobytes,
   with no dependencies and no build step.

   Everything that moves is driven by ONE number: how far the reader has
   scrolled through the section, from 0 to 1. Nothing here captures the scroll,
   changes its speed, or animates on a timer of its own. Flick past a section
   and its story simply runs past with you.

   A scene is a function (g, t) where g is the drawing context wrapper and t is
   that number. Scenes never touch the DOM.
   ========================================================================== */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var ease = function (t) { return t * t * (3 - 2 * t); };
  /* a value that rises over [a,b] and is flat outside it: how each beat of a
     story is cued off the single scroll number */
  var seg = function (t, a, b) { return ease(clamp((t - a) / (b - a), 0, 1)); };

  /* ------------------------------------------------------------------ camera */
  function Gfx(canvas) {
    this.c = canvas;
    this.x = canvas.getContext('2d');
    this.W = 0; this.H = 0; this.dpr = 1;
    this.cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, dist: 600, fov: 620 };
    this.list = [];
    this.tags = [];   /* this frame's tags, when the frame is scaled down: see tag() */
    /* how the scene sits in the frame it is given: see reframe() */
    this.fit = 1; this.ox = 0; this.oyc = 0; this.cy = 0;
    this.band = null; this.ext = null; this.centre = false; this.meas = null;
  }

  /* The frame the scenes were composed in. Anything this size or larger draws
     exactly as it always has. */
  var DESIGN = { w: 1440, h: 820 };

  Gfx.prototype.size = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = this.c.clientWidth || 1, h = this.c.clientHeight || 1;
    if (this.W === w && this.H === h && this.dpr === dpr) return false;
    this.W = w; this.H = h; this.dpr = dpr;
    this.c.width = Math.round(w * dpr);
    this.c.height = Math.round(h * dpr);
    this.reframe();
    return true;
  };

  /* ------------------------------------------------------------------ framing
     How much of the frame the scene may use, and where its middle is. Called
     whenever the canvas changes size and whenever the page hands the camera a
     band to draw inside (the room left above a caption on a phone). */
  Gfx.prototype.reframe = function () {
    var W = this.W, H = this.H;
    var top = this.band ? this.band.top : 0, bot = this.band ? this.band.bottom : H;
    if (!(bot - top > 140)) { top = 0; bot = H; }
    var bh = bot - top;
    /* 'xy' centres the subject in the band a caption leaves free, which is what a
       pinned stage needs. 'x' only fits and centres across, for a hero, where the
       drawing is the backdrop the copy sits on and should still fill the frame. */
    var mode = this.centre === true ? 'xy' : this.centre;
    var vert = mode === 'xy';
    if (!vert) { bh = H; top = 0; bot = H; }
    var e = this.ext;
    this.cy = vert ? (top + bot) / 2 : H / 2;
    this.ox = 0; this.oyc = 0;
    if (!e || !mode) { this.fit = 1; this.cy = H / 2; return; }
    var padX = clamp(W * 0.06, 10, 30), padY = clamp(bh * 0.06, 8, 26);
    var boxW = Math.max(1, e.x1 - e.x0), boxH = Math.max(1, e.y1 - e.y0);
    /* the subject filling this frame... */
    var sub = Math.min((W - padX * 2) / boxW, (bh - padY * 2) / boxH);
    /* ...or the design frame simply scaled down, which keeps a shot that was meant
       to be a close-up, or a panorama the camera travels along, as it is on a desktop */
    var prop = Math.min(W / DESIGN.w, bh / DESIGN.h);
    this.fit = clamp(Math.max(sub, prop), 0.15, 1);
    this.ox = -((e.x0 + e.x1) / 2) * this.fit;
    if (vert) this.oyc = ((e.y0 + e.y1) / 2) * this.fit;
  };

  /* Run the scene past the camera once without painting it, to find out how big
     the subject is in design pixels. For each step of the story the tightest
     frame is kept — a step is at rest there, rather than halfway through a move
     with a piece of the last one still sliding out — and the scene's size is the
     box that holds all of them. Resolution plays no part, so this survives a
     resize and only runs again if the page asks. */
  Gfx.prototype.measure = function (scene, opts) {
    var m = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, any: false };
    var o = {}, k;
    for (k in opts) o[k] = opts[k];
    var keep = this.list, best = {}, q;
    this.list = []; this.meas = m;
    var fit0 = this.fit, ox0 = this.ox, oyc0 = this.oyc;
    this.fit = 1; this.ox = 0; this.oyc = 0;
    for (var i = 0; i <= 24; i++) {
      m.x0 = Infinity; m.x1 = -Infinity; m.y0 = Infinity; m.y1 = -Infinity; m.any = false;
      o.step = -1;
      try { scene(this, i / 24, o); } catch (err) { /* a scene that cannot draw cannot be measured */ }
      this.list.length = 0;
      if (!m.any) continue;
      var key = (o.step === undefined || o.step < 0) ? 'f' + i : 's' + o.step;
      var area = (m.x1 - m.x0) * (m.y1 - m.y0);
      if (!best[key] || area < best[key].a) best[key] = { a: area, x0: m.x0, x1: m.x1, y0: m.y0, y1: m.y1 };
    }
    this.meas = null; this.list = keep;
    this.fit = fit0; this.ox = ox0; this.oyc = oyc0;
    var X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity, got = false;
    for (q in best) {
      got = true;
      X0 = Math.min(X0, best[q].x0); X1 = Math.max(X1, best[q].x1);
      Y0 = Math.min(Y0, best[q].y0); Y1 = Math.max(Y1, best[q].y1);
    }
    this.ext = got ? { x0: X0, x1: X1, y0: Y0, y1: Y1 } : null;
    this.reframe();
  };

  Gfx.prototype.open = function () {
    var x = this.x;
    x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    x.clearRect(0, 0, this.W, this.H);
    this.list.length = 0;
    this.tags = [];
  };

  /* world point -> screen. Returns null behind the camera so callers can drop
     a face rather than draw it inside out. */
  Gfx.prototype.p = function (px, py, pz) {
    var c = this.cam;
    var x = px - c.x, y = py - c.y, z = pz - c.z;
    var cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    var x1 = x * cy - z * sy, z1 = x * sy + z * cy;
    var cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    var y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    var d = z2 + c.dist;
    if (d < 14) return null;
    var k0 = c.fov / d;
    if (this.meas) {
      /* Design pixels, before any scaling. Held to a frame and a half either
         way: a point close to the camera projects hundreds of screen widths out,
         and on a desktop it is as far off the frame as it would be anywhere, so
         letting it into the measurement would shrink the whole scene to a dot. */
      var lim = DESIGN.w * 0.75, limY = DESIGN.h * 0.75, m = this.meas;
      var mx = clamp(x1 * k0, -lim, lim), my = clamp(y1 * k0, -limY, limY);
      if (mx < m.x0) m.x0 = mx; if (mx > m.x1) m.x1 = mx;
      if (my < m.y0) m.y0 = my; if (my > m.y1) m.y1 = my;
      m.any = true;
    }
    var k = k0 * this.fit;
    return { x: this.W / 2 + this.ox + x1 * k, y: this.cy + this.oyc - y1 * k, d: d, k: k };
  };

  /* Draw calls are collected and sorted by depth instead of painted as they
     come, because a panel behind another panel has to be drawn first and the
     scene descriptions are written in the order that reads best, not the order
     that paints right. */
  Gfx.prototype.push = function (depth, fn) { this.list.push({ d: depth, f: fn }); };

  Gfx.prototype.flush = function () {
    if (this.tags.length > 1) this.unclash(this.tags);
    this.tags = [];
    this.list.sort(function (a, b) { return b.d - a.d; });
    for (var i = 0; i < this.list.length; i++) this.list[i].f(this.x);
  };

  /* the collision pass for tags on a scaled-down frame: brightest and largest first */
  Gfx.prototype.unclash = function (tags) {
    var x = this.x, kept = [];
    tags.sort(function (a, b) { return b.pri - a.pri; });
    for (var i = 0; i < tags.length; i++) {
      var t = tags[i];
      x.font = '400 ' + t.s + 'px "IBM Plex Mono",ui-monospace,monospace';
      var w = x.measureText(t.text).width, h = t.s * 1.15;
      var l = t.align === 'center' ? t.x - w / 2 : t.align === 'right' ? t.x - w : t.x;
      var r = [l - 4, t.y - h / 2 - 2, l + w + 4, t.y + h / 2 + 2], hit = false;
      for (var j = 0; j < kept.length && !hit; j++) {
        var k = kept[j];
        hit = r[0] < k[2] && r[2] > k[0] && r[1] < k[3] && r[3] > k[1];
      }
      if (hit) t.hide = true; else kept.push(r);
    }
  };

  /* ---- shorthands the scenes are written in ---- */

  /* a filled quad from four world points */
  Gfx.prototype.quad = function (pts, fill, stroke, lw) {
    var s = [], d = 0, i;
    for (i = 0; i < 4; i++) {
      var q = this.p(pts[i][0], pts[i][1], pts[i][2]);
      if (!q) return;
      s.push(q); d += q.d;
    }
    d /= 4;
    this.push(d, function (x) {
      x.beginPath();
      x.moveTo(s[0].x, s[0].y);
      for (var j = 1; j < 4; j++) x.lineTo(s[j].x, s[j].y);
      x.closePath();
      if (fill) { x.fillStyle = fill; x.fill(); }
      if (stroke) { x.strokeStyle = stroke; x.lineWidth = lw || 1; x.stroke(); }
    });
  };

  Gfx.prototype.line = function (a, b, stroke, lw, dash) {
    var p = this.p(a[0], a[1], a[2]), q = this.p(b[0], b[1], b[2]);
    if (!p || !q) return;
    this.push((p.d + q.d) / 2, function (x) {
      x.save();
      if (dash) x.setLineDash(dash);
      x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(q.x, q.y);
      x.strokeStyle = stroke; x.lineWidth = lw || 1; x.stroke();
      x.restore();
    });
  };

  /* a point of light: radius is given in world units so it shrinks with depth */
  Gfx.prototype.dot = function (a, r, fill, glow) {
    var p = this.p(a[0], a[1], a[2]);
    if (!p) return;
    var rr = Math.max(.4, r * p.k);
    this.push(p.d, function (x) {
      if (glow) {
        var g = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr * 5);
        g.addColorStop(0, glow); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.beginPath(); x.arc(p.x, p.y, rr * 5, 0, TAU); x.fill();
      }
      x.fillStyle = fill;
      x.beginPath(); x.arc(p.x, p.y, rr, 0, TAU); x.fill();
    });
  };

  /* small upright type pinned to a world point, for blueprint call-outs */
  Gfx.prototype.tag = function (a, text, col, size, align) {
    var p = this.p(a[0], a[1], a[2]);
    if (!p) return;
    var s = size || 10;
    /* On a phone the scene is drawn smaller to fit the frame (fit < 1) but its
       type is not, so neighbouring call-outs could land on each other ("THE
       SUBJECT THE PARTS HANDS ON" in one smear). There each tag is entered for
       unclash(), which keeps the brightest and largest and drops any that would
       overlap one already kept. At full size nothing is entered or dropped. */
    var t = null;
    /* a phone or a small tablet only: a laptop draws its scenes at 88% and up, and
       its call-outs stay exactly as they were composed */
    if (this.fit < 0.9 && this.W <= 900 && !this.meas) {
      var am = /,\s*([\d.]+)\)\s*$/.exec(col);
      t = { x: p.x, y: p.y, s: s, text: text, align: align || 'left',
            pri: s * (am ? +am[1] : 1), hide: false };
      this.tags.push(t);
    }
    this.push(p.d - 1, function (x) {
      if (t && t.hide) return;
      x.font = '400 ' + s + 'px "IBM Plex Mono",ui-monospace,monospace';
      x.fillStyle = col;
      x.textAlign = align || 'left';
      x.textBaseline = 'middle';
      x.fillText(text, p.x, p.y);
    });
  };

  /* a flat box, drawn as its six faces so it holds up when the camera turns */
  Gfx.prototype.box = function (cx, cy, cz, w, h, d, faces, edge) {
    var x0 = cx - w / 2, x1 = cx + w / 2;
    var y0 = cy - h / 2, y1 = cy + h / 2;
    var z0 = cz - d / 2, z1 = cz + d / 2;
    /* z0 is the near side: the camera looks along +Z, so smaller z is closer */
    var F = [
      [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]],   /* front */
      [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]],   /* back  */
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],   /* left  */
      [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],   /* right */
      [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],   /* top   */
      [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]    /* base  */
    ];
    for (var i = 0; i < 6; i++) this.quad(F[i], faces[i] || faces[0], edge, 1);
  };

  /* ------------------------------------------------------------------ palette */
  var C = {
    line: 'rgba(242,236,225,.16)',
    line2: 'rgba(242,236,225,.30)',
    faint: 'rgba(242,236,225,.07)',
    text: 'rgba(242,236,225,.55)',
    panelA: 'rgba(23,32,46,.92)',
    panelB: 'rgba(15,22,34,.94)',
    metal: 'rgba(214,210,198,.90)',
    metalD: 'rgba(150,148,138,.88)',
    metalDD: 'rgba(96,96,90,.9)'
  };
  function accent(el) {
    return getComputedStyle(el).getPropertyValue('--sv').trim() || '#E5A63F';
  }
  /* '#RRGGBB' -> 'rgba(r,g,b,a)' so a scene can fade its accent */
  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* a ground plane of receding lines, the floor every scene stands on */
  function floor(g, y, t, col, span, step) {
    span = span || 1400; step = step || 100;
    var fade = t;
    if (fade <= 0.001) return;
    /* The ground is the frame's floor rather than part of the subject, so it is
       left out of the measurement, and when the camera has scaled itself down it
       is drawn wider and coarser by the same amount — the grid then reaches the
       edges of the frame with the spacing it always had on screen. */
    var was = g.meas; g.meas = null;
    var s = g.fit || 1;
    if (s < 1) { span = span / s; step = step / s; }
    for (var x = -span; x <= span; x += step) {
      g.line([x, y, -span], [x, y, span], col.replace(/[\d.]+\)$/, (0.10 * fade) + ')'), 1);
    }
    for (var z = -span; z <= span; z += step) {
      g.line([-span, y, z], [span, y, z], col.replace(/[\d.]+\)$/, (0.10 * fade) + ')'), 1);
    }
    g.meas = was;
  }

  /* ================================================================== scenes */
  var SCENES = {};

  /* ---------------------------------------------------------------- the panel
     Section 01 of the solar page. The camera starts on the glass, close enough
     to read one cell, and pulls back until the module is an object standing in
     a landscape. Sunlight crosses it on the way, and once it is generating,
     charge starts to leave the frame.  */
  SCENES.panel = function (g, t, o) {
    var A = o.accent, x = g.x;
    var pull = ease(clamp(t / 0.82, 0, 1));

    /* dawn behind everything, warming as the sun clears the horizon */
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(clamp(0.52 - pull * 0.14, 0.1, 0.9), 'rgba(20,24,20,1)');
    sky.addColorStop(1, 'rgba(' + Math.round(20 + pull * 26) + ',' +
      Math.round(22 + pull * 20) + ',' + Math.round(18 + pull * 12) + ',1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    /* the sun itself, rising as the camera retreats */
    var sy = lerp(-40, 150, pull), sx = g.W * lerp(0.86, 0.72, pull);
    var glow = x.createRadialGradient(sx, sy, 0, sx, sy, lerp(180, 460, pull));
    glow.addColorStop(0, rgba(A, 0.38 * (0.35 + pull * 0.65)));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = glow; x.fillRect(0, 0, g.W, g.H);

    /* The pull-back finishes early and then holds, so the last stretch of the
       scroll is spent looking at a settled shot rather than catching up with a
       camera that is still moving as the section leaves. */
    var settle = ease(clamp(t / 0.82, 0, 1));
    g.cam.dist = lerp(115, 700, settle);
    g.cam.pitch = lerp(-0.05, 0.30, settle);
    g.cam.yaw = lerp(0.16, -0.52, ease(clamp(t * 1.05, 0, 1)));
    g.cam.y = lerp(-14, 34, settle);
    g.cam.fov = 620;

    floor(g, -230, seg(t, 0.55, 1), 'rgba(242,236,225,.10)', 1800, 140);

    /* the module: 6 x 12 half-cells with busbars, tipped on its mount */
    var CW = 46, CH = 46, COLS = 6, ROWS = 12;
    var w = CW * COLS, h = CH * ROWS;
    var tilt = lerp(0.02, 0.30, pull);
    /* rotate the plane about X by tilt, in place */
    function P(u, v) {
      var yy = v * Math.cos(tilt), zz = -v * Math.sin(tilt);
      return [u, yy, zz];
    }
    var sweep = (t * 1.9) % 1.35;           /* the light band crossing the glass */
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var u0 = -w / 2 + c * CW + 2, u1 = u0 + CW - 4;
        var v0 = h / 2 - r * CH - 2, v1 = v0 - CH + 4;
        var lit = clamp(1 - Math.abs((r / ROWS) - sweep) * 6, 0, 1);
        var base = (r + c) % 2 ? C.panelA : C.panelB;
        g.quad([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)],
          base, 'rgba(150,170,200,.20)', 1);
        if (lit > 0.02) {
          g.quad([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)],
            rgba(A, 0.30 * lit), null, 0);
        }
        /* the three fine busbars that make a cell read as a cell */
        for (var b = 1; b <= 3; b++) {
          var uu = u0 + (u1 - u0) * (b / 4);
          g.line(P(uu, v0), P(uu, v1), 'rgba(198,210,228,.26)', 1);
        }
      }
    }
    /* frame */
    var fr = 9;
    g.quad([P(-w / 2 - fr, h / 2 + fr), P(w / 2 + fr, h / 2 + fr),
            P(w / 2 + fr, h / 2), P(-w / 2 - fr, h / 2)], C.metalD, null, 0);
    g.quad([P(-w / 2 - fr, -h / 2), P(w / 2 + fr, -h / 2),
            P(w / 2 + fr, -h / 2 - fr), P(-w / 2 - fr, -h / 2 - fr)], C.metalDD, null, 0);
    g.quad([P(-w / 2 - fr, h / 2), P(-w / 2, h / 2), P(-w / 2, -h / 2), P(-w / 2 - fr, -h / 2)],
      C.metalD, null, 0);
    g.quad([P(w / 2, h / 2), P(w / 2 + fr, h / 2), P(w / 2 + fr, -h / 2), P(w / 2, -h / 2)],
      C.metalDD, null, 0);

    /* the mount, only once there is enough distance for it to make sense */
    var legs = seg(t, 0.42, 0.72);
    if (legs > 0.01) {
      var footY = -230;
      [-w / 2 + 30, w / 2 - 30].forEach(function (u) {
        var top = P(u, -h / 2);
        g.line(top, [u, lerp(top[1], footY, legs), top[2] + 40 * legs],
          'rgba(180,178,168,' + (0.5 * legs) + ')', 2);
      });
    }

    /* charge leaving the module once it is generating */
    var gen = seg(t, 0.46, 0.9);
    if (gen > 0.01) {
      for (var i = 0; i < 30; i++) {
        var ph = ((t * 0.9 + i * 0.137) % 1);
        var u = -w / 2 + ((i * 97) % w);
        var pt = P(u, h / 2 - ph * h);
        g.dot([pt[0], pt[1] + ph * 120, pt[2] - ph * 60],
          1.7, rgba(A, 0.85 * gen * (1 - ph)), rgba(A, 0.28 * gen * (1 - ph)));
      }
    }
  };

  /* --------------------------------------------------------- the system chain
     Sections 02 and 05 of the solar page. Five stations. In 'chain' the camera
     tracks along them; in 'stack' the system is stood on end and taken apart,
     the camera dropping from one component to the next. Same model, two reads.

     Each station is modelled rather than boxed. A plain cuboid labelled
     INVERTER is a diagram of a word, not a drawing of a thing: the fins, the
     display, the glands under the base and the seams up the battery cabinet are
     what let a reader recognise the equipment before reading the caption. */
  var STATIONS = [
    { k: 'SUNLIGHT',          n: 'Sun' },
    { k: 'ENERGY GENERATION', n: 'Solar panel' },
    { k: 'POWER CONVERSION',  n: 'Inverter' },
    { k: 'ENERGY STORAGE',    n: 'Battery' },
    { k: 'ENERGY USE',        n: 'Building / farm' }
  ];

  /* a tipped photovoltaic module, cells and all, used by three scenes */
  function module3d(g, cx, cy, cz, w, h, tilt, cols, rows, A, on) {
    function P(u, v) {
      return [cx + u, cy + v * Math.cos(tilt), cz - v * Math.sin(tilt)];
    }
    var r, c;
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        var u0 = -w / 2 + c * (w / cols) + 1.5, u1 = u0 + w / cols - 3;
        var v0 = h / 2 - r * (h / rows) - 1.5, v1 = v0 - h / rows + 3;
        g.quad([P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)],
          (r + c) % 2 ? C.panelA : C.panelB, 'rgba(150,170,200,.20)', 1);
        /* the two busbars that make a cell read as a cell rather than a tile */
        for (var b = 1; b <= 2; b++) {
          var uu = u0 + (u1 - u0) * (b / 3);
          g.line(P(uu, v0), P(uu, v1), 'rgba(198,210,228,.24)', 1);
        }
      }
    }
    var f = 6;
    g.quad([P(-w / 2 - f, h / 2 + f), P(w / 2 + f, h / 2 + f),
            P(w / 2 + f, h / 2), P(-w / 2 - f, h / 2)], C.metalD, null, 0);
    g.quad([P(-w / 2 - f, -h / 2), P(w / 2 + f, -h / 2),
            P(w / 2 + f, -h / 2 - f), P(-w / 2 - f, -h / 2 - f)], C.metalDD, null, 0);
    g.quad([P(-w / 2 - f, h / 2 + f), P(-w / 2, h / 2 + f),
            P(-w / 2, -h / 2 - f), P(-w / 2 - f, -h / 2 - f)], C.metalD, null, 0);
    g.quad([P(w / 2, h / 2 + f), P(w / 2 + f, h / 2 + f),
            P(w / 2 + f, -h / 2 - f), P(w / 2, -h / 2 - f)], C.metalDD, null, 0);
    if (on > 0.02) {
      g.quad([P(-w / 2 - f, h / 2 + f), P(w / 2 + f, h / 2 + f),
              P(w / 2 + f, -h / 2 - f), P(-w / 2 - f, -h / 2 - f)],
        null, rgba(A, 0.20 + 0.45 * on), 1.4);
    }
    return P;
  }

  function station(g, i, cx, cy, cz, A, on, scale) {
    var s = scale || 1;
    var edge = on > 0.02 ? rgba(A, 0.26 + 0.5 * on) : C.line;
    var shell = ['rgba(232,229,220,.96)', 'rgba(150,148,140,.96)', 'rgba(186,183,174,.96)',
                 'rgba(168,165,157,.96)', 'rgba(214,211,202,.96)', 'rgba(96,95,90,.96)'];
    var dark = ['rgba(34,40,29,.96)', 'rgba(20,24,17,.96)', 'rgba(26,31,22,.96)',
                'rgba(24,29,20,.96)', 'rgba(44,52,36,.96)', 'rgba(15,18,13,.96)'];
    var a, b, k;

    if (i === 0) {                                   /* the sun */
      g.dot([cx, cy, cz], 34 * s, rgba(A, 0.55 + 0.45 * on), rgba(A, 0.34 + 0.36 * on));
      for (a = 0; a < 12; a++) {
        var an = a / 12 * TAU + 0.26;
        var r0 = (a % 2 ? 50 : 44) * s, r1 = (a % 2 ? 96 : 74) * s;
        g.line([cx + Math.cos(an) * r0, cy + Math.sin(an) * r0, cz],
               [cx + Math.cos(an) * r1, cy + Math.sin(an) * r1, cz],
               rgba(A, 0.16 + 0.40 * on), a % 2 ? 1.8 : 1.2);
      }
      return;
    }

    if (i === 1) {                                   /* the module on its mount */
      module3d(g, cx, cy + 14 * s, cz, 208 * s, 128 * s, 0.36, 8, 5, A, on);
      for (k = -1; k <= 1; k += 2) {
        g.line([cx + k * 74 * s, cy - 44 * s, cz + 20 * s],
               [cx + k * 74 * s, cy - 116 * s, cz + 34 * s], C.metalD, 2.4);
      }
      g.line([cx - 84 * s, cy - 116 * s, cz + 34 * s],
             [cx + 84 * s, cy - 116 * s, cz + 34 * s], C.metalDD, 2);
      return;
    }

    if (i === 2) {                                   /* the hybrid inverter */
      var W = 96 * s, H = 150 * s, D = 44 * s, fz = cz - D / 2 - 3;
      g.box(cx, cy, cz, W, H, D, shell, edge);
      /* the shoulder and skirt that every wall-mount inverter has */
      g.quad([[cx - W / 2, cy + H / 2 - 12 * s, fz], [cx + W / 2, cy + H / 2 - 12 * s, fz],
              [cx + W / 2, cy + H / 2, fz], [cx - W / 2, cy + H / 2, fz]],
        'rgba(120,118,112,.95)', null, 0);
      /* heat fins, ribbed across the front so they read from straight on */
      for (k = 0; k < 11; k++) {
        var fy = cy - 12 * s - k * 5.5 * s;
        g.line([cx - W / 2 + 8 * s, fy, fz - 0.4], [cx + W / 2 - 8 * s, fy, fz - 0.4],
          'rgba(178,176,168,.85)', 1.2);
      }
      /* the black display, with a live readout on it */
      g.quad([[cx - 30 * s, cy + 44 * s, fz], [cx + 30 * s, cy + 44 * s, fz],
              [cx + 30 * s, cy - 4 * s, fz], [cx - 30 * s, cy - 4 * s, fz]],
        'rgba(14,17,20,.98)', 'rgba(90,90,86,.9)', 1);
      for (k = 0; k < 3; k++) {
        var ly = cy + 34 * s - k * 13 * s;
        g.line([cx - 22 * s, ly, fz - 0.6], [cx - 22 * s + (k === 1 ? 34 : 24) * s, ly, fz - 0.6],
          rgba(A, 0.30 + 0.55 * on), 2.4);
      }
      /* status lamps and the four soft keys below the screen */
      for (k = 0; k < 4; k++) {
        g.dot([cx - 21 * s + k * 14 * s, cy - 18 * s, fz - 1], 2.6 * s,
          k < 1 + Math.floor(on * 3) ? rgba(A, 0.95) : 'rgba(120,120,114,.75)', null);
      }
      /* cable glands under the base */
      for (k = 0; k < 5; k++) {
        var gx = cx - 34 * s + k * 17 * s;
        g.box(gx, cy - H / 2 - 9 * s, cz, 11 * s, 18 * s, 11 * s,
          ['rgba(38,40,36,.96)'], 'rgba(78,80,74,.8)');
      }
      return;
    }

    if (i === 3) {                                   /* the battery cabinet */
      var BW = 120 * s, BH = 168 * s, BD = 58 * s, bz = cz - BD / 2 - 3;
      g.box(cx, cy, cz, BW, BH, BD, shell, edge);
      /* four stacked modules, each with its own seam and handle */
      for (k = 0; k < 4; k++) {
        var my = cy + BH / 2 - 22 * s - k * 34 * s;
        g.line([cx - BW / 2, my, bz - 0.5], [cx + BW / 2, my, bz - 0.5],
          'rgba(120,118,112,.9)', 1.6);
        g.quad([[cx - 20 * s, my - 8 * s, bz - 0.6], [cx + 20 * s, my - 8 * s, bz - 0.6],
                [cx + 20 * s, my - 14 * s, bz - 0.6], [cx - 20 * s, my - 14 * s, bz - 0.6]],
          'rgba(150,148,140,.95)', null, 0);
        /* the charge lamp for this module lights as the story reaches it */
        g.dot([cx + BW / 2 - 13 * s, my - 11 * s, bz - 1], 2.8 * s,
          k < 1 + Math.floor(on * 3.2) ? rgba(A, 0.95) : 'rgba(118,118,112,.7)', null);
      }
      /* the dark control head on top, and the plinth on its castors */
      g.box(cx, cy + BH / 2 + 11 * s, cz, BW * 0.94, 22 * s, BD * 0.94, dark, edge);
      g.line([cx - 30 * s, cy + BH / 2 + 11 * s, bz + 2], [cx + 30 * s, cy + BH / 2 + 11 * s, bz + 2],
        rgba(A, 0.35 + 0.5 * on), 3);
      g.box(cx, cy - BH / 2 - 11 * s, cz, BW * 0.9, 14 * s, BD * 0.9,
        ['rgba(120,118,112,.95)'], 'rgba(90,90,84,.9)');
      for (k = -1; k <= 1; k += 2) {
        g.dot([cx + k * BW * 0.34, cy - BH / 2 - 22 * s, bz], 5 * s,
          'rgba(40,42,38,.95)', null);
      }
      return;
    }

    /* the building the whole thing exists for */
    var HW = 210 * s, HH = 108 * s, HD = 130 * s, hz = cz - HD / 2 - 3;
    var base = cy - 20 * s;
    g.box(cx, base, cz, HW, HH, HD, dark, edge);
    /* a real pitched roof: two slopes meeting at a ridge, plus the gable end */
    var eave = base + HH / 2, ridge = eave + 64 * s;
    var zN = cz - HD / 2 - 9 * s, zF = cz + HD / 2 + 9 * s;
    var ow = HW / 2 + 9 * s;
    /* far slope first, then the near one over it, then the gable end */
    g.quad([[cx - ow, ridge, cz], [cx + ow, ridge, cz],
            [cx + ow, eave, zF], [cx - ow, eave, zF]],
      'rgba(38,45,31,.96)', edge, 1);
    g.quad([[cx - ow, eave, zN], [cx + ow, eave, zN],
            [cx + ow, ridge, cz], [cx - ow, ridge, cz]],
      'rgba(54,62,44,.96)', edge, 1);
    g.quad([[cx - ow, eave, zN], [cx - ow, ridge, cz], [cx - ow, eave, zF], [cx - ow, eave, zN]],
      'rgba(30,36,25,.96)', edge, 1);
    /* windows with mullions, and a door */
    for (k = 0; k < 3; k++) {
      var wx = cx - 62 * s + k * 62 * s;
      g.quad([[wx - 19 * s, base + 26 * s, hz + 0.6], [wx + 19 * s, base + 26 * s, hz + 0.6],
              [wx + 19 * s, base - 12 * s, hz + 0.6], [wx - 19 * s, base - 12 * s, hz + 0.6]],
        rgba(A, 0.12 + 0.52 * on), rgba(A, 0.30 + 0.3 * on), 1);
      g.line([wx, base + 26 * s, hz + 0.8], [wx, base - 12 * s, hz + 0.8],
        'rgba(20,24,18,.8)', 1.4);
    }
    g.quad([[cx - 16 * s, base - 22 * s, hz + 0.6], [cx + 16 * s, base - 22 * s, hz + 0.6],
            [cx + 16 * s, base - HH / 2, hz + 0.6], [cx - 16 * s, base - HH / 2, hz + 0.6]],
      'rgba(30,34,26,.98)', 'rgba(90,96,80,.7)', 1);
    /* and the array on the near pitch, which is the reason for the drawing */
    for (k = 0; k < 2; k++) {
      var px = cx - 52 * s + k * 104 * s;
      g.quad([[px - 44 * s, ridge - 8 * s, cz + 6 * s], [px + 44 * s, ridge - 8 * s, cz + 6 * s],
              [px + 44 * s, eave + 12 * s, zN + 18 * s], [px - 44 * s, eave + 12 * s, zN + 18 * s]],
        C.panelA, rgba(A, 0.38 + 0.34 * on), 1.2);
    }
  }

  SCENES.system = function (g, t, o) {
    var A = o.accent, stack = o.layout === 'stack';
    var N = STATIONS.length;
    var GAP = stack ? 330 : 400;
    /* where each station stands, and how far the story has reached it */
    var pos = [], i;
    for (i = 0; i < N; i++) {
      pos.push(stack ? [0, (N / 2 - i - .5) * GAP, 0] : [(i - (N - 1) / 2) * GAP, 0, 0]);
    }
    /* progress runs one station at a time, with a beat to look at each */
    var head = t * (N - 1);
    var cur = clamp(Math.floor(head), 0, N - 1);
    var frac = ease(clamp(head - cur, 0, 1));

    if (stack) {
      /* the exploded view: the camera drops the length of the system while the
         pieces draw apart, which is the one move that explains an assembly.
         It rides close, because a component held at arm's length reads as a
         box and a component filling the frame reads as equipment. */
      g.cam.dist = lerp(520, 460, Math.sin(t * Math.PI));
      g.cam.y = lerp(pos[0][1], pos[N - 1][1], ease(t));
      g.cam.x = 60;
      g.cam.yaw = lerp(-0.42, 0.42, ease(t));
      g.cam.pitch = 0.04;
    } else {
      g.cam.dist = 560;
      g.cam.x = lerp(pos[0][0], pos[N - 1][0], ease(t));
      g.cam.y = 6;
      g.cam.yaw = lerp(0.20, -0.20, t);
      g.cam.pitch = 0.08;
    }
    g.cam.fov = 660;

    floor(g, stack ? -900 : -170, 1, 'rgba(242,236,225,.10)', 1600, 130);

    /* the run between stations, and the charge moving along it */
    for (i = 0; i < N - 1; i++) {
      var a = pos[i], b = pos[i + 1];
      var done = clamp(head - i, 0, 1);
      g.line(a, b, C.line, 1.2, [5, 7]);
      if (done > 0) {
        g.line(a, [lerp(a[0], b[0], done), lerp(a[1], b[1], done), 0], rgba(A, 0.5), 1.6);
        for (var m = 0; m < 3; m++) {
          var ph = ((t * 2.4 + i * 0.33 + m * 0.33) % 1) * done;
          g.dot([lerp(a[0], b[0], ph), lerp(a[1], b[1], ph), 0],
            2.4, rgba(A, 0.95), rgba(A, 0.34));
        }
      }
    }

    for (i = 0; i < N; i++) {
      var on = clamp(head - i + 1, 0, 1);
      station(g, i, pos[i][0], pos[i][1], pos[i][2], A, on, stack ? 1.1 : 0.95);
      var lab = stack
        ? [pos[i][0] + 190, pos[i][1] + 24, 0]
        : [pos[i][0], pos[i][1] - 190, 0];
      /* the caption has to survive being read over a dark scene, so the live
         one takes the accent at full strength and the rest stay legible white
         rather than the faint grey they were */
      g.tag(lab, STATIONS[i].k, on > 0.5 ? rgba(A, 1) : 'rgba(242,236,225,.72)', 13.5,
        stack ? 'left' : 'center');
      g.tag(stack ? [lab[0], lab[1] - 26, 0] : [lab[0], lab[1] - 30, 0],
        STATIONS[i].n.toUpperCase(),
        on > 0.5 ? 'rgba(242,236,225,.72)' : 'rgba(242,236,225,.34)', 10.5,
        stack ? 'left' : 'center');
    }
    o.step = cur + (frac > 0.5 ? 1 : 0);
  };

  /* ------------------------------------------------------------- a plain chain
     A generic run of stations for the stories that are about information rather
     than hardware: plant to sensor to network to cloud to analysis to decision,
     and the same shape again for a demonstration on service 04. The stations
     are handed in by the page, so the scene knows nothing about either. */
  SCENES.chain = function (g, t, o) {
    var A = o.accent, x = g.x;
    var S = o.stations || [];
    var N = S.length;
    if (!N) return;
    x.fillStyle = 'rgba(13,15,11,1)'; x.fillRect(0, 0, g.W, g.H);

    var GAP = 300;
    var head = t * (N - 1);
    g.cam.dist = 620;
    g.cam.x = lerp(-(N - 1) / 2 * GAP, (N - 1) / 2 * GAP, ease(t));
    g.cam.y = 10;
    g.cam.yaw = lerp(0.26, -0.26, t);
    g.cam.pitch = 0.12;
    g.cam.fov = 640;
    floor(g, -170, 1, 'rgba(242,236,225,.10)', 1600, 130);

    var i, cx;
    for (i = 0; i < N - 1; i++) {
      var a = [(i - (N - 1) / 2) * GAP, 0, 0], b = [(i + 1 - (N - 1) / 2) * GAP, 0, 0];
      var done = clamp(head - i, 0, 1);
      g.line(a, b, C.line, 1.2, [5, 7]);
      if (done > 0) {
        g.line(a, [lerp(a[0], b[0], done), 0, 0], rgba(A, 0.5), 1.6);
        for (var m = 0; m < 3; m++) {
          var ph = ((t * 2.2 + i * 0.31 + m * 0.33) % 1) * done;
          g.dot([lerp(a[0], b[0], ph), 0, 0], 2.4, rgba(A, 0.95), rgba(A, 0.32));
        }
      }
    }
    for (i = 0; i < N; i++) {
      cx = (i - (N - 1) / 2) * GAP;
      var on = clamp(head - i + 1, 0, 1);
      var edge = rgba(A, 0.18 + 0.52 * on);
      /* a plinth, and above it a ring of light that closes as the step is
         reached — enough to read as a stage without pretending to be a thing */
      g.box(cx, -110, 0, 96, 12, 96,
        ['rgba(26,31,22,.95)', 'rgba(18,22,16,.95)', 'rgba(22,26,19,.95)',
         'rgba(22,26,19,.95)', 'rgba(34,40,28,.95)', 'rgba(14,17,12,.95)'], edge);
      var R = 46, steps = 22, closed = Math.max(2, Math.round(steps * on));
      for (var s = 0; s < closed; s++) {
        var a0 = s / steps * TAU + t * 0.6, a1 = (s + 1) / steps * TAU + t * 0.6;
        g.line([cx + Math.cos(a0) * R, -30, Math.sin(a0) * R],
               [cx + Math.cos(a1) * R, -30, Math.sin(a1) * R], rgba(A, 0.30 + 0.45 * on), 1.6);
      }
      g.dot([cx, -30, 0], 4 + 3 * on, rgba(A, 0.35 + 0.6 * on), rgba(A, 0.30 * on));
      g.tag([cx, 62, 0], S[i].k, on > 0.5 ? rgba(A, 1) : 'rgba(242,236,225,.72)', 13.5, 'center');
      if (S[i].n) {
        g.tag([cx, 32, 0], S[i].n,
          on > 0.5 ? 'rgba(242,236,225,.72)' : 'rgba(242,236,225,.34)', 10.5, 'center');
      }
    }
    o.step = clamp(Math.round(head), 0, N - 1);
  };

  /* ============================================================== the flow
     One reading, from the root zone to a decision in the field.

     The chain above stands six equal stations on six equal plinths and pans
     along the row. That is the right drawing for a page about a process; it is
     the wrong one for the agriculture page, where every station is a real thing
     of a different size standing in a real place. So this is built the way the
     hardware scenes on this site are built - out of solid volumes with one lit
     side, not out of outlines - and it is cut as shots. Each beat has its own
     camera: down into a soil pit for the reading, up at a mast for the hop, up
     again at the record, back down to the furrow for the decision. The subject
     stands on the side of the frame the caption has left free, and the ground
     changes underfoot, cut open where the measurement is taken and ruled into a
     grid where it is kept.

     The reading is on screen the whole way: one point of light that leaves the
     roots, climbs the probe, crosses to the mast, drops into the record, is
     compared against the pattern, and comes back down to open a valve over the
     row it started in.
     ========================================================================= */

  var F_TOP = -100;          /* the surface of the field */
  var F_NEAR = -70;          /* the near lip of the soil pit */
  var F_FAR = 40;            /* the face of earth the profile is read off */
  var F_FLOOR = -218;        /* the bottom of the pit */

  /* the faces of a made thing: one side lit, the rest falling away from it */
  function fFaces(a, lit) {
    var m = lit ? 12 : 0;
    return ['rgba(' + (46 + m) + ',' + (53 + m) + ',' + (37 + m) + ',' + (0.97 * a) + ')',
            'rgba(22,26,18,' + (0.97 * a) + ')',
            'rgba(38,44,31,' + (0.97 * a) + ')',
            'rgba(29,34,24,' + (0.97 * a) + ')',
            'rgba(' + (64 + m) + ',' + (74 + m) + ',' + (50 + m) + ',' + (0.97 * a) + ')',
            'rgba(16,19,13,' + (0.97 * a) + ')'];
  }
  /* how far down the row a thing is from the camera, as an alpha */
  function fogAt(cx, camx) { return clamp(1.2 - Math.abs(cx - camx) / 520, 0, 1); }
  /* the shadow a thing casts where it meets the ground, so nothing floats */
  function fPool(g, cx, z, r, A, a) {
    for (var ring = 0; ring < 2; ring++) {
      var r0 = ring ? r * 0.5 : 0.001, r1 = ring ? r : r * 0.5, y = F_TOP + 0.5;
      for (var i = 0; i < 18; i++) {
        var q0 = i / 18 * TAU, q1 = (i + 1) / 18 * TAU;
        g.quad([[cx + Math.cos(q0) * r0, y, z + Math.sin(q0) * r0 * 0.5],
                [cx + Math.cos(q0) * r1, y, z + Math.sin(q0) * r1 * 0.5],
                [cx + Math.cos(q1) * r1, y, z + Math.sin(q1) * r1 * 0.5],
                [cx + Math.cos(q1) * r0, y, z + Math.sin(q1) * r0 * 0.5]],
          rgba(A, (ring ? 0.045 : 0.085) * a), null, 0);
      }
    }
  }
  /* a round body from latitude strips: a fruit, a tank, a pipe seen end on */
  function fBall(g, cx, cy, cz, R, A, a, lit) {
    for (var i = 0; i < 9; i++) {
      var p0 = -Math.PI / 2 + (i / 9) * Math.PI, p1 = -Math.PI / 2 + ((i + 1) / 9) * Math.PI;
      var r0 = Math.cos(p0) * R, r1 = Math.cos(p1) * R;
      var y0 = cy + Math.sin(p0) * R, y1 = cy + Math.sin(p1) * R;
      for (var k = 0; k < 10; k++) {
        var a0 = (k / 10) * TAU, a1 = ((k + 1) / 10) * TAU;
        var sh = 0.5 + 0.5 * Math.cos(a0 - 2.4);     /* the lit side faces the glow */
        g.quad([[cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0],
                [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0],
                [cx + Math.cos(a1) * r1, y1, cz + Math.sin(a1) * r1],
                [cx + Math.cos(a0) * r1, y1, cz + Math.sin(a0) * r1]],
          rgba(A, (0.1 + 0.34 * sh) * a * (lit || 1)), null, 0);
      }
    }
  }
  /* a pipe: a run of longitudinal strips, shaded round */
  function fTube(g, x0, x1, cy, cz, R, a, A) {
    for (var k = 0; k < 12; k++) {
      var a0 = (k / 12) * TAU, a1 = ((k + 1) / 12) * TAU;
      var sh = 0.5 + 0.5 * Math.cos(a0 - 2.0), v = Math.round(20 + 40 * sh);
      g.quad([[x0, cy + Math.sin(a0) * R, cz + Math.cos(a0) * R],
              [x1, cy + Math.sin(a0) * R, cz + Math.cos(a0) * R],
              [x1, cy + Math.sin(a1) * R, cz + Math.cos(a1) * R],
              [x0, cy + Math.sin(a1) * R, cz + Math.cos(a1) * R]],
        'rgba(' + v + ',' + (v + 7) + ',' + Math.round(v * 0.72) + ',' + (0.96 * a) + ')', null, 0);
    }
    g.line([x0, cy + R, cz], [x1, cy + R, cz], 'rgba(214,210,198,' + (0.34 * a) + ')', 1.2);
  }
  /* a leaf: a lanceolate blade about a curved vein, filled, so it reads as a
     leaf and not as a chevron */
  function fLeaf(g, x, y, z, len, lift, dir, A, a, t) {
    var N = 6, pv = null, i;
    var sway = Math.sin(t * 1.6 + x * 0.01) * 0.06;
    function pt(u) {
      return [x + dir * len * u, y + lift * Math.sin(u * 2.4) - len * 0.2 * u * u + len * sway * u * u,
              z + len * 0.14 * u];
    }
    for (i = 0; i <= N; i++) {
      var u = i / N, w = Math.sin(Math.pow(u, 0.66) * Math.PI) * len * 0.44;
      var c = pt(u), nx = -dir * 0.14, p = [c[0] + nx * w, c[1] + w * 0.3, c[2] + w];
      var q = [c[0] + nx * w, c[1] - w * 0.3, c[2] - w];
      if (pv) {
        g.quad([pv[0], p, c, pv[2]], rgba(A, 0.2 * a), null, 0);
        g.quad([pv[1], q, c, pv[2]], rgba(A, 0.12 * a), null, 0);
        g.line(pv[2], c, rgba(A, 0.72 * a), 1.5);
        g.line(pv[0], p, rgba(A, 0.34 * a), 1);
        g.line(pv[1], q, rgba(A, 0.24 * a), 1);
      }
      pv = [p, q, c];
    }
  }
  /* a stem: a tapering solid rather than a stroke */
  function fStem(g, x, y, z, h, lean, w0, A, a, t) {
    var N = 10, pv = null, i;
    var sway = Math.sin(t * 1.4 + x * 0.01) * 6;
    for (i = 0; i <= N; i++) {
      var u = i / N, w = w0 * (1 - u * 0.66);
      var c = [x + Math.sin(u * 1.5) * lean + sway * u * u, y + h * u, z];
      if (pv) {
        g.quad([[pv[0] - pv[1], pv[2], z], [c[0] - w, c[1], z], [c[0] + w, c[1], z], [pv[0] + pv[1], pv[2], z]],
          rgba(A, 0.3 * a), null, 0);
        g.line([pv[0] + pv[1], pv[2], z], [c[0] + w, c[1], z], rgba(A, 0.78 * a), 1.2);
        g.line([pv[0] - pv[1], pv[2], z], [c[0] - w, c[1], z], rgba(A, 0.42 * a), 1.2);
      }
      pv = [c[0], w, c[1]];
    }
    return pv;
  }

  /* --------------------------------------------------------------- the pit
     A soil profile pit: a bounded cut in the field with its end walls and its
     floor showing, so the root zone can be looked at rather than described.
     Bounded on purpose - an unbounded cut fills the frame with a slab. */
  function fPit(g, cx, half, A, a) {
    var i, x0 = cx - half, x1 = cx + half;
    var BANDS = [[0, 34, '40,37,28'], [34, 66, '32,30,24'], [66, 96, '26,25,20'], [96, 118, '21,21,17']];
    for (i = 0; i < BANDS.length; i++) {
      var b = BANDS[i], y0 = F_TOP - b[0], y1 = F_TOP - b[1];
      g.quad([[x0, y0, F_FAR], [x1, y0, F_FAR], [x1, y1, F_FAR], [x0, y1, F_FAR]],
        'rgba(' + b[2] + ',' + (0.98 * a) + ')', null, 0);
      if (i) g.line([x0, y0, F_FAR - 0.4], [x1, y0, F_FAR - 0.4], 'rgba(214,210,198,' + (0.09 * a) + ')', 1);
    }
    /* the end walls, which are what make it a pit and not a backdrop */
    for (i = -1; i <= 1; i += 2) {
      var ex = i < 0 ? x0 : x1;
      g.quad([[ex, F_TOP, F_FAR], [ex, F_TOP, F_NEAR], [ex, F_FLOOR, F_NEAR], [ex, F_FLOOR, F_FAR]],
        'rgba(' + (i < 0 ? '31,27,20' : '25,22,17') + ',' + (0.98 * a) + ')', null, 0);
      g.line([ex, F_TOP, F_FAR], [ex, F_TOP, F_NEAR], rgba(A, 0.24 * a), 1.3);
    }
    g.quad([[x0, F_FLOOR, F_FAR], [x1, F_FLOOR, F_FAR], [x1, F_FLOOR, F_NEAR], [x0, F_FLOOR, F_NEAR]],
      'rgba(19,17,13,.98)', null, 0);
    g.quad([[x0, F_TOP - 118, F_FAR], [x1, F_TOP - 118, F_FAR], [x1, F_FLOOR, F_FAR], [x0, F_FLOOR, F_FAR]],
      'rgba(21,19,15,.98)', null, 0);
    /* stones and old root traces, so the earth is earth */
    for (i = 0; i < 9; i++) {
      var sx = x0 + ((i * 97) % (half * 2)), sy = F_TOP - 18 - ((i * 53) % 94);
      g.dot([sx, sy, F_FAR - 1], 1.1 + (i % 3) * 0.7, 'rgba(214,210,198,' + ((0.1 + (i % 3) * 0.04) * a) + ')', null);
    }
    /* the lip: the brightest line in the shot, because it is where the two
       halves of the picture meet */
    g.line([x0, F_TOP, F_FAR], [x1, F_TOP, F_FAR], rgba(A, 0.46 * a), 1.8);
    g.line([x0, F_TOP, F_NEAR], [x1, F_TOP, F_NEAR], 'rgba(214,210,198,' + (0.16 * a) + ')', 1.2);
  }

  /* -------------------------------------------------------------- 01 plant
     What the reading is about, at the distance you would crouch to look at it,
     with its roots in the wall of the cut. */
  function fPlant(g, cx, A, on, a, t) {
    var i, Z = F_FAR, H = 306, W = F_FAR - 3;
    fPit(g, cx, 190, A, a);
    /* the root system, taken down the face of the cut */
    for (i = -5; i <= 5; i++) {
      if (!i) continue;
      var s = i / Math.abs(i), n = Math.abs(i);
      var rx = cx + s * (12 + n * 17), ry = F_TOP - 10 - n * 9 - (n % 2) * 6;
      g.line([cx, F_TOP - 2, W], [rx, ry, W], rgba(A, (0.4 - n * 0.045) * a), 2.4 - n * 0.28);
      g.line([rx, ry, W], [rx + s * 14, ry - 15, W], rgba(A, (0.24 - n * 0.03) * a), 1.3);
      g.line([rx + s * 14, ry - 15, W], [rx + s * 23, ry - 27, W], rgba(A, 0.13 * a), 1);
      if (n % 2) g.line([rx + s * 6, ry - 7, W], [rx - s * 5, ry - 22, W], rgba(A, 0.11 * a), 1);
    }
    g.line([cx, F_TOP - 2, W], [cx - 4, F_TOP - 78, W], rgba(A, 0.34 * a), 2.2);
    g.line([cx - 4, F_TOP - 78, W], [cx + 5, F_TOP - 106, W], rgba(A, 0.2 * a), 1.4);
    /* the plant itself: a solid stem, five leaves, one fruit */
    fStem(g, cx, F_TOP, Z, H, 18, 9, A, a, t);
    for (i = 0; i < 7; i++) {
      var lu = 0.2 + i * 0.115, ly = F_TOP + H * lu, lx = cx + Math.sin(lu * 1.5) * 18;
      fLeaf(g, lx, ly, Z + (i % 3 - 1) * 14, 74 - i * 6, 20 - i * 2, i % 2 ? -1 : 1,
        A, a * (0.66 + 0.34 * on), t);
    }
    /* the fruit, hung off the stem on its own stalk rather than floating beside it */
    var f1 = [cx + 44, F_TOP + H * 0.36, Z + 20], f2 = [cx - 34, F_TOP + H * 0.58, Z + 26];
    g.line([cx + 8, f1[1] + 34, Z + 4], [f1[0] - 4, f1[1] + 24, f1[2]], rgba(A, 0.6 * a), 1.8);
    g.line([cx - 6, f2[1] + 26, Z + 6], [f2[0] + 3, f2[1] + 16, f2[2]], rgba(A, 0.5 * a), 1.5);
    fBall(g, f1[0], f1[1], f1[2], 30, A, a, 1);
    fBall(g, f2[0], f2[1], f2[2], 19, A, a * 0.85, 1);
    /* the rest of the row, which says this is a crop and not a specimen */
    for (i = -2; i <= 2; i++) {
      if (!i) continue;
      var nx = cx + i * 172, nz = Z + 150 + Math.abs(i) * 110, na = a * (0.4 - Math.abs(i) * 0.1);
      fStem(g, nx, F_TOP, nz, 190, 12, 5, A, na, t);
      fLeaf(g, nx, F_TOP + 74, nz, 52, 14, i > 0 ? 1 : -1, A, na * 0.9, t);
      fLeaf(g, nx, F_TOP + 122, nz, 44, 12, i > 0 ? -1 : 1, A, na * 0.8, t);
      fLeaf(g, nx, F_TOP + 158, nz, 34, 10, i > 0 ? 1 : -1, A, na * 0.7, t);
    }
    /* and two more standing between the reader and the cut, dark and soft,
       which is what gives the shot a foreground to look past */
    for (i = 0; i < 2; i++) {
      var gx2 = cx - 330 - i * 280, gz = -150 - i * 34, ga = a * (0.22 - i * 0.07);
      fStem(g, gx2, F_TOP, gz, 250, 14, 8, A, ga, t);
      for (var k = 0; k < 6; k++) {
        fLeaf(g, gx2 + Math.sin(k * 0.4) * 12, F_TOP + 52 + k * 36, gz + (k % 2 ? 18 : -18),
          96 - k * 9, 24 - k * 3, k % 2 ? -1 : 1, A, ga * (1 - k * 0.1), t);
      }
    }
    /* the reading, leaving the root zone */
    var ph = (t * 1.25) % 1;
    g.dot([cx, F_TOP - 92 + ph * 90, W - 2], 3.6 + 1.8 * on, rgba(A, (0.45 + 0.55 * on) * a), rgba(A, 0.42 * a));
  }

  /* ------------------------------------------------------------- 02 sensor
     The probe in the root zone and the unit it reports to, with the five values
     the page names arriving one after another. */
  function fProbe(g, cx, A, on, a, t) {
    var i, W = F_FAR - 3, ux = cx + 132, uy = F_TOP + 150;
    fPit(g, cx, 190, A, a);
    /* the probe: a steel rod pushed into the root zone, its head at the surface */
    g.quad([[cx - 74, F_TOP + 12, W], [cx - 62, F_TOP + 12, W], [cx - 62, F_TOP - 88, W], [cx - 74, F_TOP - 88, W]],
      'rgba(150,148,138,' + (0.7 * a) + ')', null, 0);
    g.quad([[cx - 74, F_TOP - 88, W], [cx - 62, F_TOP - 88, W], [cx - 68, F_TOP - 110, W], [cx - 68, F_TOP - 110, W]],
      'rgba(168,166,156,' + (0.7 * a) + ')', null, 0);
    g.line([cx - 74, F_TOP + 12, W - 1], [cx - 74, F_TOP - 88, W - 1], 'rgba(214,210,198,' + (0.5 * a) + ')', 1.2);
    for (i = 1; i <= 3; i++) {
      var ry = F_TOP - 16 - i * 22, lit = clamp(on * 3 - i * 0.4, 0, 1);
      g.line([cx - 86, ry, W - 1], [cx - 50, ry, W - 1], rgba(A, (0.2 + 0.55 * lit) * a), 1.6);
      g.dot([cx - 50, ry, W - 1], 1.6 + lit, rgba(A, (0.3 + 0.55 * lit) * a), null);
    }
    g.box(cx - 68, F_TOP + 26, 10, 26, 30, 22, fFaces(a, 1), rgba(A, 0.4 * a));
    /* the unit on its post: the product itself, standing on solid ground */
    fPool(g, ux, 90, 96, A, a);
    g.box(ux, F_TOP + 56, 90, 18, 116, 18, fFaces(a, 0), rgba(A, 0.2 * a));
    g.box(ux, uy, 90, 124, 142, 46, fFaces(a, 1), rgba(A, 0.5 * a));
    /* its lid is a solar panel, which is how the page says it is powered */
    g.quad([[ux - 68, uy + 71, 67], [ux + 68, uy + 71, 67], [ux + 58, uy + 87, 113], [ux - 58, uy + 87, 113]],
      'rgba(34,47,68,' + (0.96 * a) + ')', rgba(A, 0.5 * a), 1.3);
    for (i = 1; i < 3; i++) {
      g.line([ux - 68 + i * 45, uy + 71, 67], [ux - 58 + i * 39, uy + 87, 113], 'rgba(168,188,216,' + (0.24 * a) + ')', 1);
    }
    /* the face: a screen that fills as the values land */
    g.quad([[ux - 44, uy - 6, 66.6], [ux + 44, uy - 6, 66.6], [ux + 44, uy + 48, 66.6], [ux - 44, uy + 48, 66.6]],
      'rgba(14,17,11,.96)', rgba(A, 0.5 * a), 1.2);
    for (i = 0; i < 3; i++) {
      g.line([ux - 35, uy + 9 + i * 14, 66.2], [ux - 35 + (56 - i * 15) * (0.3 + 0.7 * on), uy + 9 + i * 14, 66.2],
        rgba(A, 0.7 * a), 2.2);
    }
    g.dot([ux - 28, uy - 26, 66.2], 2.8, rgba(A, (0.3 + 0.65 * on) * a), rgba(A, 0.34 * a));
    g.dot([ux - 10, uy - 26, 66.2], 2.4, 'rgba(214,210,198,' + (0.42 * a) + ')', null);
    /* the cable between probe and unit, hanging the way a cable hangs */
    var pv = null;
    for (i = 0; i <= 12; i++) {
      var u = i / 12;
      var pt = [lerp(cx - 68, ux - 46, u), lerp(F_TOP + 42, uy - 56, u) - Math.sin(u * Math.PI) * 44, lerp(14, 74, u)];
      if (pv) g.line(pv, pt, 'rgba(214,210,198,' + (0.36 * a) + ')', 2);
      pv = pt;
    }
    /* the five values the page names, arriving in order */
    var NAMES = ['MOISTURE', 'TEMP', 'pH', 'EC', 'NPK'];
    /* the readout, hung off the unit rather than floating beside it */
    g.line([ux + 36, uy + 62, 90], [ux + 62, uy + 96, 90], rgba(A, 0.3 * a), 1.2);
    g.line([ux + 62, uy + 90, 90], [ux + 62, uy + 96 + 4 * 30 + 12, 90], rgba(A, 0.34 * a), 1.2);
    for (i = 0; i < 5; i++) {
      var lt = clamp(on * 6 - i * 1.1, 0, 1), vy = uy + 96 + i * 30;
      g.quad([[ux + 62, vy - 10, 90], [ux + 62 + 60 * lt, vy - 10, 90],
              [ux + 62 + 60 * lt, vy + 10, 90], [ux + 62, vy + 10, 90]], rgba(A, 0.18 * a * lt), null, 0);
      g.line([ux + 62, vy - 10, 90], [ux + 62, vy + 10, 90], rgba(A, (0.24 + 0.6 * lt) * a), 1.8);
      g.tag([ux + 132, vy, 90], NAMES[i], rgba(A, (0.2 + 0.7 * lt) * a), 11, 'left');
    }
  }

  /* ------------------------------------------------------------ 03 network
     A mast tall enough to clear a canopy, the hop leaving it, and a second mast
     out in the haze to say how far a hop goes. */
  function fMast(g, cx, A, on, a, t) {
    var i, k, H = 380, pl = null, pr = null;
    fPool(g, cx, 0, 86, A, a);
    /* the legs, drawn as solids so the mast has a thickness */
    for (i = 0; i <= 14; i++) {
      var u = i / 14, y = F_TOP + H * u, w = 34 - u * 21;
      var L = [cx - w, y, 0], R = [cx + w, y, 0];
      if (pl) {
        g.quad([[pl[0] - 3, pl[1], 0], [L[0] - 3, y, 0], [L[0] + 3, y, 0], [pl[0] + 3, pl[1], 0]],
          'rgba(58,66,46,' + (0.96 * a) + ')', null, 0);
        g.quad([[pr[0] - 3, pr[1], 0], [R[0] - 3, y, 0], [R[0] + 3, y, 0], [pr[0] + 3, pr[1], 0]],
          'rgba(40,46,32,' + (0.96 * a) + ')', null, 0);
        g.line(pl, R, 'rgba(214,210,198,' + (0.24 * a) + ')', 1.1);
        g.line(pr, L, 'rgba(214,210,198,' + (0.18 * a) + ')', 1.1);
        g.line(L, R, 'rgba(214,210,198,' + (0.12 * a) + ')', 1);
      }
      pl = [L[0], y]; pr = [R[0], y];
    }
    /* guys, because a mast this thin is guyed */
    g.line([cx - 18, F_TOP + H * 0.68, 0], [cx - 150, F_TOP, 60], 'rgba(214,210,198,' + (0.17 * a) + ')', 1);
    g.line([cx + 18, F_TOP + H * 0.68, 0], [cx + 150, F_TOP, -60], 'rgba(214,210,198,' + (0.17 * a) + ')', 1);
    /* the gateway on the mast, and the whip above it */
    g.box(cx + 48, F_TOP + 150, 0, 54, 70, 34, fFaces(a, 1), rgba(A, 0.48 * a));
    g.quad([[cx + 30, F_TOP + 152, -17.6], [cx + 66, F_TOP + 152, -17.6],
            [cx + 66, F_TOP + 174, -17.6], [cx + 30, F_TOP + 174, -17.6]],
      rgba(A, (0.1 + 0.26 * on) * a), rgba(A, 0.42 * a), 1.1);
    g.dot([cx + 38, F_TOP + 138, -17.6], 2.4, rgba(A, (0.3 + 0.6 * on) * a), rgba(A, 0.3 * a));
    g.line([cx, F_TOP + H, 0], [cx, F_TOP + H + 64, 0], 'rgba(214,210,198,' + (0.66 * a) + ')', 2.4);
    g.dot([cx, F_TOP + H + 66, 0], 4, rgba(A, 0.95 * a), rgba(A, 0.5 * a));
    /* the hop: rings off the whip, then a packet running away down the row */
    for (k = 0; k < 3; k++) {
      var wp = (t * 1.05 + k * 0.34) % 1, R2 = 20 + wp * 210;
      var col = rgba(A, 0.44 * a * (1 - wp) * (0.3 + 0.7 * on)), pv = null;
      for (i = 0; i <= 20; i++) {
        var an = -1.08 + (i / 20) * 2.16;
        var pt = [cx + Math.sin(an) * R2, F_TOP + H + 66 + Math.cos(an) * R2 * 0.5, 0];
        if (pv) g.line(pv, pt, col, 1.4);
        pv = pt;
      }
    }
    var pk = (t * 0.8) % 1;
    g.dot([cx + 80 + pk * 420, F_TOP + H + 54 - pk * 64, -40], 3,
      rgba(A, 0.9 * a * on * (1 - pk * 0.5)), rgba(A, 0.36 * a * on));
    /* the far mast, which is what "kilometres" looks like */
    var fx = cx + 620;
    g.line([fx, F_TOP, 900], [fx, F_TOP + 210, 900], 'rgba(214,210,198,' + (0.14 * a) + ')', 2);
    g.line([fx - 14, F_TOP + 206, 900], [fx + 14, F_TOP + 206, 900], 'rgba(214,210,198,' + (0.11 * a) + ')', 1.3);
    g.dot([fx, F_TOP + 216, 900], 1.8, rgba(A, 0.3 * a), null);
  }

  /* ------------------------------------------------------------- 04 record
     Not a stack of slabs: a solid column of a year of readings, tall enough
     that the camera has to look up at it, with this week lit near the top. */
  function fRecord(g, cx, A, on, a, t) {
    var i, k, H = 430, W = 104, D = 76, N = 52, band = (t * 0.4 + 0.06) % 1;
    fPool(g, cx, 0, 150, A, a);
    /* the four posts the stack is held in */
    for (i = 0; i < 4; i++) {
      var sx = (i < 2 ? -1 : 1) * (W + 10), sz = (i % 2 ? -1 : 1) * (D + 10);
      g.box(cx + sx, F_TOP + H / 2, sz, 14, H, 14, fFaces(a, i > 1), rgba(A, 0.2 * a));
    }
    /* every reading the site has sent, one plate each, oldest at the bottom.
       A year of them is a solid thing you can stand in front of, which is the
       whole argument of this beat. */
    for (i = 0; i < N; i++) {
      var u = i / N, y = F_TOP + 22 + u * (H - 46);
      var near = clamp(1 - Math.abs(u - band) * 8, 0, 1);
      var w = W * (0.62 + 0.36 * (0.5 + 0.5 * Math.sin(i * 1.73 + Math.sin(i * 0.37) * 2)));
      var lit = (0.11 + 0.5 * near) * on + 0.05;
      g.quad([[cx - w, y, -D], [cx + w, y, -D], [cx + w, y + 5, -D], [cx - w, y + 5, -D]],
        rgba(A, lit * a), null, 0);
      g.quad([[cx - w, y + 5, -D], [cx + w, y + 5, -D], [cx + w, y + 5, D], [cx - w, y + 5, D]],
        rgba(A, lit * 0.5 * a), null, 0);
      g.line([cx - w, y, -D - 0.4], [cx + w, y, -D - 0.4], rgba(A, (0.2 + 0.7 * near * on) * a), near > 0.4 ? 2 : 1);
      if (near > 0.5) {
        g.line([cx - w, y, D], [cx + w, y, D], rgba(A, 0.4 * near * a), 1.4);
        for (k = -1; k <= 1; k += 2) g.line([cx + k * w, y, -D], [cx + k * w, y, D], rgba(A, 0.3 * near * a), 1);
      }
    }
    /* the scale down the side, so the stack is a year and not a decoration */
    for (i = 0; i <= 4; i++) {
      var ty = F_TOP + 30 + i * ((H - 62) / 4);
      g.line([cx + W + 22, ty, -D], [cx + W + 46, ty, -D], 'rgba(214,210,198,' + (0.26 * a) + ')', 1.4);
    }
    g.line([cx + W + 22, F_TOP + 30, -D], [cx + W + 22, F_TOP + H - 32, -D], 'rgba(214,210,198,' + (0.2 * a) + ')', 1);
    g.tag([cx + W + 54, F_TOP + H - 32, -D], 'NOW', rgba(A, 0.62 * a), 10.5, 'left');
    g.tag([cx + W + 54, F_TOP + 30, -D], 'A YEAR AGO', 'rgba(242,236,225,' + (0.34 * a) + ')', 10.5, 'left');
    /* today's reading, arriving on top of the stack */
    var drop = (t * 0.9) % 1;
    g.quad([[cx - W * 0.8, F_TOP + H - 18 + (1 - drop) * 60, -D], [cx + W * 0.8, F_TOP + H - 18 + (1 - drop) * 60, -D],
            [cx + W * 0.8, F_TOP + H - 13 + (1 - drop) * 60, -D], [cx - W * 0.8, F_TOP + H - 13 + (1 - drop) * 60, -D]],
      rgba(A, 0.8 * a * on), null, 0);
    g.dot([cx, F_TOP + H + 46, -D], 3.4 + 2 * on, rgba(A, (0.45 + 0.55 * on) * a), rgba(A, 0.45 * a));
  }

  /* ----------------------------------------------------------- 05 analysis
     Two seasons as two ribbons in space, and the volume between them where they
     stop agreeing: the comparison drawn as a shape rather than stated. */
  function fRibbon(g, cx, A, on, a, t) {
    var i, N = 32, W = 310, H = 250, open = clamp(on * 1.35, 0, 1);
    fPool(g, cx, 0, 150, A, a);
    function past(u) { return 0.4 + 0.3 * Math.sin(u * Math.PI * 1.75); }
    function now(u) { return past(u) - 0.52 * Math.max(0, u - 0.48) * open; }
    var pA = null, pB = null, pAt = null, pBt = null;
    for (i = 0; i <= N; i++) {
      var u = i / N, x = cx - W + 2 * W * u;
      var ya = F_TOP + 56 + H * past(u), yb = F_TOP + 56 + H * now(u);
      var A1 = [x, ya, 62], A2 = [x, ya + 12, 62], B1 = [x, yb, -62], B2 = [x, yb + 12, -62];
      if (pA) {
        var gap = clamp((past(u) - now(u)) * 3.2, 0, 1);
        if (gap > 0.02) g.quad([pA, A1, B1, pB], rgba(A, 0.16 * a * gap), null, 0);
        g.quad([pAt, A2, A1, pA], 'rgba(150,148,138,' + (0.2 * a) + ')', null, 0);
        g.quad([pBt, B2, B1, pB], rgba(A, 0.5 * a), null, 0);
        g.line(pA, A1, 'rgba(214,210,198,' + (0.44 * a) + ')', 1.3);
        g.line(pB, B1, rgba(A, 0.95 * a), 2);
      }
      pA = A1; pB = B1; pAt = A2; pBt = B2;
      if (i % 4 === 0) g.line([x, F_TOP + 34, 0], [x, F_TOP + 46, 0], 'rgba(214,210,198,' + (0.14 * a) + ')', 1);
    }
    g.line([cx - W, F_TOP + 40, 0], [cx + W, F_TOP + 40, 0], 'rgba(214,210,198,' + (0.18 * a) + ')', 1.2);
    /* where they part: a mark, and a line down to the ground */
    var mu = 0.86, mx = cx - W + 2 * W * mu, my = F_TOP + 56 + H * now(mu);
    g.line([mx, my, -62], [mx, F_TOP + 4, -62], rgba(A, 0.38 * a), 1.2, [3, 4]);
    for (i = 0; i < 18; i++) {
      var q0 = i / 18 * TAU, q1 = (i + 1) / 18 * TAU;
      g.line([mx + Math.cos(q0) * 17, my + Math.sin(q0) * 17, -62],
             [mx + Math.cos(q1) * 17, my + Math.sin(q1) * 17, -62], rgba(A, (0.34 + 0.5 * on) * a), 1.6);
    }
    g.dot([mx, my, -63], 3.4, rgba(A, 0.95 * a), rgba(A, 0.45 * a));
    g.tag([mx + 22, my + 24, -62], 'TODAY', rgba(A, 0.85 * a), 11, 'left');
    g.tag([cx - W - 14, F_TOP + 56 + H * past(0) + 20, 62], 'THE PATTERN',
      'rgba(242,236,225,' + (0.42 * a) + ')', 11, 'right');
  }

  /* ----------------------------------------------------------- 06 decision
     The valve opens, water reaches the row the reading came from, and the crop
     that opened the story is standing in it. */
  function fValve(g, cx, A, on, a, t) {
    var i, k, py = F_TOP + 76, PZ = -30, R = 19, open = ease(on);
    fPool(g, cx, 0, 210, A, a);
    fTube(g, cx - 330, cx - 46, py, PZ, R, a, A);
    fTube(g, cx + 46, cx + 330, py, PZ, R, a, A);
    for (i = -1; i <= 1; i += 2) {
      g.box(cx + i * 54, py, PZ, 12, 54, 54, fFaces(a, i < 0), rgba(A, 0.3 * a));
      g.box(cx + i * 262, py - 44, PZ, 18, 88, 18, fFaces(a, 0), rgba(A, 0.18 * a));
    }
    g.box(cx, py, PZ, 86, 72, 72, fFaces(a, 1), rgba(A, 0.5 * a));
    /* the lever: across the line while it is shut, along it once the decision
       has been made. A quarter turn is the whole of what "something changes"
       looks like on a farm. */
    g.box(cx, py + 48, PZ, 14, 32, 14, fFaces(a, 1), rgba(A, 0.3 * a));
    var an = lerp(-1.42, -0.08, open);
    var lx = cx + Math.cos(an) * 82, lz = PZ + Math.sin(an) * 82;
    g.line([cx - Math.cos(an) * 16, py + 62, PZ - Math.sin(an) * 16], [lx, py + 62, lz],
      rgba(A, (0.45 + 0.45 * on) * a), 5);
    g.dot([lx, py + 62, lz], 3.8, rgba(A, (0.5 + 0.45 * on) * a), rgba(A, 0.3 * a));
    /* the risers, and the water they throw once the line is live */
    for (k = -2; k <= 2; k++) {
      if (!k) continue;
      var rx = cx + k * 152;
      g.box(rx, py + 36, PZ, 9, 72, 9, fFaces(a, 0), rgba(A, 0.22 * a));
      g.box(rx, py + 78, PZ, 22, 14, 22, fFaces(a, 1), rgba(A, 0.36 * a));
      for (i = 0; i < 10; i++) {
        var u = (t * 1.35 + i * 0.1 + k * 0.07) % 1, dir = (i % 2) ? 1 : -1;
        g.dot([rx + dir * u * 104, py + 80 + Math.sin(u * Math.PI) * 48 - u * u * 40, PZ + u * 132],
          2.2, rgba(A, 0.72 * a * on * (1 - u * 0.35)), rgba(A, 0.2 * a * on));
      }
    }
    /* the furrow, wet where the water has reached */
    g.quad([[cx - 340, F_TOP + 1, 40], [cx + 340, F_TOP + 1, 40],
            [cx + 340, F_TOP + 1, 112], [cx - 340, F_TOP + 1, 112]],
      rgba(A, (0.04 + 0.11 * on) * a), null, 0);
    g.line([cx - 340, F_TOP + 2, 76], [cx + 340, F_TOP + 2, 76], rgba(A, (0.14 + 0.4 * on) * a), 2.4);
    /* and the row the reading came from, standing in it: the story closes on
       the same plant it opened on */
    for (k = -2; k <= 2; k++) {
      var sx = cx + k * 148, sh = (150 + (k % 2 ? 22 : 0)) * (0.62 + 0.38 * on);
      fStem(g, sx, F_TOP, 150, sh, 11, 5, A, a, t);
      fLeaf(g, sx + 5, F_TOP + sh * 0.44, 150, 62, 20, k % 2 ? -1 : 1, A, a * (0.55 + 0.45 * on), t);
      fLeaf(g, sx - 2, F_TOP + sh * 0.72, 150, 50, 16, k % 2 ? 1 : -1, A, a * (0.5 + 0.5 * on), t);
      if (!(k % 2)) fBall(g, sx + 22, F_TOP + sh * 0.4, 164, 16, A, a * (0.4 + 0.6 * on), 1);
    }
  }

  /* --------------------------------------------- the pieces the demo needs
     The same journey told for a demonstration: the five values on an instrument
     plate, the dashboard they land on, and the one thing the room takes away. */
  function fPlate(g, cx, A, on, a, t) {
    var i, W = 150, y0 = F_TOP + 96, y1 = F_TOP + 330;
    fPool(g, cx, 0, 110, A, a);
    g.box(cx, F_TOP + 50, 0, 22, 100, 22, fFaces(a, 0), rgba(A, 0.2 * a));
    g.box(cx, (y0 + y1) / 2, 0, W * 2, y1 - y0, 22, fFaces(a, 1), rgba(A, 0.48 * a));
    var fz = -12.4;
    g.quad([[cx - W + 14, y0 + 16, fz], [cx + W - 14, y0 + 16, fz],
            [cx + W - 14, y1 - 18, fz], [cx - W + 14, y1 - 18, fz]], 'rgba(13,16,11,.96)', rgba(A, 0.3 * a), 1.1);
    var NAMES = ['MOISTURE', 'TEMPERATURE', 'pH', 'EC', 'NPK'];
    for (i = 0; i < 5; i++) {
      var lt = clamp(on * 6 - i * 1.1, 0, 1), ry = y1 - 64 - i * 38;
      g.tag([cx - W + 26, ry + 15, fz - 0.4], NAMES[i], rgba(A, (0.3 + 0.6 * lt) * a), 11, 'left');
      g.line([cx - W + 26, ry - 6, fz - 0.4], [cx + W - 26, ry - 6, fz - 0.4], 'rgba(214,210,198,' + (0.1 * a) + ')', 1);
      var wd = (W * 1.85) * (0.3 + 0.55 * ((i * 0.37 + 0.2) % 1)) * lt;
      g.quad([[cx - W + 26, ry - 12, fz - 0.8], [cx - W + 26 + wd, ry - 12, fz - 0.8],
              [cx - W + 26 + wd, ry, fz - 0.8], [cx - W + 26, ry, fz - 0.8]], rgba(A, 0.6 * a), null, 0);
    }
  }
  function fScreen(g, cx, A, on, a, t) {
    var i, W = 170, y0 = F_TOP + 104, y1 = F_TOP + 330, fz = -15.6;
    fPool(g, cx, 0, 120, A, a);
    g.box(cx, F_TOP + 54, 0, 26, 108, 26, fFaces(a, 0), rgba(A, 0.2 * a));
    g.box(cx, F_TOP + 6, 0, 130, 14, 90, fFaces(a, 0), rgba(A, 0.18 * a));
    g.box(cx, (y0 + y1) / 2, 0, W * 2, y1 - y0, 28, fFaces(a, 1), rgba(A, 0.5 * a));
    g.quad([[cx - W + 16, y0 + 18, fz], [cx + W - 16, y0 + 18, fz],
            [cx + W - 16, y1 - 20, fz], [cx - W + 16, y1 - 20, fz]], 'rgba(12,15,10,.97)', rgba(A, 0.3 * a), 1.1);
    for (i = 0; i < 7; i++) {
      var bh = (34 + ((i * 23 + 13) % 96)) * (0.22 + 0.78 * on), bx = cx - 128 + i * 40;
      g.quad([[bx, y0 + 40, fz - 0.6], [bx + 26, y0 + 40, fz - 0.6],
              [bx + 26, y0 + 40 + bh, fz - 0.6], [bx, y0 + 40 + bh, fz - 0.6]],
        rgba(A, (0.2 + 0.09 * i) * a), rgba(A, 0.5 * a), 1);
    }
    g.line([cx - W + 26, y0 + 38, fz - 0.6], [cx + W - 26, y0 + 38, fz - 0.6], rgba(A, 0.4 * a), 1.3);
    g.line([cx - W + 26, y1 - 34, fz - 0.6], [cx + W - 26, y1 - 34, fz - 0.6], rgba(A, 0.2 * a), 1);
    g.dot([cx + W - 44, y1 - 46, fz - 0.6], 2.4, rgba(A, (0.3 + 0.6 * on) * a), rgba(A, 0.3 * a));
  }
  function fInsight(g, cx, A, on, a, t) {
    var i, W = 240, H = 200, prev = null, pt2 = null;
    fPool(g, cx, 0, 140, A, a);
    function cv(u) { return F_TOP + 84 + H * (0.16 + 0.62 * u + 0.13 * Math.sin(u * Math.PI * 2.4)); }
    for (i = 0; i <= 30; i++) {
      var u = i / 30, x = cx - W + 2 * W * u, y = cv(u), p = [x, y, -16], q = [x, y + 13, -16];
      if (prev) {
        g.quad([pt2, q, p, prev], rgba(A, 0.42 * a), null, 0);
        g.line(prev, p, rgba(A, 0.95 * a), 1.6);
      }
      prev = p; pt2 = q;
      if (i % 5 === 0) g.line([x, F_TOP + 68, -16], [x, F_TOP + 80, -16], 'rgba(214,210,198,' + (0.14 * a) + ')', 1);
    }
    g.line([cx - W, F_TOP + 74, -16], [cx + W, F_TOP + 74, -16], 'rgba(214,210,198,' + (0.18 * a) + ')', 1.2);
    var mu = 0.64, mx = cx - W + 2 * W * mu, my = cv(mu);
    for (i = 0; i < 20; i++) {
      var q0 = i / 20 * TAU, q1 = (i + 1) / 20 * TAU;
      g.line([mx + Math.cos(q0) * 21, my + Math.sin(q0) * 21, -16],
             [mx + Math.cos(q1) * 21, my + Math.sin(q1) * 21, -16], rgba(A, (0.34 + 0.5 * on) * a), 1.6);
    }
    g.dot([mx, my, -17], 3.6, rgba(A, 0.95 * a), rgba(A, 0.5 * a));
    g.line([mx + 22, my + 22, -16], [mx + 78, my + 74, -16], rgba(A, 0.5 * a), 1.5);
    g.line([mx + 78, my + 74, -16], [mx + 168, my + 74, -16], rgba(A, 0.5 * a), 1.5);
    g.tag([mx + 86, my + 92, -16], 'ACT ON THIS', rgba(A, (0.35 + 0.55 * on) * a), 11, 'left');
  }

  var FLOW = {
    plant: fPlant, probe: fProbe, radio: fMast, cloud: fRecord,
    ai: fRibbon, act: fValve, reading: fPlate, screen: fScreen, insight: fInsight
  };
  /* the shot each beat is seen in: how far back the camera stands, how high,
     how far it tips down, how far round, and how far to one side of its
     subject - the sign of that last one puts the drawing opposite the caption,
     which alternates side down the page */
  var SHOT = {
    plant:   { d: 410, y: 12, p: 0.13, w: 0.20, x: -250, h: 396 },
    probe:   { d: 500, y: 58, p: 0.13, w: -0.16, x: 250, h: 418 },
    radio:   { d: 580, y: 120, p: 0.06, w: 0.18, x: -240, h: 536 },
    cloud:   { d: 580, y: 136, p: 0.03, w: -0.16, x: 240, h: 552 },
    ai:      { d: 560, y: 78, p: 0.09, w: 0.18, x: -240, h: 352 },
    act:     { d: 560, y: 56, p: 0.10, w: -0.16, x: 240, h: 272 },
    reading: { d: 540, y: 86, p: 0.08, w: 0.18, x: -240, h: 400 },
    screen:  { d: 570, y: 90, p: 0.08, w: -0.16, x: 240, h: 402 },
    insight: { d: 580, y: 70, p: 0.09, w: 0.18, x: -240, h: 326 }
  };

  /* ------------------------------------------------------------- the field
     The ground the row stands on: ruled like the floors the rest of the site
     uses, opened where a pit has been dug, and closed off at the far edge by a
     treeline so the frame has a horizon instead of an edge. */
  function fField(g, A, camx, pits) {
    var was = g.meas; g.meas = null;
    var i, j, x, z, SP = 1900, ST = 150;
    var x0 = Math.floor((camx - SP) / ST) * ST, x1 = camx + SP;
    function inPit(x) {
      for (j = 0; j < pits.length; j++) if (x > pits[j] - 190 && x < pits[j] + 190) return true;
      return false;
    }
    for (x = x0; x <= x1; x += ST) {
      if (inPit(x)) {
        g.line([x, F_TOP, -SP], [x, F_TOP, F_NEAR], 'rgba(242,236,225,.09)', 1);
        g.line([x, F_TOP, F_FAR], [x, F_TOP, SP], 'rgba(242,236,225,.09)', 1);
      } else {
        g.line([x, F_TOP, -SP], [x, F_TOP, SP], 'rgba(242,236,225,.09)', 1);
      }
    }
    for (z = -SP; z <= SP; z += ST) {
      if (z > F_NEAR && z < F_FAR) {
        var cut = pits.slice().sort(function (p, q) { return p - q; });
        var from = x0;
        for (j = 0; j < cut.length; j++) {
          if (cut[j] + 190 < x0 || cut[j] - 190 > x1) continue;
          g.line([from, F_TOP, z], [cut[j] - 190, F_TOP, z], 'rgba(242,236,225,.09)', 1);
          from = cut[j] + 190;
        }
        g.line([from, F_TOP, z], [x1, F_TOP, z], 'rgba(242,236,225,.09)', 1);
      } else {
        g.line([x0, F_TOP, z], [x1, F_TOP, z], 'rgba(242,236,225,.09)', 1);
      }
    }
    /* planted rows running away behind the stations: what says this is a farm
       and not a stage, and what gives the empty half of the frame something to
       recede into */
    var ROWS = [[320, 0.17], [520, 0.13], [800, 0.1], [1200, 0.07], [1700, 0.05]];
    for (j = 0; j < ROWS.length; j++) {
      var rz = ROWS[j][0], ra = ROWS[j][1];
      g.line([camx - 2200, F_TOP + 3, rz], [camx + 2200, F_TOP + 3, rz],
        rgba(A, ra * 0.42), 1.4, [11, 17]);
      for (x = Math.floor((camx - 1500) / 168) * 168; x < camx + 1500; x += 168) {
        var h = 26 + ((x + rz) % 17);
        g.line([x, F_TOP + 2, rz], [x + 5, F_TOP + h, rz], rgba(A, ra), 1.4);
        g.line([x + 5, F_TOP + h, rz], [x + 16, F_TOP + h * 0.74, rz], rgba(A, ra * 0.7), 1.2);
        g.line([x + 5, F_TOP + h * 0.66, rz], [x - 9, F_TOP + h * 0.5, rz], rgba(A, ra * 0.6), 1.2);
      }
    }
    /* the far edge of the field, low and dark, so the frame has a horizon */
    for (x = Math.floor((camx - 3600) / 210) * 210; x < camx + 3600; x += 210) {
      var th = 70 + ((x * 7) % 54), tw = 118 + ((x * 3) % 60);
      g.quad([[x - tw / 2, F_TOP, 3000], [x + tw / 2, F_TOP, 3000],
              [x + tw / 2 - 16, F_TOP + th, 3000], [x - tw / 2 + 16, F_TOP + th, 3000]],
        'rgba(17,20,14,.97)', null, 0);
    }
    for (j = 0; j < 3; j++) {
      g.quad([[camx - 3600, F_TOP, 2860 - j * 90], [camx + 3600, F_TOP, 2860 - j * 90],
              [camx + 3600, F_TOP + 150, 2860 - j * 90], [camx - 3600, F_TOP + 150, 2860 - j * 90]],
        rgba(A, 0.012), null, 0);
    }
    g.meas = was;
  }

  SCENES.flow = function (g, t, o) {
    var A = o.accent, x = g.x, i;
    var S = o.stations || [];
    var N = S.length;
    if (!N) return;

    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(9,11,8,1)');
    sky.addColorStop(0.58, 'rgba(14,17,12,1)');
    sky.addColorStop(1, 'rgba(20,24,16,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var GAP = 900;
    function px(i) { return (i - (N - 1) / 2) * GAP; }
    var head = t * (N - 1);
    var cur = clamp(Math.floor(head), 0, N - 1), nxt = Math.min(cur + 1, N - 1);
    var e = ease(clamp(head - cur, 0, 1));
    var k0 = SHOT[S[cur].e] || SHOT.ai, k1 = SHOT[S[nxt].e] || SHOT.ai;
    /* a tall frame stands closer and squarer on, and does not swing the subject
       out to one side, because there is no room beside it to swing it into */
    var tall = g.H > g.W * 1.02;
    g.cam.dist = lerp(k0.d, k1.d, e) * (tall ? 0.86 : 1);
    g.cam.y = lerp(k0.y, k1.y, e);
    g.cam.pitch = lerp(k0.p, k1.p, e);
    g.cam.yaw = lerp(k0.w, k1.w, e) * (tall ? 0.55 : 1);
    g.cam.x = lerp(px(cur) + k0.x, px(nxt) + k1.x, e) * (tall ? 1 : 1);
    if (tall) g.cam.x = lerp(px(cur), px(nxt), e);
    g.cam.fov = 640;

    /* the light in the frame sits behind the beat being looked at */
    var sub = g.p(lerp(px(cur), px(nxt), e), F_TOP + 120, 0);
    var gx = sub ? clamp(sub.x, 0, g.W) : g.W * 0.5, gy = sub ? clamp(sub.y, 0, g.H) : g.H * 0.5;
    var gl = x.createRadialGradient(gx, gy, 0, gx, gy, Math.max(g.W, g.H) * 0.44);
    gl.addColorStop(0, rgba(A, 0.1)); gl.addColorStop(0.4, rgba(A, 0.032));
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    /* Only the beat the camera is on is measured. The row is a panorama the
       camera travels along, and framing a phone to the whole of it would leave
       every station far too small to read. */
    var MEAS = g.meas; g.meas = null;
    var focus = 0, fd = Infinity;
    for (i = 0; i < N; i++) {
      var dd = Math.abs(px(i) - g.cam.x);
      if (dd < fd) { fd = dd; focus = i; }
    }
    var pits = [];
    for (i = 0; i < N; i++) if (S[i].e === 'plant' || S[i].e === 'probe') pits.push(px(i));
    fField(g, A, g.cam.x, pits);

    /* the track along the row, and the reading travelling it */
    var ty = F_TOP + 1, tz = 420;
    for (i = 0; i < N - 1; i++) {
      var ax = px(i), bx = px(i + 1);
      if (Math.abs((ax + bx) / 2 - g.cam.x) > 1700) continue;
      var done = clamp(head - i, 0, 1);
      g.line([ax, ty, tz], [bx, ty, tz], 'rgba(242,236,225,.10)', 1.2, [8, 10]);
      if (done > 0) g.line([ax, ty, tz], [lerp(ax, bx, done), ty, tz], rgba(A, 0.42), 2.2);
    }
    var trav = px(0) + (px(N - 1) - px(0)) * clamp(head / (N - 1), 0, 1);
    g.dot([trav, ty + 8, tz], 5, rgba(A, 0.9), rgba(A, 0.5));

    /* each beat, lit as the reader reaches it and faded by how far off it is.
       The name stands on the ground in front of its station rather than in the
       air above it, where on a close shot it would cross the drawing. */
    for (i = 0; i < N; i++) {
      var cx = px(i), fade = fogAt(cx, g.cam.x);
      if (fade < 0.05) continue;
      var on = clamp(head - i + 1, 0, 1);
      var fn = FLOW[S[i].e];
      if (i === focus) g.meas = MEAS;
      if (fn) fn(g, cx, A, on, fade, t);
      else g.dot([cx, F_TOP + 80, 0], 7, rgba(A, 0.7 * fade), rgba(A, 0.3 * fade));
      var ly = F_TOP + ((SHOT[S[i].e] || SHOT.ai).h || 320);
      /* type is drawn at a fixed size whatever the camera does, so the gap
         between the two lines is held open in screen terms too - on a phone a
         gap set in world units closes up and the words sit on each other */
      var lgap = 30 / (g.fit || 1);
      g.tag([cx, ly, 0], S[i].k,
        on > 0.5 ? rgba(A, fade) : 'rgba(242,236,225,' + (0.5 * fade) + ')', 13.5, 'center');
      if (S[i].n) {
        g.tag([cx, ly - lgap, 0], S[i].n,
          'rgba(242,236,225,' + ((on > 0.5 ? 0.62 : 0.28) * fade) + ')', 10.5, 'center');
      }
      g.meas = null;
    }
    g.meas = MEAS;

    o.step = clamp(Math.round(head), 0, N - 1);
  };
  /* ------------------------------------------------------------ the greenhouse
     The hero of service 03. Outside, then through the skin, then inside among
     the crop with the sensors awake. One continuous approach, no cuts. */
  SCENES.greenhouse = function (g, t, o) {
    var A = o.accent, x = g.x;
    var inAt = seg(t, 0.30, 0.62);          /* how far through the cover we are */
    var glass = 1 - seg(t, 0.26, 0.52);     /* the skin fading to let us look in */

    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(0.55, 'rgba(19,23,18,1)');
    sky.addColorStop(1, 'rgba(26,30,22,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);
    var sx = g.W * 0.24, sy = g.H * lerp(0.30, 0.16, t);
    var glow = x.createRadialGradient(sx, sy, 0, sx, sy, 420);
    glow.addColorStop(0, rgba(A, 0.16)); glow.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = glow; x.fillRect(0, 0, g.W, g.H);

    g.cam.dist = lerp(1150, 190, ease(t));
    g.cam.z = lerp(-320, 700, ease(t));
    g.cam.y = lerp(90, 10, ease(t));
    g.cam.yaw = lerp(0.38, 0.02, ease(clamp(t * 1.3, 0, 1)));
    g.cam.pitch = lerp(0.14, 0.02, ease(t));
    g.cam.fov = 600;

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1500, 120);

    /* the house: nine hoops on a 220 pitch, purlins down the length */
    var BAYS = 9, PITCH = 220, R = 210, HALF = 150;
    function hoop(z, col, lw) {
      var pts = [], i;
      for (i = 0; i <= 14; i++) {
        var a = Math.PI * (i / 14);
        pts.push([-Math.cos(a) * HALF, -150 + Math.sin(a) * R, z]);
      }
      for (i = 0; i < pts.length - 1; i++) g.line(pts[i], pts[i + 1], col, lw);
      return pts;
    }
    var z0 = -(BAYS - 1) / 2 * PITCH;
    for (var b = 0; b < BAYS; b++) {
      hoop(z0 + b * PITCH, 'rgba(200,204,192,' + (0.30 + 0.28 * (1 - inAt)) + ')', 1.6);
    }
    for (var i2 = 0; i2 <= 14; i2 += 2) {
      var a2 = Math.PI * (i2 / 14);
      g.line([-Math.cos(a2) * HALF, -150 + Math.sin(a2) * R, z0],
             [-Math.cos(a2) * HALF, -150 + Math.sin(a2) * R, z0 + (BAYS - 1) * PITCH],
             'rgba(200,204,192,.20)', 1);
    }
    /* the cover, drawn as long translucent panels that fade as we go through */
    if (glass > 0.01) {
      for (var s2 = 0; s2 < 12; s2++) {
        var aA = Math.PI * (s2 / 12), aB = Math.PI * ((s2 + 1) / 12);
        g.quad([
          [-Math.cos(aA) * HALF, -150 + Math.sin(aA) * R, z0],
          [-Math.cos(aB) * HALF, -150 + Math.sin(aB) * R, z0],
          [-Math.cos(aB) * HALF, -150 + Math.sin(aB) * R, z0 + (BAYS - 1) * PITCH],
          [-Math.cos(aA) * HALF, -150 + Math.sin(aA) * R, z0 + (BAYS - 1) * PITCH]
        ], 'rgba(196,214,222,' + (0.05 * glass) + ')', null, 0);
      }
    }

    /* two rows of bags, and the crop standing out of them */
    var grow = seg(t, 0.42, 0.86);
    for (var r2 = 0; r2 < 2; r2++) {
      var bx = r2 ? 78 : -78;
      for (var k = 0; k < 14; k++) {
        var bz = z0 + k * ((BAYS - 1) * PITCH / 13);
        g.box(bx, -136, bz, 34, 28, 34,
          ['rgba(226,222,212,.92)', 'rgba(180,176,166,.9)', 'rgba(200,196,186,.9)',
           'rgba(200,196,186,.9)', 'rgba(40,34,26,.95)', 'rgba(120,118,110,.9)'], null);
        if (grow > 0.01) {
          var hgt = 40 + grow * 150 + ((k * 37) % 26);
          g.line([bx, -122, bz], [bx + (k % 2 ? 7 : -7), -122 + hgt, bz],
            'rgba(126,158,84,' + (0.55 * grow) + ')', 2.4);
          for (var lf = 1; lf <= 3; lf++) {
            var ly = -122 + hgt * (lf / 3.4);
            g.dot([bx + (lf % 2 ? 16 : -16), ly, bz + (lf % 2 ? 10 : -10)],
              4.5, 'rgba(139,175,92,' + (0.5 * grow) + ')', null);
          }
        }
      }
    }

    /* the sensors waking up, and their readings lifting away as data */
    var wake = seg(t, 0.60, 0.95);
    if (wake > 0.01) {
      var SP = [[-78, -110, z0 + PITCH * 2], [78, -110, z0 + PITCH * 5],
                [-78, -110, z0 + PITCH * 7], [0, 40, z0 + PITCH * 4]];
      SP.forEach(function (p, n) {
        g.dot(p, 4, rgba(A, 0.95 * wake), rgba(A, 0.4 * wake));
        for (var m = 0; m < 4; m++) {
          var ph = ((t * 1.4 + n * 0.21 + m * 0.25) % 1);
          g.dot([p[0], p[1] + ph * 190, p[2]], 1.8,
            rgba(A, 0.8 * wake * (1 - ph)), rgba(A, 0.25 * wake * (1 - ph)));
        }
      });
    }
  };

  /* --------------------------------------------------------- the constellation
     The hero of service 04. One point of light, which becomes a structure of
     connected ideas. Nothing here is data; it is the shape of knowing a thing. */
  var KNOW_DEFAULT = ['KNOWLEDGE', 'ENGINEERING', 'TECHNOLOGY', 'AGRICULTURE', 'ENERGY', 'INNOVATION'];
  SCENES.constellation = function (g, t, o) {
    var A = o.accent, x = g.x;
    /* the six words are the caller's: the same shape carries the company's
       disciplines on the landing page and the subjects taught on service 04 */
    var KNOW = o.labels || KNOW_DEFAULT;
    x.fillStyle = 'rgba(13,15,11,1)'; x.fillRect(0, 0, g.W, g.H);

    /* The copy on both pages that use this scene sits at the bottom left, so
       the seed starts up and to the right of it rather than behind the
       headline, and drifts back to centre as it opens out. */
    var off = 1 - ease(t);
    var c = g.W / 2 + 190 * off, m = g.H / 2 - 120 * off;
    var gl = x.createRadialGradient(c, m, 0, c, m, lerp(120, 620, ease(t)));
    gl.addColorStop(0, rgba(A, lerp(0.30, 0.09, t))); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    g.cam.fov = 620;
    g.cam.dist = lerp(200, 900, ease(t));
    /* world units per pixel at the seed's depth, so the camera offset lands the
       scene exactly where the gradient above it was drawn */
    var wpp = g.cam.dist / g.cam.fov;
    g.cam.x = -190 * off * wpp;
    g.cam.y = -120 * off * wpp;
    g.cam.yaw = lerp(0, 1.15, ease(t));
    g.cam.pitch = lerp(0, -0.20, ease(t));

    var open = seg(t, 0.10, 0.72), R = 300;
    var pts = [], i;
    for (i = 0; i < KNOW.length; i++) {
      var a = i / KNOW.length * TAU + t * 0.5;
      var lat = (i % 2 ? 1 : -1) * 0.42;
      pts.push([Math.cos(a) * R * open * Math.cos(lat),
                Math.sin(lat) * R * open,
                Math.sin(a) * R * open * Math.cos(lat)]);
    }
    for (i = 0; i < pts.length; i++) {
      for (var j = i + 1; j < pts.length; j++) {
        g.line(pts[i], pts[j], rgba(A, 0.05 + 0.10 * open), 1);
      }
      g.line([0, 0, 0], pts[i], rgba(A, 0.10 + 0.30 * open), 1.2);
    }
    /* the charge running out to each idea, then coming back */
    for (i = 0; i < pts.length; i++) {
      var ph = ((t * 1.7 + i * 0.17) % 1);
      g.dot([pts[i][0] * ph, pts[i][1] * ph, pts[i][2] * ph], 2,
        rgba(A, 0.9 * open), rgba(A, 0.3 * open));
    }
    g.dot([0, 0, 0], lerp(9, 5, open), rgba(A, 1), rgba(A, 0.55));
    for (i = 0; i < pts.length; i++) {
      g.dot(pts[i], 4.2, rgba(A, 0.55 + 0.45 * open), rgba(A, 0.3 * open));
      if (open > 0.35) {
        g.tag([pts[i][0], pts[i][1] - 34, pts[i][2]], KNOW[i],
          'rgba(242,236,225,' + (0.62 * seg(t, 0.34, 0.62)) + ')', 10.5, 'center');
      }
    }
    /* the room those ideas end up in: a floor and a screen, arriving last.
       Only where there is a room to arrive in — the landing page's version of
       this scene is about the company, not about a training session. */
    var room = o.room === false ? 0 : seg(t, 0.70, 1);
    if (room > 0.01) {
      floor(g, -320, room, 'rgba(242,236,225,.10)', 1400, 120);
      var sw = 420 * room, sh = 240 * room;
      g.quad([[-sw / 2, sh / 2 - 30, -520], [sw / 2, sh / 2 - 30, -520],
              [sw / 2, -sh / 2 - 30, -520], [-sw / 2, -sh / 2 - 30, -520]],
        rgba(A, 0.07 * room), rgba(A, 0.34 * room), 1.2);
      for (var s = 0; s < 7; s++) {
        var sx2 = -sw / 2 + 26, ex = sw / 2 - 26 - ((s * 61) % 150);
        var yy = sh / 2 - 66 - s * 24;
        g.line([sx2, yy, -519], [ex, yy, -519], 'rgba(242,236,225,' + (0.12 * room) + ')', 2);
      }
    }
  };

  /* ------------------------------------------------------------- the skyline
     Section 09 of the solar page: the same energy under six different roofs.

     Six silhouettes, not six boxes. A reader is meant to know which one they
     are looking at before the caption arrives, so a barn has a gambrel roof and
     a silo, a factory has a sawtooth roof and a stack, and a telecom site is a
     lattice mast over a cabin. The array on each is placed where it would
     really go: on the pitch of a house, flat on a commercial roof, on the
     ground beside a farm. */
  /* Each site carries the shot that frames it. A house and a factory are not
     the same size, and one camera set for both leaves the house tiny and the
     factory running off the edges. */
  var ROOFS = [
    { k: 'RESIDENTIAL HOMES',      dist: 620, y: -30 },
    { k: 'COMMERCIAL BUILDINGS',   dist: 800, y: 30 },
    { k: 'FARMS & AGRICULTURE',    dist: 880, y: -20 },
    { k: 'FACTORIES & INDUSTRIES', dist: 940, y: -10 },
    { k: 'SCHOOLS & HOSPITALS',    dist: 860, y: -30 },
    { k: 'TELECOM & REMOTE SITES', dist: 900, y: 40 }
  ];

  /* a flat array of modules lying on a plane, tipped by `tilt` */
  function array3d(g, cx, cy, cz, w, d, cols, tilt, A, a, dir) {
    for (var c = 0; c < cols; c++) {
      var u0 = cx - w / 2 + c * (w / cols) + 3, u1 = u0 + w / cols - 6;
      /* dir -1 lays the array down the near pitch, toward the reader */
      var dy = d * Math.sin(tilt), dz = d * Math.cos(tilt) * (dir === -1 ? -1 : 1);
      g.quad([[u0, cy, cz - dz / 2], [u1, cy, cz - dz / 2],
              [u1, cy - dy, cz + dz / 2], [u0, cy - dy, cz + dz / 2]],
        /* lighter than a real panel would be: on a near-black ground the array
           is the one thing on every site that has to be recognisable */
        'rgba(34,47,68,' + (0.96 * a) + ')', rgba(A, 0.62 * a), 1.4);
      for (var r = 1; r < 3; r++) {
        var f = r / 3;
        g.line([u0, cy - dy * f, cz - dz / 2 + dz * f], [u1, cy - dy * f, cz - dz / 2 + dz * f],
          'rgba(168,188,216,' + (0.26 * a) + ')', 1);
      }
    }
  }

  function faces(a, lit) {
    /* light enough to read as a building against a near-black ground, dark
       enough that the array on the roof is still the brightest thing on it */
    return ['rgba(62,70,50,' + (0.96 * a) + ')', 'rgba(26,31,22,' + (0.96 * a) + ')',
            'rgba(44,51,36,' + (0.96 * a) + ')', 'rgba(36,42,30,' + (0.96 * a) + ')',
            'rgba(' + (lit ? '74,84,58' : '68,78,54') + ',' + (0.96 * a) + ')',
            'rgba(18,21,15,' + (0.96 * a) + ')'];
  }

  function windows(g, cx, cyTop, fz, cols, rows, w, gapY, A, a, on) {
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var wx = cx - w / 2 + (w / cols) * (c + 0.5);
        var wy = cyTop - 22 - r * gapY;
        g.quad([[wx - 13, wy + 13, fz], [wx + 13, wy + 13, fz],
                [wx + 13, wy - 13, fz], [wx - 13, wy - 13, fz]],
          rgba(A, (0.10 + 0.44 * on) * a * ((r + c) % 3 ? 1 : 0.45)), null, 0);
      }
    }
  }

  /* each of the six, drawn at the origin with a fade and a vertical offset */
  function SITE(g, idx, A, a, on, drop) {
    var e = faces(a), F, k, y0 = -150 + drop;
    if (idx === 0) {                                     /* a house */
      var w = 220, h = 116, d = 150, cy = y0 + h / 2, fz = -d / 2;
      g.box(0, cy, 0, w, h, d, e, rgba(A, 0.16 * a));
      var eave = cy + h / 2, ridge = eave + 76;
      g.quad([[-w / 2 - 10, eave, fz], [w / 2 + 10, eave, fz],
              [w / 2 + 10, ridge, 0], [-w / 2 - 10, ridge, 0]],
        'rgba(44,52,36,' + (0.96 * a) + ')', rgba(A, 0.22 * a), 1);
      g.quad([[-w / 2, eave, fz], [0, ridge, 0], [w / 2, eave, fz], [0, eave, fz]],
        'rgba(50,58,40,' + (0.96 * a) + ')', rgba(A, 0.20 * a), 1);
      g.box(58, ridge + 4, -30, 22, 54, 22, e, rgba(A, 0.14 * a));  /* chimney */
      windows(g, 0, cy + 34, fz - 0.6, 3, 1, 150, 0, A, a, on);
      g.quad([[-18, cy - 16, fz - 0.6], [18, cy - 16, fz - 0.6],
              [18, y0, fz - 0.6], [-18, y0, fz - 0.6]],
        'rgba(26,30,22,' + (0.98 * a) + ')', rgba(A, 0.18 * a), 1);
      /* stood off the pitch, or the roof slope sorts in front of it and
         swallows the array the whole drawing is about */
      array3d(g, -14, ridge - 2, -50, 150, 70, 3, 0.62, A, a, -1);
      return;
    }
    if (idx === 1) {                                     /* a commercial block */
      var W = 190, H = 320, D = 150, CY = y0 + H / 2;
      g.box(0, CY, 0, W, H, D, e, rgba(A, 0.16 * a));
      windows(g, 0, CY + H / 2 - 6, -D / 2 - 0.6, 4, 7, W - 24, 40, A, a, on);
      g.quad([[-W / 2 - 30, y0 + 54, -D / 2 - 34], [W / 2 + 30, y0 + 54, -D / 2 - 34],
              [W / 2 + 30, y0 + 46, -D / 2], [-W / 2 - 30, y0 + 46, -D / 2]],
        'rgba(52,60,42,' + (0.96 * a) + ')', rgba(A, 0.2 * a), 1);   /* canopy */
      array3d(g, 0, CY + H / 2 + 12, -30, W - 20, 120, 4, 0.16, A, a, -1);
      return;
    }
    if (idx === 2) {                                     /* a farm */
      var bw = 210, bh = 96, bd = 150, by = y0 + bh / 2;
      g.box(-90, by, 0, bw, bh, bd, e, rgba(A, 0.16 * a));
      var be = by + bh / 2;
      /* a gambrel roof: two pitches a side, which is what says barn */
      g.quad([[-90 - bw / 2, be, -bd / 2], [-90, be + 42, -bd / 2],
              [-90 + bw / 2, be, -bd / 2], [-90, be, -bd / 2]],
        'rgba(50,58,40,' + (0.96 * a) + ')', rgba(A, 0.2 * a), 1);
      g.quad([[-90 - bw / 2 + 34, be + 42, -bd / 2], [-90, be + 74, -bd / 2],
              [-90 + bw / 2 - 34, be + 42, -bd / 2], [-90, be + 42, -bd / 2]],
        'rgba(44,52,36,' + (0.96 * a) + ')', rgba(A, 0.2 * a), 1);
      g.quad([[-90 - bw / 2, be, bd / 2], [-90 + bw / 2, be, bd / 2],
              [-90 + bw / 2, be + 74, 0], [-90 - bw / 2, be + 74, 0]],
        'rgba(38,45,31,' + (0.96 * a) + ')', rgba(A, 0.16 * a), 1);
      g.quad([[-120, by + 10, -bd / 2 - 0.6], [-60, by + 10, -bd / 2 - 0.6],
              [-60, y0, -bd / 2 - 0.6], [-120, y0, -bd / 2 - 0.6]],
        'rgba(26,30,22,' + (0.98 * a) + ')', rgba(A, 0.2 * a), 1);
      /* the silo beside it */
      var sy = y0 + 150;
      for (k = 0; k < 10; k++) {
        var ay = k / 10 * Math.PI - Math.PI / 2, ay2 = (k + 1) / 10 * Math.PI - Math.PI / 2;
        g.quad([[110 + Math.sin(ay) * 44, y0, Math.cos(ay) * 44],
                [110 + Math.sin(ay2) * 44, y0, Math.cos(ay2) * 44],
                [110 + Math.sin(ay2) * 44, sy + 130, Math.cos(ay2) * 44],
                [110 + Math.sin(ay) * 44, sy + 130, Math.cos(ay) * 44]],
          'rgba(' + (34 + k * 2) + ',' + (40 + k * 2) + ',29,' + (0.96 * a) + ')', null, 0);
      }
      g.dot([110, sy + 152, 0], 44, 'rgba(52,60,42,' + (0.9 * a) + ')', null);
      /* crop rows, and the ground-mounted array that feeds the pumps */
      for (k = 0; k < 5; k++) {
        g.line([-260, y0 + 2, 150 + k * 46], [260, y0 + 2, 150 + k * 46],
          'rgba(110,140,76,' + (0.24 * a) + ')', 2);
      }
      array3d(g, 40, y0 + 78, -150, 210, 100, 4, 0.52, A, a, -1);
      return;
    }
    if (idx === 3) {                                     /* a factory */
      var fw = 400, fh = 128, fd = 170, fy = y0 + fh / 2;
      g.box(0, fy, 0, fw, fh, fd, e, rgba(A, 0.16 * a));
      var fe = fy + fh / 2;
      /* a sawtooth roof, which no other building here has */
      for (k = 0; k < 5; k++) {
        var x0 = -fw / 2 + k * (fw / 5), x1 = x0 + fw / 5;
        g.quad([[x0, fe, -fd / 2], [x0, fe + 44, -fd / 2],
                [x1, fe, -fd / 2], [x0, fe, -fd / 2]],
          'rgba(46,54,38,' + (0.96 * a) + ')', rgba(A, 0.18 * a), 1);
        g.quad([[x0, fe + 44, -fd / 2], [x0, fe + 44, fd / 2],
                [x1, fe, fd / 2], [x1, fe, -fd / 2]],
          'rgba(36,42,30,' + (0.96 * a) + ')', rgba(A, 0.14 * a), 1);
        g.line([x0 + 6, fe + 40, -fd / 2 - 1], [x0 + 6, fe + 8, -fd / 2 - 1],
          rgba(A, (0.12 + 0.34 * on) * a), 3);
      }
      g.box(-fw / 2 + 46, fe + 118, -40, 30, 190, 30, e, rgba(A, 0.14 * a));  /* stack */
      windows(g, 0, fy + 32, -fd / 2 - 0.6, 8, 1, fw - 60, 0, A, a, on);
      array3d(g, 0, fe + 54, -40, fw - 90, 130, 6, 0.20, A, a, -1);
      return;
    }
    if (idx === 4) {                                     /* a school or clinic */
      var cw = 330, ch = 150, cd = 140, cyy = y0 + ch / 2;
      g.box(0, cyy, 0, cw, ch, cd, e, rgba(A, 0.16 * a));
      var ce = cyy + ch / 2;
      g.quad([[-cw / 2 - 12, ce + 10, -cd / 2], [cw / 2 + 12, ce + 10, -cd / 2],
              [cw / 2 + 12, ce, cd / 2], [-cw / 2 - 12, ce, cd / 2]],
        'rgba(48,56,39,' + (0.96 * a) + ')', rgba(A, 0.2 * a), 1);
      windows(g, 0, cyy + ch / 2 - 8, -cd / 2 - 0.6, 6, 2, cw - 40, 48, A, a, on);
      /* the covered walkway across the front */
      g.quad([[-cw / 2, y0 + 76, -cd / 2 - 60], [cw / 2, y0 + 76, -cd / 2 - 60],
              [cw / 2, y0 + 68, -cd / 2], [-cw / 2, y0 + 68, -cd / 2]],
        'rgba(52,60,42,' + (0.94 * a) + ')', rgba(A, 0.2 * a), 1);
      for (k = -2; k <= 2; k++) {
        g.line([k * 72, y0 + 76, -cd / 2 - 58], [k * 72, y0, -cd / 2 - 58],
          'rgba(120,124,110,' + (0.8 * a) + ')', 2);
      }
      g.line([cw / 2 + 60, y0, 20], [cw / 2 + 60, y0 + 190, 20],
        'rgba(150,152,142,' + (0.8 * a) + ')', 2);                    /* flagpole */
      array3d(g, 0, ce + 18, -30, cw - 70, 120, 5, 0.18, A, a, -1);
      return;
    }
    /* a telecom or remote site: a lattice mast over a cabin */
    var mh = 330, mw0 = 54, mw1 = 16;
    for (k = 0; k < 11; k++) {
      var t0 = k / 11, t1 = (k + 1) / 11;
      var w0 = mw0 + (mw1 - mw0) * t0, w1 = mw0 + (mw1 - mw0) * t1;
      var yA = y0 + mh * t0, yB = y0 + mh * t1;
      g.line([-w0 / 2, yA, 0], [-w1 / 2, yB, 0], 'rgba(160,162,152,' + (0.85 * a) + ')', 1.6);
      g.line([w0 / 2, yA, 0], [w1 / 2, yB, 0], 'rgba(160,162,152,' + (0.85 * a) + ')', 1.6);
      g.line([-w0 / 2, yA, 0], [w1 / 2, yB, 0], 'rgba(130,132,124,' + (0.6 * a) + ')', 1);
      g.line([w0 / 2, yA, 0], [-w1 / 2, yB, 0], 'rgba(130,132,124,' + (0.6 * a) + ')', 1);
      g.line([-w1 / 2, yB, 0], [w1 / 2, yB, 0], 'rgba(150,152,142,' + (0.7 * a) + ')', 1.2);
    }
    for (k = 0; k < 3; k++) {
      var pa = k / 3 * TAU;
      g.quad([[Math.cos(pa) * 30, y0 + mh - 40, Math.sin(pa) * 30],
              [Math.cos(pa) * 62, y0 + mh - 34, Math.sin(pa) * 62],
              [Math.cos(pa) * 62, y0 + mh - 74, Math.sin(pa) * 62],
              [Math.cos(pa) * 30, y0 + mh - 80, Math.sin(pa) * 30]],
        'rgba(44,50,38,' + (0.94 * a) + ')', rgba(A, 0.2 * a), 1);
    }
    g.dot([0, y0 + mh + 12, 0], 6, rgba(A, (0.4 + 0.6 * on) * a), rgba(A, 0.3 * a * on));
    g.box(-150, y0 + 42, 30, 130, 84, 90, e, rgba(A, 0.16 * a));
    array3d(g, 120, y0 + 74, -120, 200, 100, 4, 0.5, A, a, -1);
  }

  SCENES.skyline = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(30,33,24,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = ROOFS.length, head = t * (N - 1);
    var cur = clamp(Math.floor(head), 0, N - 1), frac = clamp(head - cur, 0, 1);
    var sunx = g.W * lerp(0.20, 0.82, t), suny = g.H * (0.26 + 0.10 * Math.sin(t * Math.PI));
    var gl = x.createRadialGradient(sunx, suny, 0, sunx, suny, 460);
    gl.addColorStop(0, rgba(A, 0.22)); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    var nxt = Math.min(cur + 1, N - 1);
    var e = ease(frac);
    g.cam.pitch = 0.13;
    g.cam.dist = lerp(ROOFS[cur].dist, ROOFS[nxt].dist, e);
    g.cam.y = lerp(ROOFS[cur].y, ROOFS[nxt].y, e);
    g.cam.x = 0;
    /* a slow drift rather than a sweep: enough to feel like a camera, not so
       much that the subject slides out of the middle of the frame */
    g.cam.yaw = lerp(0.16, -0.16, t);
    g.cam.fov = 640;
    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1700, 130);

    /* the outgoing site sinks as the incoming one rises: a change of place
       rather than a cross-fade, which is what keeps it feeling built */
    if (1 - e > 0.01) SITE(g, cur, A, 1 - e, 1 - frac, e * 300);
    if (e > 0.01 && nxt !== cur) SITE(g, nxt, A, e, frac, (1 - e) * -300);

    o.step = frac > 0.5 ? nxt : cur;
    o.label = ROOFS[o.step].k;
  };

  /* -------------------------------------------------------------- the timeline
     A process is a sequence in time, so it is drawn as a distance travelled:
     five gates over a run, and a camera moving through them. Each gate carries
     the one object that stage is about, which is what a table of five rows
     could never do.

     The stages come from the page, so the same scene serves the solar
     installation run and anything else with an order to it. */
  function emblem(g, kind, z, A, on, s, ox) {
    ox = ox || 0;
    var k, a = 0.25 + 0.75 * on;
    if (kind === 'site') {                        /* survey pins in the ground */
      for (k = -1; k <= 1; k++) {
        g.line([ox + k * 52 * s, -124, z], [ox + k * 52 * s, -54 - Math.abs(k) * 18, z],
          rgba(A, 0.55 * a), 2.2);
        g.dot([ox + k * 52 * s, -50 - Math.abs(k) * 18, z], 3.6,
          rgba(A, 0.9 * a), rgba(A, 0.3 * a));
      }
      g.line([ox - 52 * s, -68, z], [ox + 52 * s, -68, z], rgba(A, 0.32 * a), 1.6, [4, 6]);
      g.line([ox, -124, z - 60 * s], [ox, -124, z + 60 * s], rgba(A, 0.24 * a), 1.4, [4, 6]);
      return;
    }
    if (kind === 'design') {                      /* a drawing on a board */
      var bz = z - 20 * s;
      g.quad([[ox - 78 * s, 44, bz], [ox + 78 * s, 44, bz],
              [ox + 78 * s, -66, bz], [ox - 78 * s, -66, bz]],
        'rgba(20,24,17,.94)', rgba(A, 0.45 * a), 1.4);
      for (k = 0; k < 5; k++) {
        var ly = 28 - k * 20;
        g.line([ox - 62 * s, ly, bz - 1], [ox - 62 * s + (30 + (k % 3) * 40) * s, ly, bz - 1],
          rgba(A, 0.55 * a), 1.8);
      }
      g.line([ox - 78 * s, -20, bz - 1], [ox + 78 * s, -20, bz - 1], rgba(A, 0.24 * a), 1, [3, 5]);
      g.line([ox - 40 * s, -124, z], [ox - 40 * s, -66, bz], 'rgba(150,148,140,.7)', 2);
      g.line([ox + 40 * s, -124, z], [ox + 40 * s, -66, bz], 'rgba(150,148,140,.7)', 2);
      return;
    }
    if (kind === 'install') {                     /* a module going up on a rail */
      module3d(g, ox, -6, z, 176 * s, 106 * s, 0.5, 6, 4, A, on);
      for (k = -1; k <= 1; k += 2) {
        g.line([ox + k * 62 * s, -54, z + 16], [ox + k * 62 * s, -124, z + 30], C.metalD, 2.4);
      }
      return;
    }
    if (kind === 'commission') {                  /* a board being switched on */
      var W = 132 * s, H = 150 * s, D = 34 * s, fz = z - D / 2 - 3;
      g.box(ox, -46, z, W, H, D,
        ['rgba(214,211,202,.96)', 'rgba(132,130,122,.96)', 'rgba(178,175,166,.96)',
         'rgba(162,159,152,.96)', 'rgba(202,199,190,.96)', 'rgba(92,91,86,.96)'],
        rgba(A, 0.3 + 0.4 * on));
      for (k = 0; k < 4; k++) {
        var by = 12 - k * 26;
        g.quad([[ox - 46 * s, by + 9, fz], [ox + 46 * s, by + 9, fz],
                [ox + 46 * s, by - 9, fz], [ox - 46 * s, by - 9, fz]],
          k < 1 + Math.floor(on * 3.4) ? rgba(A, 0.34 + 0.42 * on) : 'rgba(74,76,70,.92)',
          'rgba(104,104,98,.85)', 1);
      }
      g.line([ox, -121, z], [ox, -124, z], 'rgba(120,120,114,.8)', 2);
      return;
    }
    if (kind === 'ground') {                      /* footings set into the ground */
      for (k = -1; k <= 1; k++) {
        g.box(ox + k * 62 * s, -112, z, 46 * s, 30 * s, 46 * s,
          ['rgba(206,203,194,.95)', 'rgba(140,138,130,.95)', 'rgba(176,174,166,.95)',
           'rgba(166,164,156,.95)', 'rgba(196,194,186,.95)', 'rgba(110,108,102,.95)'],
          rgba(A, 0.35 + 0.4 * on));
        g.line([ox + k * 62 * s, -97, z], [ox + k * 62 * s, -46, z],
          'rgba(186,190,178,' + (0.85 * a) + ')', 3);
      }
      g.line([ox - 96 * s, -124, z], [ox + 96 * s, -124, z], rgba(A, 0.35 * a), 2, [6, 7]);
      return;
    }
    if (kind === 'frame') {                       /* an arch going up */
      var pts = [], i2;
      for (i2 = 0; i2 <= 14; i2++) {
        var ang = Math.PI * (i2 / 14);
        pts.push([ox - Math.cos(ang) * 92 * s, -110 + Math.sin(ang) * 116 * s, z]);
      }
      for (i2 = 0; i2 < pts.length - 1; i2++) {
        g.line(pts[i2], pts[i2 + 1], 'rgba(206,210,198,' + (0.9 * a) + ')', 3);
      }
      g.line([ox - 92 * s, -124, z], [ox - 92 * s, -110, z], 'rgba(206,210,198,' + (0.8 * a) + ')', 3);
      g.line([ox + 92 * s, -124, z], [ox + 92 * s, -110, z], 'rgba(206,210,198,' + (0.8 * a) + ')', 3);
      for (i2 = 2; i2 < 13; i2 += 4) {
        g.line([pts[i2][0], pts[i2][1], z - 34], [pts[i2][0], pts[i2][1], z + 34],
          rgba(A, 0.45 * a), 2);
      }
      return;
    }
    if (kind === 'cover') {                       /* film drawn over the frame */
      var q = [], i3;
      for (i3 = 0; i3 <= 14; i3++) {
        var an3 = Math.PI * (i3 / 14);
        q.push([ox - Math.cos(an3) * 92 * s, -110 + Math.sin(an3) * 116 * s, z]);
      }
      for (i3 = 0; i3 < q.length - 1; i3++) {
        g.line(q[i3], q[i3 + 1], 'rgba(206,210,198,' + (0.4 * a) + ')', 2);
        g.quad([[q[i3][0], q[i3][1], z - 40], [q[i3 + 1][0], q[i3 + 1][1], z - 40],
                [q[i3 + 1][0], q[i3 + 1][1], z + 40], [q[i3][0], q[i3][1], z + 40]],
          'rgba(200,216,224,' + (0.14 * a) + ')', null, 0);
      }
      /* the roll it comes off */
      g.line([ox - 110 * s, -6, z + 46], [ox + 110 * s, -6, z + 46],
        'rgba(214,212,204,' + (0.9 * a) + ')', 6);
      g.line([ox - 110 * s, -6, z + 46], [ox - 40 * s, 24, z + 10], rgba(A, 0.6 * a), 2.4);
      return;
    }
    if (kind === 'handover') {                    /* the finished house, signed off */
      var r2 = [], i4;
      for (i4 = 0; i4 <= 14; i4++) {
        var an4 = Math.PI * (i4 / 14);
        r2.push([ox - Math.cos(an4) * 96 * s, -112 + Math.sin(an4) * 112 * s, z]);
      }
      for (i4 = 0; i4 < r2.length - 1; i4++) {
        g.line(r2[i4], r2[i4 + 1], rgba(A, 0.85 * a), 3);
        g.quad([[r2[i4][0], r2[i4][1], z - 46], [r2[i4 + 1][0], r2[i4 + 1][1], z - 46],
                [r2[i4 + 1][0], r2[i4 + 1][1], z + 46], [r2[i4][0], r2[i4][1], z + 46]],
          rgba(A, 0.07 * a), null, 0);
      }
      g.line([ox - 96 * s, -124, z], [ox + 96 * s, -124, z], rgba(A, 0.5 * a), 2.4);
      g.quad([[ox - 46 * s, 34, z - 4], [ox + 46 * s, 34, z - 4],
              [ox + 46 * s, -8, z - 4], [ox - 46 * s, -8, z - 4]],
        'rgba(24,29,20,.9)', rgba(A, 0.75 * a), 2.4);
      g.line([ox - 22 * s, 14, z - 6], [ox - 6 * s, -1, z - 6], rgba(A, a), 3.4);
      g.line([ox - 6 * s, -1, z - 6], [ox + 26 * s, 26, z - 6], rgba(A, a), 3.4);
      return;
    }
    /* monitoring: a screen with a rising trace on it */
    var sz = z - 14 * s;
    g.quad([[ox - 96 * s, 52, sz], [ox + 96 * s, 52, sz],
            [ox + 96 * s, -56, sz], [ox - 96 * s, -56, sz]],
      'rgba(16,19,22,.97)', rgba(A, 0.45 * a), 1.6);
    var prev = null;
    for (k = 0; k <= 9; k++) {
      var qx = ox - 80 * s + k * 17.8 * s;
      var qy = -38 + (k * k) * 1.1 + ((k * 37) % 11);
      if (prev) g.line(prev, [qx, qy, sz - 1], rgba(A, 0.8 * a), 2.2);
      prev = [qx, qy, sz - 1];
    }
    g.line([ox - 80 * s, -42, sz - 1], [ox + 80 * s, -42, sz - 1], 'rgba(242,236,225,.2)', 1);
    g.line([ox, -56, sz], [ox, -124, z], 'rgba(120,120,114,.8)', 2);
  }

  SCENES.timeline = function (g, t, o) {
    var A = o.accent, x = g.x;
    var S = o.stages || [];
    var N = S.length;
    if (!N) return;
    x.fillStyle = 'rgba(13,15,11,1)'; x.fillRect(0, 0, g.W, g.H);

    /* The stages stand alternately to either side of the route rather than
       straight down it. Head-on they telescoped into one another, five frames
       inside five frames with their captions stacked in the middle; set to the
       side, each one is passed and seen at an angle, which is what a journey
       actually looks like. */
    var GAP = 620, SIDE = 330;
    var head = t * (N - 1);
    function px(i) { return (i % 2 ? 1 : -1) * SIDE; }
    function pz(i) { return i * GAP; }

    var cur = clamp(Math.round(head), 0, N - 1);
    g.cam.fov = 660;
    g.cam.dist = 300;
    /* The run stops short of the last stage rather than driving past it: once
       the camera is beyond a stage it turns to look at empty ground.

       Linear, not eased: easing the whole run means the middle stages are
       passed at the fastest part of the curve and the end ones crawl, and a
       tracking shot that changes speed under you reads as a stutter. The
       reader's own scroll is already smoothed upstream. */
    g.cam.z = lerp(-GAP * 0.7, GAP * (N - 1) - GAP * 0.5, t);
    g.cam.x = Math.sin(head * Math.PI) * 40;
    g.cam.y = 24;

    /* Where the camera looks.

       This used to aim at whichever stage was nearest, picked with a round().
       That is a step: the instant the halfway point was crossed the aim jumped
       the full width of the route, and the camera whipped from one side to the
       other in a single frame. The cosine below passes through exactly the same
       positions at every stage - minus SIDE at 0, plus SIDE at 1, minus at 2 -
       but never leaves them, so the pan across is continuous the whole way. */
    var lookX = -SIDE * Math.cos(head * Math.PI);
    var lookZ = head * GAP;
    var fwd = Math.max(340, lookZ - g.cam.z);
    g.cam.yaw = clamp(Math.atan2(lookX - g.cam.x, fwd) * 0.62, -0.44, 0.44);
    g.cam.pitch = 0.05;

    floor(g, -140, 1, 'rgba(242,236,225,.10)', 1700, 130);

    /* the route, weaving from one stage to the next */
    var i, m;
    for (i = 0; i < N - 1; i++) {
      var a = [px(i), -138, pz(i)], b = [px(i + 1), -138, pz(i + 1)];
      var done = clamp(head - i, 0, 1);
      g.line(a, b, C.line, 1.4, [9, 11]);
      if (done > 0) {
        g.line(a, [lerp(a[0], b[0], done), -138, lerp(a[2], b[2], done)], rgba(A, 0.5), 2);
        for (m = 0; m < 3; m++) {
          var ph = ((t * 2 + i * 0.31 + m * 0.33) % 1) * done;
          g.dot([lerp(a[0], b[0], ph), -136, lerp(a[2], b[2], ph)], 2.6,
            rgba(A, 0.95), rgba(A, 0.32));
        }
      }
    }

    for (i = 0; i < N; i++) {
      var away = Math.abs(head - i);
      if (away > 1.8) continue;
      /* reaching zero exactly where the stage is dropped, so nothing blinks
         out at a sixth of its brightness */
      var fade = clamp(1 - (away - 0.5) / 1.3, 0, 1);
      fade = fade * fade * (3 - 2 * fade);
      var on = clamp(1 - away * 0.85, 0, 1);
      var cx = px(i), cz = pz(i);
      var edge = rgba(A, (0.18 + 0.5 * on) * fade);
      /* a low plinth and a back panel: enough architecture to sit an object in */
      g.box(cx, -132, cz, 300, 16, 220,
        ['rgba(30,35,26,.95)', 'rgba(18,22,16,.95)', 'rgba(24,29,20,.95)',
         'rgba(24,29,20,.95)', 'rgba(40,47,33,.95)', 'rgba(14,17,12,.95)'], edge);
      g.line([cx - 150, -124, cz + 110], [cx - 150, 138, cz + 110], edge, 2);
      g.line([cx + 150, -124, cz + 110], [cx + 150, 138, cz + 110], edge, 2);
      g.line([cx - 150, 138, cz + 110], [cx + 150, 138, cz + 110], edge, 2);
      emblem(g, S[i].e, cz, A, on * fade, 0.95, cx);
      /* the caption fades with its stage instead of being switched on and off
         at a threshold, which was the second thing that popped */
      var labA = clamp(1 - (away - 0.3) / 0.9, 0, 1) * fade;
      if (labA > 0.02) {
        g.tag([cx, 192, cz], ('0' + (i + 1)).slice(-2),
          rgba(A, (0.55 + 0.45 * on) * labA), 14, 'center');
        g.tag([cx, 164, cz], S[i].k, rgba(A, (0.45 + 0.5 * on) * labA), 13, 'center');
      }
    }
    o.step = cur;
  };

  /* ------------------------------------------------------------ house types
     The six structures a grower actually chooses between. They are told apart
     by their roof, so the roof is what each model is built around: a hoop is a
     half circle, a gothic comes to a point, a sawtooth is a run of single
     slopes with a vent behind each one, a gable has straight walls under a
     ridge, a multi-span is several of those joined at the gutters, and a net
     house has no roof to speak of at all.

     No dimensions are drawn or implied. These are shapes, not specifications. */
  /* each shape carries the shot that frames it: a single hoop and a three-bay
     multi-span are not the same size, and one camera set for both leaves one
     tiny and the other running off the edges */
  var HOUSES = [
    { k: 'HOOP TUNNEL',    dist: 700,  y: -34 },
    { k: 'GOTHIC ARCH',    dist: 740,  y: -20 },
    { k: 'SAWTOOTH',       dist: 1020, y: -16 },
    { k: 'GABLE',          dist: 740,  y: -26 },
    { k: 'MULTI-SPAN',     dist: 1140, y: -24 },
    { k: 'NET HOUSE',      dist: 880,  y: -44 }
  ];

  /* one bay's profile, as a list of [x, y] points from left eave to right eave */
  function profile(kind, w, h, rise) {
    var p = [], i, n = 16, a;
    if (kind === 'hoop') {
      for (i = 0; i <= n; i++) {
        a = Math.PI * (i / n);
        p.push([-Math.cos(a) * w / 2, h + Math.sin(a) * rise]);
      }
    } else if (kind === 'gothic') {
      for (i = 0; i <= n / 2; i++) {
        var t = i / (n / 2);
        p.push([-w / 2 + (w / 2) * t, h + rise * Math.sin(t * 1.35) / Math.sin(1.35)]);
      }
      for (i = 1; i <= n / 2; i++) {
        var u = i / (n / 2);
        p.push([(w / 2) * u, h + rise * Math.sin((1 - u) * 1.35) / Math.sin(1.35)]);
      }
    } else if (kind === 'gable') {
      p = [[-w / 2, h], [0, h + rise], [w / 2, h]];
    } else if (kind === 'saw') {
      p = [[-w / 2, h], [-w / 2, h + rise], [w / 2, h + rise * 0.42], [w / 2, h]];
    } else {                                            /* flat, for a net house */
      p = [[-w / 2, h], [0, h + rise * 0.22], [w / 2, h]];
    }
    return p;
  }

  /* run a profile down the length of the house, as ribs plus a skin */
  function bay(g, kind, cx, w, h, rise, len, bays, A, a, skin) {
    var pr = profile(kind, w, h, rise);
    var z0 = -len / 2, i, b, zz;
    var rib = 'rgba(196,200,188,' + (0.62 * a) + ')';
    for (b = 0; b <= bays; b++) {
      zz = z0 + (len / bays) * b;
      for (i = 0; i < pr.length - 1; i++) {
        g.line([cx + pr[i][0], -150 + pr[i][1], zz],
               [cx + pr[i + 1][0], -150 + pr[i + 1][1], zz], rib, b === 0 || b === bays ? 2.4 : 1.5);
      }
      /* the posts the arch stands on */
      g.line([cx + pr[0][0], -150, zz], [cx + pr[0][0], -150 + pr[0][1], zz], rib, 2);
      g.line([cx + pr[pr.length - 1][0], -150, zz],
             [cx + pr[pr.length - 1][0], -150 + pr[pr.length - 1][1], zz], rib, 2);
    }
    /* purlins along the length, and the cover stretched between the ribs */
    for (i = 0; i < pr.length; i += 2) {
      g.line([cx + pr[i][0], -150 + pr[i][1], z0],
             [cx + pr[i][0], -150 + pr[i][1], z0 + len],
             'rgba(196,200,188,' + (0.26 * a) + ')', 1.2);
    }
    if (skin !== false) {
      for (i = 0; i < pr.length - 1; i++) {
        g.quad([[cx + pr[i][0], -150 + pr[i][1], z0],
                [cx + pr[i + 1][0], -150 + pr[i + 1][1], z0],
                [cx + pr[i + 1][0], -150 + pr[i + 1][1], z0 + len],
                [cx + pr[i][0], -150 + pr[i][1], z0 + len]],
          'rgba(198,214,222,' + (0.07 * a) + ')', null, 0);
      }
    }
  }

  /* the crop inside, so the shell reads as a growing space and not a shed */
  function crop(g, cx, w, len, a, rows) {
    var r, k, z0 = -len / 2;
    for (r = 0; r < rows; r++) {
      var rx = cx - w / 2 + (w / (rows + 1)) * (r + 1);
      for (k = 0; k < 9; k++) {
        var z = z0 + (len / 8) * k;
        g.dot([rx, -140, z], 3.4, 'rgba(226,222,212,' + (0.3 * a) + ')', null);
        g.line([rx, -136, z], [rx + (k % 2 ? 5 : -5), -136 + 42, z],
          'rgba(126,158,84,' + (0.42 * a) + ')', 1.8);
        g.dot([rx + (k % 2 ? 12 : -12), -104, z], 4.4, 'rgba(139,175,92,' + (0.34 * a) + ')', null);
      }
    }
  }

  function HOUSE(g, idx, A, a, drop) {
    var y = drop;
    if (idx === 0) {                                   /* hoop tunnel */
      bay(g, 'hoop', 0, 300, 60 + y, 150, 620, 9, A, a);
      crop(g, 0, 220, 620, a, 2);
      return;
    }
    if (idx === 1) {                                   /* gothic arch */
      bay(g, 'gothic', 0, 300, 70 + y, 190, 620, 9, A, a);
      crop(g, 0, 220, 620, a, 2);
      return;
    }
    if (idx === 2) {                                   /* sawtooth */
      for (var s = -1; s <= 1; s++) {
        bay(g, 'saw', s * 300, 300, 130 + y, 90, 620, 7, A, a);
        /* the vent opening behind each slope, which is the whole point of it */
        g.quad([[s * 300 - 150, -150 + 220 + y, -310], [s * 300 - 150, -150 + 220 + y, 310],
                [s * 300 - 150, -150 + 262 + y, 310], [s * 300 - 150, -150 + 262 + y, -310]],
          null, rgba(A, 0.5 * a), 2);
        for (var v = 0; v < 5; v++) {
          g.line([s * 300 - 150, -150 + 226 + y + v * 9, -300],
                 [s * 300 - 150, -150 + 226 + y + v * 9, 300], rgba(A, 0.22 * a), 1.2);
        }
      }
      crop(g, 0, 780, 620, a, 5);
      return;
    }
    if (idx === 3) {                                   /* gable, straight walls */
      bay(g, 'gable', 0, 300, 150 + y, 110, 620, 9, A, a);
      crop(g, 0, 230, 620, a, 2);
      return;
    }
    if (idx === 4) {                                   /* multi-span, gutter joined */
      for (var m = -1; m <= 1; m++) bay(g, 'gothic', m * 296, 300, 120 + y, 130, 620, 8, A, a);
      /* the gutters that join one bay to the next */
      for (var gtr = -1; gtr <= 1; gtr += 2) {
        g.line([gtr * 148, -150 + 120 + y, -310], [gtr * 148, -150 + 120 + y, 310],
          rgba(A, 0.55 * a), 3);
      }
      crop(g, 0, 780, 620, a, 5);
      return;
    }
    /* net house: a frame carrying mesh, open to the air */
    bay(g, 'flat', 0, 460, 190 + y, 60, 620, 6, A, a, false);
    var i, j;
    for (i = -230; i <= 230; i += 46) {
      g.line([i, -150 + 190 + y + (1 - Math.abs(i) / 230) * 13, -310],
             [i, -150 + 190 + y + (1 - Math.abs(i) / 230) * 13, 310],
             'rgba(196,200,188,' + (0.3 * a) + ')', 1);
    }
    for (j = -310; j <= 310; j += 62) {
      g.line([-230, -150 + 190 + y, j], [0, -150 + 203 + y, j], 'rgba(196,200,188,' + (0.3 * a) + ')', 1);
      g.line([0, -150 + 203 + y, j], [230, -150 + 190 + y, j], 'rgba(196,200,188,' + (0.3 * a) + ')', 1);
    }
    for (i = -230; i <= 230; i += 115) {
      g.line([i, -150, -310], [i, -150 + 190 + y + (1 - Math.abs(i) / 230) * 13, -310],
        'rgba(196,200,188,' + (0.6 * a) + ')', 2.2);
      g.line([i, -150, 310], [i, -150 + 190 + y + (1 - Math.abs(i) / 230) * 13, 310],
        'rgba(196,200,188,' + (0.6 * a) + ')', 2.2);
    }
    crop(g, 0, 400, 620, a, 3);
  }

  SCENES.houses = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(26,31,21,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = HOUSES.length, head = t * (N - 1);
    var cur = clamp(Math.floor(head), 0, N - 1), frac = clamp(head - cur, 0, 1);
    var nxt = Math.min(cur + 1, N - 1), e = ease(frac);

    var sx = g.W * 0.26, sy = g.H * 0.3;
    var gl = x.createRadialGradient(sx, sy, 0, sx, sy, 520);
    gl.addColorStop(0, rgba(A, 0.16)); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    g.cam.fov = 640;
    g.cam.dist = lerp(HOUSES[cur].dist, HOUSES[nxt].dist, e);
    g.cam.y = lerp(HOUSES[cur].y, HOUSES[nxt].y, e);
    g.cam.x = 0;
    g.cam.pitch = 0.11;
    /* a slow drift, so the shape is read from more than one angle on the way,
       but not so much that the subject slides out of the middle of the frame */
    g.cam.yaw = lerp(0.20, -0.20, t);

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1800, 140);

    if (1 - e > 0.01) HOUSE(g, cur, A, 1 - e, e * 320);
    if (e > 0.01 && nxt !== cur) HOUSE(g, nxt, A, e, (1 - e) * -320);

    o.step = frac > 0.5 ? nxt : cur;
    o.label = HOUSES[o.step].k;
  };

  /* ---------------------------------------------------------- the pairing
     Service 03 builds the house. This is what can be put inside it: the same
     structure with our own system fitted, one piece at a time. Nothing here is
     part of the installation - it is what the installation is ready for. */
  SCENES.jpiot = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(24,29,20,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = 6, head = t * (N - 1);
    function on(i) { return clamp(1 - Math.abs(head - i) * 0.75, 0, 1); }
    function lit(i) { return head >= i - 0.4 ? 1 : 0; }

    /* The shot opens on the house and then pulls back and drifts left, because
       the last two things it has to show - the dashboard and the message that
       reaches your phone - are not in the greenhouse at all. */
    g.cam.fov = 640;
    g.cam.dist = lerp(820, 1120, ease(t));
    g.cam.y = lerp(-10, 70, ease(t));
    g.cam.x = lerp(50, -190, ease(t));
    g.cam.z = lerp(-60, 70, ease(t));
    g.cam.yaw = lerp(0.24, -0.06, ease(t));
    g.cam.pitch = lerp(0.09, 0.12, t);

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1700, 140);

    /* the house we build, always present and never the subject */
    bay(g, 'gothic', 0, 300, 70, 190, 620, 9, A, 0.7);

    var BAGX = [-70, 70], k, m, z;

    /* 01 soil sensors, down in the bags */
    var s1 = lit(0);
    for (k = 0; k < 7; k++) {
      z = -270 + k * 90;
      for (m = 0; m < 2; m++) {
        g.dot([BAGX[m], -138, z], 5, 'rgba(226,222,212,.6)', null);
        g.line([BAGX[m], -134, z], [BAGX[m] + (k % 2 ? 5 : -5), -88, z], 'rgba(126,158,84,.6)', 2);
        g.dot([BAGX[m] + (k % 2 ? 13 : -13), -96, z], 6, 'rgba(139,175,92,.5)', null);
      }
    }
    if (s1) {
      [[-70, -180], [70, -90], [-70, 0], [70, 90], [-70, 180]].forEach(function (p) {
        var w = on(0) * 0.55 + 0.45;
        g.line([p[0], -148, p[1]], [p[0], -96, p[1]], rgba(A, 0.95 * w), 4);
        g.dot([p[0], -92, p[1]], 7, rgba(A, w), rgba(A, 0.4 * w));
        for (var q = 0; q < 3; q++) {
          var ph = ((t * 1.3 + q * 0.33) % 1);
          g.dot([p[0], -92 + ph * 90, p[1]], 2.6,
            rgba(A, 0.8 * w * (1 - ph)), rgba(A, 0.25 * w * (1 - ph)));
        }
      });
    }

    /* 02 the weather station on its post */
    if (lit(1)) {
      var w2 = on(1) * 0.6 + 0.4;
      g.line([0, -150, -60], [0, -20, -60], 'rgba(190,194,182,' + (0.8 * w2) + ')', 3);
      g.box(0, -8, -60, 34, 26, 34,
        ['rgba(230,228,220,.95)', 'rgba(150,148,140,.95)', 'rgba(190,188,180,.95)',
         'rgba(180,178,170,.95)', 'rgba(214,212,204,.95)', 'rgba(120,118,112,.95)'],
        rgba(A, 0.5 * w2));
      for (k = 0; k < 3; k++) {
        g.line([-26, 12 + k * 9, -60], [26, 12 + k * 9, -60], rgba(A, 0.5 * w2), 2);
      }
      g.line([0, 5, -60], [0, 40, -60], 'rgba(190,194,182,' + (0.8 * w2) + ')', 2.4);
      for (k = 0; k < 3; k++) {
        var an = k / 3 * TAU + t;
        g.line([0, 40, -60], [Math.cos(an) * 26, 44, -60 + Math.sin(an) * 26],
          rgba(A, 0.7 * w2), 2);
      }
    }

    /* 03 the JPIoT cabinet, and 04 the radio leaving it */
    if (lit(2)) {
      var w3 = on(2) * 0.6 + 0.4;
      g.line([0, -150, 120], [0, -30, 120], 'rgba(190,194,182,' + (0.85 * w3) + ')', 3.4);
      g.box(0, 10, 120, 76, 92, 30,
        ['rgba(232,230,222,.96)', 'rgba(146,144,136,.96)', 'rgba(188,186,178,.96)',
         'rgba(176,174,166,.96)', 'rgba(212,210,202,.96)', 'rgba(112,110,104,.96)'],
        rgba(A, 0.35 + 0.5 * w3));
      g.quad([[-26, 36, 104], [26, 36, 104], [26, -2, 104], [-26, -2, 104]],
        rgba(A, 0.2 + 0.5 * w3), rgba(A, 0.6), 1.4);
      for (k = 0; k < 3; k++) {
        g.line([-18, 26 - k * 11, 103], [-18 + (k === 1 ? 30 : 22), 26 - k * 11, 103],
          rgba(A, 0.85 * w3), 2.4);
      }
      /* the solar panel that runs it */
      g.quad([[-40, 66, 96], [40, 66, 96], [40, 54, 140], [-40, 54, 140]],
        C.panelA, rgba(A, 0.45 * w3), 1.4);
    }
    if (lit(3)) {
      var w4 = on(3) * 0.6 + 0.4;
      for (k = 0; k < 4; k++) {
        var r = 60 + k * 52, ph = ((t * 1.2 + k * 0.25) % 1);
        g.line([-r, 56, 120], [r, 56, 120], rgba(A, (0.30 - k * 0.06) * w4), 2);
        for (var q = 0; q < 12; q++) {
          var aa = Math.PI * (q / 11);
          g.dot([Math.cos(aa) * r, 56 + Math.sin(aa) * r * 0.22, 120],
            1.6, rgba(A, (0.34 - k * 0.07) * w4), null);
        }
      }
      for (m = 0; m < 3; m++) {
        var pp = ((t * 1.6 + m * 0.33) % 1);
        g.dot([lerp(0, -420, pp), lerp(56, 120, pp), 120], 3,
          rgba(A, 0.9 * w4 * (1 - pp)), rgba(A, 0.3 * w4 * (1 - pp)));
      }
    }

    /* 05 the dashboard it reaches, and 06 the question you can ask it */
    if (lit(4)) {
      var w5 = on(4) * 0.6 + 0.4;
      var px = -430, py = 130, pz = 60;
      g.box(px, py, pz, 96, 168, 10,
        ['rgba(18,21,24,.97)', 'rgba(40,44,48,.97)', 'rgba(30,34,38,.97)',
         'rgba(30,34,38,.97)', 'rgba(48,52,56,.97)', 'rgba(24,27,30,.97)'],
        rgba(A, 0.4 + 0.5 * w5));
      g.quad([[px - 38, py + 68, pz - 6], [px + 38, py + 68, pz - 6],
              [px + 38, py - 70, pz - 6], [px - 38, py - 70, pz - 6]],
        'rgba(14,17,20,.98)', rgba(A, 0.3), 1);
      for (k = 0; k < 5; k++) {
        g.line([px - 28, py + 46 - k * 22, pz - 7],
               [px - 28 + (24 + (k * 17) % 34), py + 46 - k * 22, pz - 7],
               rgba(A, (0.4 + 0.5 * w5) * (k < 2 ? 1 : 0.55)), 3);
      }
      var prev = null;
      for (k = 0; k <= 6; k++) {
        var qx = px - 28 + k * 9.5, qy = py - 44 + k * k * 0.9;
        if (prev) g.line(prev, [qx, qy, pz - 7], rgba(A, 0.8 * w5), 2);
        prev = [qx, qy, pz - 7];
      }
    }
    if (lit(5)) {
      var w6 = on(5) * 0.6 + 0.4;
      var bx = -430, by = 250, bz = 60;
      g.quad([[bx - 62, by + 28, bz - 8], [bx + 62, by + 28, bz - 8],
              [bx + 62, by - 26, bz - 8], [bx - 62, by - 26, bz - 8]],
        'rgba(24,29,20,.96)', rgba(A, 0.55 * w6), 2);
      g.quad([[bx - 22, by - 26, bz - 8], [bx - 4, by - 26, bz - 8],
              [bx - 14, by - 44, bz - 8], [bx - 22, by - 26, bz - 8]],
        'rgba(24,29,20,.96)', rgba(A, 0.55 * w6), 2);
      for (k = 0; k < 3; k++) {
        g.line([bx - 44, by + 14 - k * 16, bz - 9],
               [bx - 44 + (36 + (k * 23) % 46), by + 14 - k * 16, bz - 9],
               rgba(A, 0.75 * w6), 2.4);
      }
    }

    o.step = clamp(Math.round(head), 0, N - 1);
  };

  /* ------------------------------------------------------------ shared parts */

  /* A seat: a pad and a back, two quads. A hall needs a lot of them and six
     faces each would cost far more than it shows at this size. dir says which
     way the back is, which is the same as saying which way the person faces. */
  function seat(g, cx, y, cz, w, dir, pad, back) {
    var h = w * 0.62, b = cz + dir * w / 2;
    g.quad([[cx - w / 2, y, cz - w / 2], [cx + w / 2, y, cz - w / 2],
            [cx + w / 2, y, cz + w / 2], [cx - w / 2, y, cz + w / 2]], pad, null, 0);
    g.quad([[cx - w / 2, y, b], [cx + w / 2, y, b],
            [cx + w / 2, y + h, b], [cx - w / 2, y + h, b]], back, null, 0);
  }

  /* ---------------------------------------------------------- the subjects
     Service 04, section 02. The six things we know well enough to teach, each
     drawn as the thing itself rather than an icon of it. The camera reframes
     for every subject, because an array of modules and a year of readings do
     not sit comfortably in the same shot. */
  var TOPICS = [
    { k: 'SMART AGRICULTURE', e: 'crop', dist: 680, y: -122, pitch: 0.24 },
    { k: 'IoT & CONNECTED SYSTEMS', e: 'iot', dist: 880, y: -40, pitch: 0.30 },
    { k: 'AI & DATA-DRIVEN AGRICULTURE', e: 'record', dist: 840, y: -34, pitch: 0.26 },
    { k: 'SYSTEM MONITORING', e: 'screen', dist: 640, y: -42, pitch: 0.16 },
    { k: 'SOLAR & RENEWABLE ENERGY', e: 'solar', dist: 800, y: -66, pitch: 0.26 },
    { k: 'SUSTAINABLE TECHNOLOGY', e: 'loops', dist: 780, y: -54, pitch: 0.18 }
  ];

  function TOPIC(g, kind, A, a, drop, t) {
    var y0 = -150 + drop;
    var wire = 'rgba(196,200,188,' + (0.62 * a) + ')';
    var soft = 'rgba(196,200,188,' + (0.24 * a) + ')';
    var i, j, k, ph, prev;

    if (kind === 'solar') {
      /* six modules on frames, the sun on the glass, and the charge leaving */
      var sun = [-540, y0 + 520, 340];
      g.dot(sun, 22, rgba(A, 0.8 * a), rgba(A, 0.26 * a));
      for (i = 0; i < 6; i++) {
        var px = -230 + (i % 3) * 230, pz = -150 + Math.floor(i / 3) * 300;
        var lo = y0 + 48, hi = y0 + 138;
        g.line(sun, [px, (lo + hi) / 2, pz], rgba(A, 0.12 * a), 1.1, [7, 11]);
        g.quad([[px - 102, lo, pz - 86], [px + 102, lo, pz - 86],
                [px + 102, hi, pz + 86], [px - 102, hi, pz + 86]],
          C.panelA, rgba(A, 0.42 * a), 1.5);
        for (j = 1; j < 4; j++) {
          g.line([px - 102 + 51 * j, lo, pz - 86], [px - 102 + 51 * j, hi, pz + 86],
            'rgba(158,178,208,' + (0.20 * a) + ')', 1);
        }
        g.line([px - 102, (lo + hi) / 2, pz], [px + 102, (lo + hi) / 2, pz],
          'rgba(158,178,208,' + (0.20 * a) + ')', 1);
        g.line([px - 102, y0, pz - 86], [px - 102, lo, pz - 86], wire, 2);
        g.line([px + 102, y0, pz - 86], [px + 102, lo, pz - 86], wire, 2);
        g.line([px - 102, y0, pz + 86], [px - 102, hi, pz + 86], wire, 2);
        g.line([px + 102, y0, pz + 86], [px + 102, hi, pz + 86], wire, 2);
      }
      var ix = 430, iy = y0 + 96, iz = -230;
      g.line([ix, y0, iz], [ix, iy - 50, iz], wire, 3);
      g.box(ix, iy, iz, 70, 108, 32,
        ['rgba(232,230,222,.96)', 'rgba(140,138,130,.96)', 'rgba(186,184,176,.96)',
         'rgba(176,174,166,.96)', 'rgba(210,208,200,.96)', 'rgba(110,108,102,.96)'],
        rgba(A, 0.45 * a));
      for (k = 0; k < 3; k++) {
        g.line([ix - 22, iy + 26 - k * 13, iz - 17],
               [ix - 22 + (k === 1 ? 34 : 24), iy + 26 - k * 13, iz - 17],
          rgba(A, 0.85 * a), 2.4);
      }
      g.line([120, y0 + 30, -150], [ix - 36, iy, iz], rgba(A, 0.24 * a), 1.4, [5, 8]);
      for (k = 0; k < 4; k++) {
        ph = ((t * 1.6 + k * 0.25) % 1);
        g.dot([lerp(120, ix - 36, ph), lerp(y0 + 30, iy, ph), lerp(-150, iz, ph)], 3,
          rgba(A, 0.9 * a * (1 - ph * 0.4)), rgba(A, 0.3 * a));
      }
      return;
    }

    if (kind === 'crop') {
      /* three rows of bags with a crop standing in them, and the probes that
         are the only reason anybody knows what is happening down there */
      var BX = [-160, 0, 160];
      for (j = 0; j < 3; j++) {
        for (k = 0; k < 9; k++) {
          var bz = -280 + k * 70;
          g.box(BX[j], y0 + 14, bz, 34, 28, 34,
            ['rgba(226,222,212,.9)', 'rgba(176,172,162,.9)', 'rgba(198,194,184,.9)',
             'rgba(198,194,184,.9)', 'rgba(44,38,30,.95)', 'rgba(118,116,108,.9)'], null);
          var hgt = 56 + ((k * 31 + j * 17) % 34);
          g.line([BX[j], y0 + 28, bz], [BX[j] + (k % 2 ? 8 : -8), y0 + 28 + hgt, bz],
            'rgba(126,158,84,' + (0.62 * a) + ')', 2.4);
          g.dot([BX[j] + (k % 2 ? 17 : -17), y0 + 28 + hgt * 0.66, bz + (k % 2 ? 10 : -10)],
            5, 'rgba(139,175,92,' + (0.5 * a) + ')', null);
          g.dot([BX[j] + (k % 2 ? -14 : 14), y0 + 28 + hgt * 0.92, bz + (k % 2 ? -8 : 8)],
            4.4, 'rgba(139,175,92,' + (0.42 * a) + ')', null);
        }
      }
      [[-160, -140], [0, 0], [160, 140]].forEach(function (p, n) {
        g.line([p[0], y0 - 6, p[1]], [p[0], y0 + 96, p[1]], rgba(A, 0.95 * a), 5.5);
        g.dot([p[0], y0 + 100, p[1]], 9, rgba(A, a), rgba(A, 0.45 * a));
        for (var q = 0; q < 5; q++) {
          var pp = ((t * 1.3 + n * 0.2 + q * 0.2) % 1);
          g.dot([p[0], y0 + 100 + pp * 250, p[1]], 3.4,
            rgba(A, 0.95 * a * (1 - pp)), rgba(A, 0.34 * a * (1 - pp)));
        }
      });
      return;
    }

    if (kind === 'iot') {
      /* one mast, and the ground it can hear: rings of range, and a reading
         climbing back up every link */
      var NODES = [[-400, -220], [-190, 200], [130, -280], [360, 70], [-70, -40], [440, -240]];
      g.line([0, y0, 0], [0, y0 + 250, 0], wire, 3.4);
      g.box(0, y0 + 218, 0, 62, 78, 26,
        ['rgba(232,230,222,.96)', 'rgba(140,138,130,.96)', 'rgba(186,184,176,.96)',
         'rgba(176,174,166,.96)', 'rgba(210,208,200,.96)', 'rgba(110,108,102,.96)'],
        rgba(A, 0.5 * a));
      g.line([0, y0 + 258, 0], [0, y0 + 330, 0], wire, 2.2);
      g.dot([0, y0 + 334, 0], 6, rgba(A, a), rgba(A, 0.4 * a));
      for (k = 0; k < 4; k++) {
        var R = 150 + k * 140;
        prev = null;
        for (j = 0; j <= 30; j++) {
          var an = (j / 30) * TAU;
          var q2 = [Math.cos(an) * R, y0 + 6, Math.sin(an) * R];
          if (prev) g.line(prev, q2, rgba(A, (0.42 - k * 0.08) * a), 1.8);
          prev = q2;
        }
      }
      NODES.forEach(function (n2, ix2) {
        g.line([n2[0], y0, n2[1]], [n2[0], y0 + 56, n2[1]], wire, 2.2);
        g.dot([n2[0], y0 + 60, n2[1]], 6, rgba(A, 0.85 * a), rgba(A, 0.3 * a));
        g.line([0, y0 + 218, 0], [n2[0], y0 + 60, n2[1]], rgba(A, 0.30 * a), 1.4, [5, 8]);
        var pp2 = ((t * 1.5 + ix2 * 0.17) % 1);
        g.dot([lerp(n2[0], 0, pp2), lerp(y0 + 60, y0 + 218, pp2), lerp(n2[1], 0, pp2)],
          3, rgba(A, 0.9 * a), rgba(A, 0.3 * a));
      });
      return;
    }

    if (kind === 'record') {
      /* a year of the same site standing up as a landscape, with the line
         somebody drew through it and the part of that line that is a guess */
      var COLS = 13, ROWS = 5;
      var bar = function (c, r) {
        return 40 + Math.sin(c * 0.52 + r * 0.4) * 30 + (c / COLS) * 90;
      };
      for (j = 0; j < ROWS; j++) {
        for (k = 0; k < COLS; k++) {
          var bh = bar(k, j);
          g.line([-420 + k * 70, y0, -170 + j * 90],
                 [-420 + k * 70, y0 + bh, -170 + j * 90],
            'rgba(196,200,188,' + ((0.52 - j * 0.07) * a) + ')', 7);
          g.dot([-420 + k * 70, y0 + bh, -170 + j * 90], 3.4,
            'rgba(226,230,218,' + ((0.5 - j * 0.07) * a) + ')', null);
        }
      }
      prev = null;
      for (k = 0; k < COLS; k++) {
        var pt = [-420 + k * 70, y0 + bar(k, 0) + 30, -170];
        if (prev) g.line(prev, pt, rgba(A, 0.9 * a), 3);
        prev = pt;
      }
      g.dot(prev, 9, rgba(A, a), rgba(A, 0.35 * a));
      for (k = 1; k <= 5; k++) {
        var fp = [420 + k * 70, y0 + bar(COLS - 1 + k, 0) + 30, -170];
        g.line(prev, fp, rgba(A, 0.42 * a), 2.4, [8, 8]);
        prev = fp;
      }
      return;
    }

    if (kind === 'screen') {
      /* the screen at the front of the room, and the one reading on it that is
         wrong: the whole of this subject is telling those two apart */
      var sx2 = -70, sy2 = y0 + 230, sz2 = 0, fz2 = sz2 - 10;
      g.line([sx2 - 100, y0, sz2 + 40], [sx2 - 100, sy2 - 120, sz2 + 40], wire, 3);
      g.line([sx2 + 100, y0, sz2 + 40], [sx2 + 100, sy2 - 120, sz2 + 40], wire, 3);
      g.box(sx2, sy2, sz2, 360, 224, 18,
        ['rgba(22,27,30,.97)', 'rgba(40,44,48,.97)', 'rgba(30,34,38,.97)',
         'rgba(30,34,38,.97)', 'rgba(48,52,56,.97)', 'rgba(24,27,30,.97)'],
        rgba(A, 0.7 * a));
      g.quad([[sx2 - 170, sy2 + 104, fz2 + 1], [sx2 + 170, sy2 + 104, fz2 + 1],
              [sx2 + 170, sy2 - 104, fz2 + 1], [sx2 - 170, sy2 - 104, fz2 + 1]],
        rgba(A, 0.07 * a), null, 0);
      for (j = 0; j < 2; j++) {
        for (k = 0; k < 2; k++) {
          var tx2 = sx2 - 82 + k * 164, ty2 = sy2 + 50 - j * 98;
          g.quad([[tx2 - 70, ty2 + 38, fz2], [tx2 + 70, ty2 + 38, fz2],
                  [tx2 + 70, ty2 - 38, fz2], [tx2 - 70, ty2 - 38, fz2]],
            rgba(A, 0.06 * a), rgba(A, 0.42 * a), 1.4);
          g.line([tx2 - 54, ty2 + 14, fz2 - 1],
                 [tx2 - 54 + 40 + ((j * 2 + k) * 17) % 46, ty2 + 14, fz2 - 1],
            rgba(A, 0.95 * a), 7);
          g.line([tx2 - 54, ty2 - 16, fz2 - 1], [tx2 + 54, ty2 - 16, fz2 - 1],
            'rgba(242,236,225,' + (0.24 * a) + ')', 3);
          g.line([tx2 - 54, ty2 - 16, fz2 - 1],
                 [tx2 - 54 + 108 * (0.3 + 0.5 * ((j + k) % 2)), ty2 - 16, fz2 - 1],
            rgba(A, 0.8 * a), 3.4);
        }
      }
      var alarm = 0.5 + 0.5 * Math.sin(t * TAU * 2);
      g.dot([sx2 + 138, sy2 + 78, fz2 - 3], 7,
        rgba(A, (0.35 + 0.65 * alarm) * a), rgba(A, 0.4 * alarm * a));
      var pxx = 286, pyy = y0 + 128, pzz = -220;
      g.line([pxx, y0, pzz], [pxx, pyy - 68, pzz], wire, 2.2);
      g.box(pxx, pyy, pzz, 74, 142, 12,
        ['rgba(18,21,24,.97)', 'rgba(40,44,48,.97)', 'rgba(30,34,38,.97)',
         'rgba(30,34,38,.97)', 'rgba(48,52,56,.97)', 'rgba(24,27,30,.97)'],
        rgba(A, 0.4 * a));
      for (k = 0; k < 4; k++) {
        g.line([pxx - 25, pyy + 42 - k * 23, pzz - 7],
               [pxx - 25 + (20 + (k * 19) % 30), pyy + 42 - k * 23, pzz - 7],
          rgba(A, (0.75 - k * 0.12) * a), 3);
      }
      return;
    }

    /* three loops that only make sense together: energy, water and soil */
    var cols = [rgba(A, 0.85 * a),
                'rgba(120,168,214,' + (0.75 * a) + ')',
                'rgba(139,175,92,' + (0.8 * a) + ')'];
    var cy2 = y0 + 230, RR = 210;
    var ringPt = function (i2, an2) {
      var cc = Math.cos(an2) * RR, ss = Math.sin(an2) * RR;
      if (i2 === 0) return [cc, cy2 + ss, 0];
      if (i2 === 1) return [cc * 0.5, cy2 + ss, cc * 0.87];
      return [cc * -0.5, cy2 + ss, cc * 0.87];
    };
    for (i = 0; i < 3; i++) {
      prev = null;
      for (j = 0; j <= 48; j++) {
        var p3 = ringPt(i, (j / 48) * TAU);
        if (prev) g.line(prev, p3, cols[i], 2.4);
        prev = p3;
      }
      g.dot(ringPt(i, ((t * 0.9 + i * 0.33) % 1) * TAU), 6, cols[i], cols[i]);
    }
    g.box(0, y0 + 24, 0, 96, 48, 96,
      ['rgba(48,40,30,.95)', 'rgba(34,28,21,.95)', 'rgba(40,34,26,.95)',
       'rgba(40,34,26,.95)', 'rgba(58,50,38,.95)', 'rgba(24,20,15,.95)'], soft);
    g.line([0, y0 + 48, 0], [0, y0 + 250, 0], 'rgba(126,158,84,' + (0.9 * a) + ')', 4.4);
    for (k = 0; k < 5; k++) {
      g.line([0, y0 + 96 + k * 34, 0], [(k % 2 ? 56 : -56), y0 + 122 + k * 34, (k % 2 ? 22 : -22)],
        'rgba(126,158,84,' + (0.7 * a) + ')', 2.6);
      g.dot([(k % 2 ? 62 : -62), y0 + 126 + k * 34, (k % 2 ? 24 : -24)], 12,
        'rgba(139,175,92,' + (0.6 * a) + ')', null);
    }
  }

  SCENES.topics = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(21,25,20,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = TOPICS.length, head = t * (N - 1);
    var cur = clamp(Math.floor(head), 0, N - 1), frac = clamp(head - cur, 0, 1);
    var nxt = Math.min(cur + 1, N - 1), e = ease(frac);

    var gx = g.W * 0.68, gy = g.H * 0.30;
    var gl = x.createRadialGradient(gx, gy, 0, gx, gy, 560);
    gl.addColorStop(0, rgba(A, 0.14)); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    g.cam.fov = 640;
    g.cam.dist = lerp(TOPICS[cur].dist, TOPICS[nxt].dist, e);
    g.cam.y = lerp(TOPICS[cur].y, TOPICS[nxt].y, e);
    g.cam.x = 0; g.cam.z = 0;
    g.cam.pitch = lerp(TOPICS[cur].pitch, TOPICS[nxt].pitch, e);
    g.cam.yaw = lerp(0.22, -0.22, t);

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1800, 130);

    if (1 - e > 0.01) TOPIC(g, TOPICS[cur].e, A, 1 - e, e * 320, t);
    if (e > 0.01 && nxt !== cur) TOPIC(g, TOPICS[nxt].e, A, e, (1 - e) * -320, t);

    o.step = frac > 0.5 ? nxt : cur;
    o.label = TOPICS[o.step].k;
  };

  /* ------------------------------------------------------------- three places
     Service 04, section 03. Not three formats on a list: three places, laid
     out in one continuous world that the camera drives past. What changes
     between them is where the work happens, so that is what the shot shows. */
  var VENUES = ['SYSTEM TRAINING', 'FARM VISIT', 'TALKS'];
  /* the three places are nothing like the same size, so each one is given the
     distance, height and tilt that frames it: a bench and three seats cannot
     be shot from where a hall has to be shot from */
  var VCAM = [
    { dist: 560, y: -66, pitch: 0.15 },
    { dist: 780, y: -50, pitch: 0.34 },
    { dist: 800, y: 20, pitch: 0.13 }
  ];

  function VENUE(g, idx, ox, A, a, t) {
    var y0 = -150, wire = 'rgba(196,200,188,' + (0.6 * a) + ')';
    var i, k, r, ph, prev;

    if (idx === 0) {
      /* the unit on its post with the screen turned toward the group, a bench
         with the parts laid out on it, and three seats facing both */
      g.line([ox, y0, 60], [ox, y0 + 140, 60], wire, 3.4);
      g.box(ox, y0 + 210, 60, 96, 122, 36,
        ['rgba(232,230,222,.96)', 'rgba(140,138,130,.96)', 'rgba(186,184,176,.96)',
         'rgba(176,174,166,.96)', 'rgba(210,208,200,.96)', 'rgba(110,108,102,.96)'],
        rgba(A, 0.5 * a));
      g.quad([[ox - 34, y0 + 254, 41], [ox + 34, y0 + 254, 41],
              [ox + 34, y0 + 202, 41], [ox - 34, y0 + 202, 41]],
        'rgba(16,20,18,.95)', rgba(A, 0.6 * a), 1.4);
      for (k = 0; k < 3; k++) {
        g.line([ox - 26, y0 + 240 - k * 14, 40],
               [ox - 26 + (k === 1 ? 42 : 30), y0 + 240 - k * 14, 40], rgba(A, 0.85 * a), 2.6);
      }
      g.quad([[ox - 48, y0 + 286, 34], [ox + 48, y0 + 286, 34],
              [ox + 48, y0 + 270, 96], [ox - 48, y0 + 270, 96]],
        C.panelA, rgba(A, 0.45 * a), 1.4);
      g.box(ox + 210, y0 + 46, -20, 210, 12, 96,
        ['rgba(58,52,40,.95)', 'rgba(40,35,27,.95)', 'rgba(48,42,33,.95)',
         'rgba(48,42,33,.95)', 'rgba(74,66,50,.95)', 'rgba(30,26,20,.95)'], null);
      for (k = 0; k < 4; k++) {
        g.line([ox + 210 + (k % 2 ? 92 : -92), y0, -20 + (k < 2 ? -40 : 40)],
               [ox + 210 + (k % 2 ? 92 : -92), y0 + 40, -20 + (k < 2 ? -40 : 40)], wire, 2);
      }
      g.line([ox + 146, y0 + 52, -20], [ox + 146, y0 + 124, -20], rgba(A, 0.9 * a), 4);
      g.dot([ox + 146, y0 + 128, -20], 6, rgba(A, a), rgba(A, 0.3 * a));
      g.box(ox + 258, y0 + 72, -20, 64, 40, 46,
        ['rgba(226,224,216,.95)', 'rgba(150,148,140,.95)', 'rgba(190,188,180,.95)',
         'rgba(180,178,170,.95)', 'rgba(212,210,202,.95)', 'rgba(118,116,110,.95)'],
        rgba(A, 0.3 * a));
      for (k = 0; k < 3; k++) {
        seat(g, ox - 330 + k * 130, y0 + 44, -200, 62, -1,
          'rgba(214,206,190,' + (0.46 * a) + ')', 'rgba(190,182,166,' + (0.4 * a) + ')');
        for (i = 0; i < 4; i++) {
          g.line([ox - 330 + k * 130 + (i < 2 ? -24 : 24), y0, -200 + (i % 2 ? -24 : 24)],
                 [ox - 330 + k * 130 + (i < 2 ? -24 : 24), y0 + 44, -200 + (i % 2 ? -24 : 24)],
            'rgba(196,200,188,' + (0.36 * a) + ')', 1.8);
        }
      }
      return;
    }

    if (idx === 1) {
      /* somebody's field, with the patch that is not doing well ringed, a
         probe in it, and the route that was walked to find it */
      var ROWS = [-210, -70, 70, 210];
      for (i = 0; i < ROWS.length; i++) {
        g.line([ox - 430, y0 + 2, ROWS[i]], [ox + 430, y0 + 2, ROWS[i]],
          'rgba(122,110,86,' + (0.32 * a) + ')', 3);
        for (k = 0; k < 15; k++) {
          var cxp = ox - 400 + k * 57;
          var sick = (i > 0 && i < 3 && k > 7 && k < 13);
          var col = sick ? 'rgba(184,150,64,' + (0.72 * a) + ')'
                         : 'rgba(126,158,84,' + (0.78 * a) + ')';
          var hgt = sick ? 30 : 74 + ((k * 29 + i * 13) % 30);
          g.line([cxp, y0 + 2, ROWS[i]], [cxp + (k % 2 ? 8 : -8), y0 + 2 + hgt, ROWS[i]], col, 3);
          g.dot([cxp + (k % 2 ? 17 : -17), y0 + 2 + hgt * 0.68, ROWS[i] + (k % 2 ? 10 : -10)],
            6.5, col, null);
          g.dot([cxp + (k % 2 ? -13 : 13), y0 + 2 + hgt * 0.92, ROWS[i] + (k % 2 ? -8 : 8)],
            5.4, col, null);
        }
      }
      var qx = ox + 100;
      prev = null;
      for (k = 0; k <= 40; k++) {
        var an3 = (k / 40) * TAU;
        var pq = [qx + Math.cos(an3) * 210, y0 + 4, 0 + Math.sin(an3) * 150];
        if (prev) g.line(prev, pq, rgba(A, 0.85 * a), 3);
        prev = pq;
      }
      g.line([qx, y0 - 8, 0], [qx, y0 + 150, 0], rgba(A, 0.95 * a), 6);
      g.dot([qx, y0 + 154, 0], 11, rgba(A, a), rgba(A, 0.5 * a));
      for (k = 0; k < 5; k++) {
        ph = ((t * 1.3 + k * 0.2) % 1);
        g.dot([qx, y0 + 154 + ph * 220, 0], 3.6,
          rgba(A, 0.9 * a * (1 - ph)), rgba(A, 0.3 * a * (1 - ph)));
      }
      var WALK = [[-380, 250], [-190, 150], [20, 44], [170, -110], [320, -230]];
      for (k = 0; k < WALK.length; k++) {
        g.line([ox + WALK[k][0], y0, WALK[k][1]], [ox + WALK[k][0], y0 + 130, WALK[k][1]],
          'rgba(214,218,206,' + (0.7 * a) + ')', 2.4);
        g.dot([ox + WALK[k][0], y0 + 134, WALK[k][1]], 6, rgba(A, 0.85 * a), rgba(A, 0.25 * a));
        if (k) {
          g.line([ox + WALK[k - 1][0], y0 + 4, WALK[k - 1][1]],
                 [ox + WALK[k][0], y0 + 4, WALK[k][1]], rgba(A, 0.45 * a), 2, [7, 9]);
        }
      }
      for (k = 0; k < 5; k++) {
        prev = null;
        for (i = 0; i <= 12; i++) {
          var ah = Math.PI * (i / 12);
          var phh = [ox - 40 - Math.cos(ah) * 155, y0 + 40 + Math.sin(ah) * 135, 400 + k * 80];
          if (prev) g.line(prev, phh, 'rgba(196,200,188,' + (0.20 * a) + ')', 1.4);
          prev = phh;
        }
      }
      return;
    }

    /* The hall, seen from the back of the room over the audience.

       It was built the other way round to begin with, with the seating between
       the camera and the camera plane, which put the front row behind the lens
       and blew it up into a wall of grey that buried the stage. Everything is
       in front of the camera now and the rows rake up toward it, which is what
       a hall actually looks like from the back. */
    g.box(ox, y0 + 30, 900, 700, 60, 300,
      ['rgba(34,40,30,.95)', 'rgba(22,27,20,.95)', 'rgba(28,33,24,.95)',
       'rgba(28,33,24,.95)', 'rgba(44,52,38,.95)', 'rgba(18,22,16,.95)'],
      rgba(A, 0.22 * a));
    g.line([ox - 330, y0 + 60, 1040], [ox - 330, y0 + 280, 1040], wire, 2.4);
    g.line([ox + 330, y0 + 60, 1040], [ox + 330, y0 + 280, 1040], wire, 2.4);
    g.box(ox, y0 + 500, 1040, 720, 420, 14,
      ['rgba(20,24,22,.97)', 'rgba(38,44,40,.97)', 'rgba(30,36,32,.97)',
       'rgba(30,36,32,.97)', 'rgba(46,52,48,.97)', 'rgba(24,28,26,.97)'],
      rgba(A, 0.5 * a));
    g.quad([[ox - 326, y0 + 680, 1032], [ox + 326, y0 + 680, 1032],
            [ox + 326, y0 + 320, 1032], [ox - 326, y0 + 320, 1032]],
      rgba(A, 0.10 * a), rgba(A, 0.3 * a), 1.2);
    g.box(ox - 210, y0 + 112, 820, 84, 104, 56,
      ['rgba(214,206,190,.95)', 'rgba(150,144,132,.95)', 'rgba(186,180,166,.95)',
       'rgba(178,172,158,.95)', 'rgba(224,216,200,.95)', 'rgba(120,116,106,.95)'],
      rgba(A, 0.35 * a));
    g.line([ox - 210, y0 + 164, 800], [ox - 186, y0 + 216, 786], wire, 2.2);
    g.dot([ox - 182, y0 + 220, 784], 5, rgba(A, 0.8 * a), rgba(A, 0.25 * a));
    /* the rows, raked up toward the back where the camera is */
    for (r = 0; r < 6; r++) {
      for (k = 0; k < 11; k++) {
        seat(g, ox - 400 + k * 80, y0 + 24 + r * 16, 620 - r * 100, 62, -1,
          'rgba(70,74,64,' + (0.55 * a) + ')',
          'rgba(198,192,176,' + ((0.44 - r * 0.03) * a) + ')');
      }
    }
  }

  SCENES.venues = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(22,27,19,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = 3, head = t * (N - 1), SPAN = 1200;

    var gx = g.W * 0.5, gy = g.H * 0.26;
    var gl = x.createRadialGradient(gx, gy, 0, gx, gy, 620);
    gl.addColorStop(0, rgba(A, 0.12)); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    g.cam.fov = 640;
    var i0 = clamp(Math.floor(head), 0, N - 1), i1 = Math.min(i0 + 1, N - 1);
    var f = ease(clamp(head - i0, 0, 1));
    /* One continuous dolly past three places. Everything between the places is
       a cosine of the whole run, which is level and flat at each subject and
       has no kink at the halfway house the way abs(sin) would. */
    var away = 0.5 - 0.5 * Math.cos(head * TAU);
    g.cam.x = lerp(-SPAN, SPAN, t);
    g.cam.z = 0;
    g.cam.y = lerp(VCAM[i0].y, VCAM[i1].y, f) + away * 90;
    g.cam.yaw = Math.sin(head * Math.PI) * 0.11;
    g.cam.dist = lerp(VCAM[i0].dist, VCAM[i1].dist, f) + away * 420;
    g.cam.pitch = lerp(VCAM[i0].pitch, VCAM[i1].pitch, f);

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 3200, 160);

    /* the world is continuous, so a neighbouring place is still drawn at the
       edge of frame; one that is more than a place and a half away cannot be
       on screen at all and is simply not drawn */
    for (var i = 0; i < N; i++) {
      if (Math.abs(head - i) > 1.35) continue;
      VENUE(g, i, (i - 1) * SPAN, A, clamp(1 - Math.abs(head - i) * 0.62, 0.16, 1), t);
    }
    o.step = clamp(Math.round(head), 0, N - 1);
    o.label = VENUES[o.step];
  };

  /* -------------------------------------------------------------- the room
     Service 04, the closing section. Six audiences, seen from where the
     speaker stands: the camera pulls back and each group arrives and fills in
     turn, so the answer to "who is it for" is watched arriving rather than
     read off a list of six cards.

     Six identical blocks of seats said nothing about who was in them, so no
     two groups are furnished the same way now. A farm briefing is stools in an
     arc round a probe; technicians stand at an open cabinet; students sit at
     desks; an agency sits round one long table; a conference is tight theatre
     rows; a project team stands over a drawing. The arrangement is the answer
     before the caption is read. */
  var HOUSE6 = [
    { k: 'FARM OPERATORS', e: 'field', x: -300, z: 360, y: -150, ty: -96 },
    { k: 'TECHNICAL TEAMS', e: 'cabinet', x: 60, z: 470, y: -150, ty: -96 },
    { k: 'STUDENTS', e: 'desks', x: 400, z: 360, y: -150, ty: -96 },
    { k: 'ORGANISATIONS', e: 'table', x: -520, z: 940, y: 160, ty: 320 },
    { k: 'INDUSTRY PROFESSIONALS', e: 'theatre', x: 30, z: 1080, y: 160, ty: 320 },
    { k: 'PROJECT TEAMS', e: 'plans', x: 580, z: 940, y: 160, ty: 320 }
  ];

  /* a person: a body and a head, because a bare dot floating over a chair
     reads as a lamp rather than as somebody sitting in it */
  function person(g, x, y, z, A, w, h) {
    if (w <= 0.02) return;
    g.line([x, y, z], [x, y + h, z], rgba(A, 0.5 * w), 3.6);
    g.dot([x, y + h + 8, z], 7.5, rgba(A, 0.85 * w), rgba(A, 0.3 * w));
  }

  /* a stool: a pad and three legs */
  function stool(g, x, y, z, w, pad, leg) {
    g.quad([[x - w / 2, y, z - w / 2], [x + w / 2, y, z - w / 2],
            [x + w / 2, y, z + w / 2], [x - w / 2, y, z + w / 2]], pad, null, 0);
    for (var i = 0; i < 4; i++) {
      var lx = x + (i < 2 ? -w / 2 + 6 : w / 2 - 6), lz = z + (i % 2 ? -w / 2 + 6 : w / 2 - 6);
      g.line([lx, y - 46, lz], [lx, y, lz], leg, 2);
    }
  }

  function GROUP(g, b, A, lit, t) {
    var i, k, x, z, an;
    var w = function (n) { return clamp(lit * 1.8 - n * 0.11, 0, 1); };
    var pad = 'rgba(70,74,64,' + (0.3 + 0.5 * lit) + ')';
    var top = 'rgba(198,192,176,' + (0.12 + 0.46 * lit) + ')';
    var leg = 'rgba(150,154,142,' + (0.18 + 0.42 * lit) + ')';
    var wire = 'rgba(190,194,182,' + (0.24 + 0.5 * lit) + ')';

    if (b.e === 'field') {
      /* a briefing in the crop: stools in an arc round a probe in a bag */
      var CX = b.x, CZ = b.z + 130;
      for (i = 0; i < 6; i++) {
        an = -1.0 + (i / 5) * 2.0;
        x = CX + Math.sin(an) * 175;
        z = CZ - Math.cos(an) * 140;
        stool(g, x, b.y + 46, z, 48, top, leg);
        person(g, x, b.y + 46, z, A, w(i), 36);
      }
      g.box(CX, b.y + 16, CZ, 52, 32, 52,
        ['rgba(210,206,196,' + (0.3 + 0.5 * lit) + ')', pad, pad, pad, pad,
         'rgba(120,118,110,' + (0.3 + 0.4 * lit) + ')'], null);
      for (k = 0; k < 3; k++) {
        g.line([CX + (k - 1) * 16, b.y + 32, CZ], [CX + (k - 1) * 22, b.y + 92, CZ],
          'rgba(126,158,84,' + (0.3 + 0.5 * lit) + ')', 2.6);
        g.dot([CX + (k - 1) * 28, b.y + 78, CZ + (k % 2 ? 10 : -10)], 6,
          'rgba(139,175,92,' + (0.25 + 0.45 * lit) + ')', null);
      }
      g.line([CX + 40, b.y, CZ - 10], [CX + 40, b.y + 104, CZ - 10], rgba(A, 0.3 + 0.6 * lit), 4);
      g.dot([CX + 40, b.y + 108, CZ - 10], 8, rgba(A, 0.35 + 0.6 * lit), rgba(A, 0.35 * lit));
      return;
    }

    if (b.e === 'cabinet') {
      /* nobody is sitting down: an open cabinet and the people working on it */
      var kx = b.x, kz = b.z + 190;
      g.line([kx - 38, b.y, kz], [kx - 38, b.y + 56, kz], wire, 3);
      g.line([kx + 38, b.y, kz], [kx + 38, b.y + 56, kz], wire, 3);
      g.box(kx, b.y + 102, kz, 108, 92, 40,
        ['rgba(30,35,32,' + (0.5 + 0.45 * lit) + ')', pad, pad, pad, top, pad],
        rgba(A, 0.25 + 0.55 * lit));
      /* the door, swung open toward the room */
      g.quad([[kx - 54, b.y + 148, kz - 20], [kx - 54, b.y + 56, kz - 20],
              [kx - 116, b.y + 56, kz - 84], [kx - 116, b.y + 148, kz - 84]],
        'rgba(40,46,42,' + (0.4 + 0.4 * lit) + ')', rgba(A, 0.2 + 0.4 * lit), 1.4);
      /* what is inside it */
      for (k = 0; k < 4; k++) {
        g.line([kx - 38, b.y + 138 - k * 22, kz - 21], [kx + 38, b.y + 138 - k * 22, kz - 21],
          rgba(A, (0.2 + 0.6 * lit) * (k === 1 ? 1 : 0.5)), 3.2);
      }
      /* a bench with the tools on it */
      g.box(kx + 158, b.y + 62, kz - 34, 150, 10, 76,
        [top, pad, pad, pad, top, pad], null);
      for (k = 0; k < 4; k++) {
        g.line([kx + 158 + (k % 2 ? 66 : -66), b.y, kz - 34 + (k < 2 ? -30 : 30)],
               [kx + 158 + (k % 2 ? 66 : -66), b.y + 57, kz - 34 + (k < 2 ? -30 : 30)], leg, 2);
      }
      for (k = 0; k < 3; k++) {
        g.line([kx + 108 + k * 34, b.y + 68, kz - 44], [kx + 120 + k * 34, b.y + 68, kz - 22],
          rgba(A, 0.3 + 0.5 * lit), 3);
      }
      [[-96, 60], [-20, 96], [66, 78], [140, 110]].forEach(function (p, n) {
        person(g, kx + p[0], b.y, kz - p[1], A, w(n), 66);
      });
      return;
    }

    if (b.e === 'desks') {
      /* a classroom: every seat has something to write on */
      for (i = 0; i < 2; i++) {
        for (k = 0; k < 3; k++) {
          x = b.x - 108 + k * 108;
          z = b.z + 50 + i * 168;
          /* a two-seat desk: one long top on two legs, with two behind it */
          g.quad([[x - 48, b.y + 84 + i * 30, z - 58], [x + 48, b.y + 84 + i * 30, z - 58],
                  [x + 48, b.y + 68 + i * 30, z - 96], [x - 48, b.y + 68 + i * 30, z - 96]],
            top, leg, 1.4);
          g.line([x - 42, b.y + i * 30, z - 77], [x - 42, b.y + 72 + i * 30, z - 77], leg, 2.4);
          g.line([x + 42, b.y + i * 30, z - 77], [x + 42, b.y + 72 + i * 30, z - 77], leg, 2.4);
          for (var q = 0; q < 2; q++) {
            var qx = x + (q ? 26 : -26);
            g.quad([[qx - 19, b.y + 46 + i * 30, z - 19], [qx + 19, b.y + 46 + i * 30, z - 19],
                    [qx + 19, b.y + 46 + i * 30, z + 19], [qx - 19, b.y + 46 + i * 30, z + 19]],
              pad, null, 0);
            g.line([qx, b.y + i * 30, z], [qx, b.y + 46 + i * 30, z], leg, 2.4);
            person(g, qx, b.y + 46 + i * 30, z, A, w(i * 6 + k * 2 + q), 36);
          }
        }
      }
      return;
    }

    if (b.e === 'table') {
      /* an agency round one table, facing each other rather than a screen */
      var tx = b.x, tz = b.z + 120;
      g.box(tx, b.y + 62, tz, 300, 12, 130, [top, pad, pad, pad, top, pad], null);
      for (k = 0; k < 4; k++) {
        g.line([tx + (k % 2 ? 132 : -132), b.y, tz + (k < 2 ? -52 : 52)],
               [tx + (k % 2 ? 132 : -132), b.y + 56, tz + (k < 2 ? -52 : 52)], leg, 2.4);
      }
      for (i = 0; i < 2; i++) {
        for (k = 0; k < 4; k++) {
          x = tx - 108 + k * 72;
          z = tz + (i ? 116 : -116);
          stool(g, x, b.y + 46, z, 44, top, leg);
          person(g, x, b.y + 46, z, A, w(i * 4 + k), 36);
        }
      }
      /* papers on it */
      for (k = 0; k < 3; k++) {
        g.quad([[tx - 90 + k * 80, b.y + 69, tz - 24], [tx - 40 + k * 80, b.y + 69, tz - 24],
                [tx - 40 + k * 80, b.y + 69, tz + 20], [tx - 90 + k * 80, b.y + 69, tz + 20]],
          rgba(A, 0.10 + 0.3 * lit), rgba(A, 0.2 + 0.4 * lit), 1);
      }
      return;
    }

    if (b.e === 'theatre') {
      /* a conference floor: tight rows, everybody facing the same way */
      for (i = 0; i < 3; i++) {
        for (k = 0; k < 6; k++) {
          x = b.x - 175 + k * 70;
          z = b.z + 40 + i * 88;
          seat(g, x, b.y + 30 + i * 22, z, 58, 1, pad, top);
          person(g, x, b.y + 30 + i * 22, z, A, w(i * 6 + k), 34);
        }
      }
      /* the board they are all looking at */
      g.box(b.x, b.y + 116, b.z - 96, 190, 104, 8,
        ['rgba(24,29,26,' + (0.5 + 0.45 * lit) + ')', pad, pad, pad, top, pad],
        rgba(A, 0.3 + 0.5 * lit));
      g.line([b.x - 72, b.y, b.z - 96], [b.x - 72, b.y + 66, b.z - 96], wire, 2);
      g.line([b.x + 72, b.y, b.z - 96], [b.x + 72, b.y + 66, b.z - 96], wire, 2);
      return;
    }

    /* a project team standing over a drawing, which is where this one starts */
    var px = b.x, pz = b.z + 110;
    g.box(px, b.y + 70, pz, 260, 12, 160, [top, pad, pad, pad, top, pad], null);
    for (k = 0; k < 4; k++) {
      g.line([px + (k % 2 ? 112 : -112), b.y, pz + (k < 2 ? -66 : 66)],
             [px + (k % 2 ? 112 : -112), b.y + 64, pz + (k < 2 ? -66 : 66)], leg, 2.4);
    }
    /* the drawing, and the roll beside it */
    g.quad([[px - 96, b.y + 77, pz - 54], [px + 60, b.y + 77, pz - 54],
            [px + 60, b.y + 77, pz + 48], [px - 96, b.y + 77, pz + 48]],
      rgba(A, 0.10 + 0.26 * lit), rgba(A, 0.3 + 0.5 * lit), 1.4);
    for (k = 0; k < 4; k++) {
      g.line([px - 88 + k * 40, b.y + 78, pz - 48], [px - 88 + k * 40, b.y + 78, pz + 42],
        rgba(A, 0.16 + 0.3 * lit), 1.2);
    }
    g.line([px + 78, b.y + 78, pz - 40], [px + 112, b.y + 78, pz + 34],
      'rgba(214,208,192,' + (0.3 + 0.5 * lit) + ')', 7);
    /* three of them, leaning in on the near side */
    [[-70, -110], [10, -122], [86, -104]].forEach(function (p, n) {
      person(g, px + p[0], b.y, pz + p[1], A, w(n), 68);
    });
    /* and the stakes that will end up in the ground */
    for (k = 0; k < 2; k++) {
      g.line([px - 150 - k * 34, b.y, pz + 60], [px - 150 - k * 34, b.y + 92, pz + 60], wire, 2.2);
      g.dot([px - 150 - k * 34, b.y + 96, pz + 60], 5, rgba(A, 0.25 + 0.5 * lit), null);
    }
  }

  SCENES.audience = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(20,24,18,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = HOUSE6.length, head = t * (N - 1);
    var cur = clamp(Math.floor(head), 0, N - 1), nxt = Math.min(cur + 1, N - 1);
    var e = ease(clamp(head - cur, 0, 1));

    g.cam.fov = 640;
    g.cam.dist = lerp(150, 320, ease(t));
    g.cam.y = lerp(-150, -96, ease(t));
    g.cam.z = lerp(40, 60, ease(t));
    g.cam.pitch = lerp(0.05, 0.14, ease(t));
    /* The aim moves between the block being named and the next one, never in a
       step: a jump here reads as the camera being yanked across the room. */
    var lookX = lerp(HOUSE6[cur].x, HOUSE6[nxt].x, e);
    var lookZ = lerp(HOUSE6[cur].z, HOUSE6[nxt].z, e);
    /* For most of the travel the shot follows the block being named. Over the
       last stretch it lets go and settles on the middle of the room, because
       the closing frame is the whole room and not the sixth group in it. */
    var settle = ease(clamp((t - 0.55) / 0.45, 0, 1));
    g.cam.x = lerp(lookX * 0.24, 30, settle);
    g.cam.yaw = clamp(Math.atan2(lookX - g.cam.x,
      Math.max(340, lookZ - g.cam.z + g.cam.dist)) * 0.72 * (1 - settle), -0.42, 0.42);

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 2600, 170);

    /* The edge of the platform the room is being addressed from, so the point
       of view is somebody's and not a floating camera's. Drawn as lines rather
       than a box: a filled face this close to the camera has the smallest
       depth in the scene, so it paints last and buries the names of the front
       row underneath it. */
    for (var e2 = 0; e2 < 2; e2++) {
      var ey = -150 - e2 * 26;
      g.line([-620, ey, -150], [620, ey, -150], rgba(A, 0.30 - e2 * 0.14), 2 - e2 * 0.6);
    }
    g.line([-620, -150, -150], [-620, -176, -150], rgba(A, 0.22), 1.6);
    g.line([620, -150, -150], [620, -176, -150], rgba(A, 0.22), 1.6);

    for (var i = 0; i < N; i++) {
      var b6 = HOUSE6[i], lit6 = clamp(head - i + 1, 0, 1);
      GROUP(g, b6, A, lit6, t);
      g.tag([b6.x, b6.y + b6.ty, b6.z], b6.k,
        lit6 > 0.55 ? rgba(A, 1) : 'rgba(242,236,225,.26)', 12.5, 'center');
    }

    o.step = clamp(Math.round(head), 0, N - 1);
    o.label = HOUSE6[o.step].k;
  };

  /* =========================================================== service 02
     Electrical and engineering. Five scenes, all of them the same subject at
     different distances: what is behind the wall, what is under the ground,
     and what stands between a storm and the equipment. */

  /* A run of breakers on a DIN rail. It is the unit everything electrical is
     counted in, so it turns up in three of these scenes at three sizes. */
  function breakers(g, cx, cy, cz, n, on, A, s, live) {
    var w = 17 * s, gap = 2.4 * s, tot = n * (w + gap) - gap, i;
    var up = live === undefined ? 1 : live;
    g.line([cx - tot / 2 - 8 * s, cy, cz + 2 * s], [cx + tot / 2 + 8 * s, cy, cz + 2 * s],
      'rgba(146,150,138,.9)', 3 * s);
    for (i = 0; i < n; i++) {
      var bx = cx - tot / 2 + w / 2 + i * (w + gap);
      g.box(bx, cy + 17 * s, cz, w, 36 * s, 22 * s,
        ['rgba(230,228,220,.97)', 'rgba(148,146,138,.97)', 'rgba(196,194,186,.97)',
         'rgba(184,182,174,.97)', 'rgba(214,212,204,.97)', 'rgba(118,116,110,.97)'], null);
      var ty = cy + (up > 0.5 ? 26 : 11) * s;
      g.quad([[bx - 4.5 * s, ty, cz - 12 * s], [bx + 4.5 * s, ty, cz - 12 * s],
              [bx + 4.5 * s, ty - 8 * s, cz - 12 * s], [bx - 4.5 * s, ty - 8 * s, cz - 12 * s]],
        up > 0.5 ? rgba(A, 0.3 + 0.55 * on) : 'rgba(168,74,58,.95)', 'rgba(58,58,54,.9)', 1);
    }
  }

  /* an earth electrode: the rod, its clamp, and the conductor leaving it */
  function electrode(g, cx, cz, depth, A, a) {
    g.line([cx, -150, cz], [cx, -150 - depth, cz], 'rgba(196,142,86,' + (0.9 * a) + ')', 5);
    g.line([cx - 12, -168, cz], [cx + 12, -168, cz], 'rgba(214,168,110,' + (0.9 * a) + ')', 4);
    g.dot([cx, -150, cz], 5, rgba(A, 0.7 * a), rgba(A, 0.25 * a));
  }

  /* ------------------------------------------------------------- the board
     The hero. It opens on one breaker, close enough to see the toggle, and
     pulls back until the board is a thing on a wall in a building with a
     supply coming into it and an earth leaving it. The whole service at three
     distances, in one move. */
  SCENES.board = function (g, t, o) {
    var A = o.accent, x = g.x, k;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(21,24,19,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);
    var e = ease(t);
    var gx = g.W * 0.5, gy = g.H * 0.42;
    var gl = x.createRadialGradient(gx, gy, 0, gx, gy, 520);
    gl.addColorStop(0, rgba(A, 0.13)); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    g.cam.fov = 640;
    g.cam.dist = lerp(160, 1080, e);
    g.cam.x = lerp(-6, -160, e);
    g.cam.y = lerp(96, 96, e);
    g.cam.z = -230;
    g.cam.yaw = lerp(0.02, 0.20, e);
    g.cam.pitch = lerp(0.005, 0.09, e);

    floor(g, -150, seg(t, 0.32, 0.78), 'rgba(242,236,225,.10)', 1900, 150);

    /* the wall, and then the building it is part of */
    var wall = seg(t, 0.22, 0.62);
    if (wall > 0.01) {
      g.quad([[-700, -150, 46], [700, -150, 46], [700, 470, 46], [-700, 470, 46]],
        'rgba(31,36,29,' + (0.95 * wall) + ')', 'rgba(128,136,118,' + (0.55 * wall) + ')', 2);
      for (k = -2; k <= 2; k++) {
        g.line([k * 280, -150, 45], [k * 280, 470, 45],
          'rgba(110,118,100,' + (0.26 * wall) + ')', 1.2);
      }
      /* a window either side, so the wall reads as a building and not a flat */
      for (k = -1; k <= 1; k += 2) {
        g.quad([[k * 440 - 110, 300, 45], [k * 440 + 110, 300, 45],
                [k * 440 + 110, 110, 45], [k * 440 - 110, 110, 45]],
          rgba(A, 0.06 * wall), rgba(A, 0.30 * wall), 1.4);
      }
    }
    var out = seg(t, 0.55, 0.95);
    if (out > 0.01) {
      /* the roof line, and the service coming in off the pole */
      g.line([-700, 470, 46], [0, 620, 46], 'rgba(120,126,110,' + (0.5 * out) + ')', 2.4);
      g.line([700, 470, 46], [0, 620, 46], 'rgba(120,126,110,' + (0.5 * out) + ')', 2.4);
      g.line([-1050, -150, -60], [-1050, 560, -60], 'rgba(140,146,128,' + (0.7 * out) + ')', 4);
      g.line([-1120, 520, -60], [-980, 520, -60], 'rgba(140,146,128,' + (0.7 * out) + ')', 3);
      for (k = 0; k < 3; k++) {
        g.line([-1030, 512 - k * 16, -60], [-360, 300 - k * 16, 20],
          'rgba(150,156,138,' + (0.5 * out) + ')', 1.8);
      }
      /* and what is running down it */
      for (k = 0; k < 4; k++) {
        var ph = ((t * 1.6 + k * 0.25) % 1);
        g.dot([lerp(-1030, -360, ph), lerp(512, 300, ph), lerp(-60, 20, ph)], 3.6,
          rgba(A, 0.9 * out), rgba(A, 0.32 * out));
      }
      g.line([-360, 300, 20], [-150, 250, 8], 'rgba(150,156,138,' + (0.5 * out) + ')', 2.4);
    }

    /* the board itself */
    g.box(0, 90, 0, 300, 400, 74,
      ['rgba(226,224,216,.97)', 'rgba(134,132,124,.97)', 'rgba(184,182,174,.97)',
       'rgba(172,170,162,.97)', 'rgba(208,206,198,.97)', 'rgba(108,106,100,.97)'],
      rgba(A, 0.28 + 0.3 * (1 - e)));
    /* the inner face the gear is mounted on */
    g.quad([[-126, 258, -38], [126, 258, -38], [126, -76, -38], [-126, -76, -38]],
      'rgba(30,34,28,.96)', rgba(A, 0.3), 1.2);
    breakers(g, 0, 190, -50, 9, 1, A, 1.35, 1);
    breakers(g, 0, 96, -50, 9, 0.8, A, 1.35, 1);
    breakers(g, -30, 2, -50, 5, 0.55, A, 1.35, 1);
    /* the main switch, bigger than the rest */
    g.box(84, 20, -50, 62, 50, 30,
      ['rgba(232,230,222,.97)', 'rgba(150,148,140,.97)', 'rgba(196,194,186,.97)',
       'rgba(186,184,176,.97)', 'rgba(214,212,204,.97)', 'rgba(120,118,112,.97)'], null);
    g.quad([[74, 34, -66], [94, 34, -66], [94, 14, -66], [74, 14, -66]],
      rgba(A, 0.75), 'rgba(58,58,54,.9)', 1.2);

    /* the earth leaving the bottom of it and going into the ground */
    g.line([-60, -76, -30], [-60, -150, -30], 'rgba(196,142,86,.85)', 4);
    electrode(g, -60, -30, 190, A, 0.9);
    for (k = 0; k < 3; k++) {
      var pe = ((t * 1.1 + k * 0.33) % 1);
      g.dot([-60, lerp(-70, -320, pe), -30], 3,
        rgba(A, 0.75 * (1 - pe)), rgba(A, 0.25 * (1 - pe)));
    }
  };

  /* --------------------------------------------------------- three premises
     Section 01. The same trade at three scales, so the scene is three
     buildings and the camera reframes for each: a house does not fill the
     shot a factory needs. */
  var PREM = [
    { k: 'DOMESTIC', dist: 560, y: -40, pitch: 0.12 },
    { k: 'COMMERCIAL', dist: 980, y: 240, pitch: 0.09 },
    { k: 'INDUSTRIAL', dist: 1120, y: 60, pitch: 0.14 }
  ];

  function PREMISE(g, idx, A, a, drop, t) {
    var y0 = -150 + drop, i, k, ph;
    var wire = 'rgba(150,156,138,' + (0.62 * a) + ')';
    var wall = 'rgba(33,38,30,' + (0.95 * a) + ')';
    var edge = 'rgba(140,148,128,' + (0.72 * a) + ')';

    if (idx === 0) {
      /* a house: one board, a handful of circuits, one earth */
      g.quad([[-230, y0, 60], [230, y0, 60], [230, y0 + 250, 60], [-230, y0 + 250, 60]],
        wall, edge, 1.6);
      g.line([-230, y0 + 250, 60], [0, y0 + 380, 60], edge, 2.4);
      g.line([230, y0 + 250, 60], [0, y0 + 380, 60], edge, 2.4);
      /* windows */
      for (k = -1; k <= 1; k += 2) {
        g.quad([[k * 120 - 44, y0 + 170, 58], [k * 120 + 44, y0 + 170, 58],
                [k * 120 + 44, y0 + 96, 58], [k * 120 - 44, y0 + 96, 58]],
          rgba(A, 0.10 * a), rgba(A, 0.32 * a), 1.2);
      }
      /* the consumer unit on the wall, and the circuits behind it */
      g.box(-6, y0 + 190, 46, 96, 62, 26,
        ['rgba(226,224,216,' + (0.95 * a) + ')', 'rgba(134,132,124,' + (0.95 * a) + ')',
         'rgba(184,182,174,' + (0.95 * a) + ')', 'rgba(172,170,162,' + (0.95 * a) + ')',
         'rgba(208,206,198,' + (0.95 * a) + ')', 'rgba(108,106,100,' + (0.95 * a) + ')'],
        rgba(A, 0.45 * a));
      breakers(g, -6, y0 + 178, 32, 6, a, A, 0.55, 1);
      var RUN = [[-160, 120], [-70, 60], [80, 90], [170, 150]];
      for (k = 0; k < RUN.length; k++) {
        g.line([-6, y0 + 190, 44], [RUN[k][0], y0 + 190 + RUN[k][1] * 0.2, 58],
          rgba(A, 0.28 * a), 1.6, [5, 7]);
        g.line([RUN[k][0], y0 + 190 + RUN[k][1] * 0.2, 58], [RUN[k][0], y0 + RUN[k][1], 58],
          rgba(A, 0.28 * a), 1.6, [5, 7]);
        g.dot([RUN[k][0], y0 + RUN[k][1], 57], 5, rgba(A, 0.6 * a), rgba(A, 0.2 * a));
      }
      g.line([-6, y0 + 160, 44], [-6, y0, 44], 'rgba(196,142,86,' + (0.8 * a) + ')', 3);
      electrode(g, 60, -160, 150, A, a);
      g.line([-6, y0 + 2, 44], [60, y0 + 2, -160], 'rgba(196,142,86,' + (0.55 * a) + ')', 2.4);
      return;
    }

    if (idx === 1) {
      /* an office block: a riser, and a board on every floor */
      var FL = 4;
      for (i = 0; i < FL; i++) {
        var fy = y0 + i * 200;
        g.quad([[-300, fy, 90], [300, fy, 90], [300, fy + 190, 90], [-300, fy + 190, 90]],
          wall, edge, 1.4);
        for (k = -2; k <= 2; k++) {
          g.quad([[k * 108 - 40, fy + 150, 88], [k * 108 + 40, fy + 150, 88],
                  [k * 108 + 40, fy + 50, 88], [k * 108 - 40, fy + 50, 88]],
            rgba(A, 0.07 * a), rgba(A, 0.26 * a), 1);
        }
        /* the board on this floor, hung off the riser */
        g.box(-250, fy + 100, 70, 56, 74, 22,
          ['rgba(226,224,216,' + (0.95 * a) + ')', 'rgba(134,132,124,' + (0.95 * a) + ')',
           'rgba(184,182,174,' + (0.95 * a) + ')', 'rgba(172,170,162,' + (0.95 * a) + ')',
           'rgba(208,206,198,' + (0.95 * a) + ')', 'rgba(108,106,100,' + (0.95 * a) + ')'],
          rgba(A, 0.4 * a));
        g.line([-250, fy + 100, 58], [-186, fy + 100, 58], rgba(A, 0.3 * a), 1.6, [4, 6]);
      }
      /* the riser, and the supply climbing it */
      g.line([-250, y0, 62], [-250, y0 + FL * 200, 62], 'rgba(180,186,166,' + (0.7 * a) + ')', 5);
      for (k = 0; k < 5; k++) {
        ph = ((t * 1.2 + k * 0.2) % 1);
        g.dot([-250, lerp(y0, y0 + FL * 200, ph), 60], 4,
          rgba(A, 0.85 * a * (1 - ph * 0.4)), rgba(A, 0.3 * a));
      }
      /* the intake at the bottom, and the earth under it */
      g.box(-250, y0 + 66, 40, 96, 132, 44,
        ['rgba(222,220,212,' + (0.95 * a) + ')', 'rgba(130,128,120,' + (0.95 * a) + ')',
         'rgba(180,178,170,' + (0.95 * a) + ')', 'rgba(168,166,158,' + (0.95 * a) + ')',
         'rgba(204,202,194,' + (0.95 * a) + ')', 'rgba(104,102,96,' + (0.95 * a) + ')'],
        rgba(A, 0.5 * a));
      breakers(g, -250, y0 + 40, 16, 7, a, A, 0.7, 1);
      for (k = 0; k < 3; k++) electrode(g, -170 + k * 90, -230, 170, A, a);
      g.line([-170, y0 + 2, -230], [10, y0 + 2, -230], 'rgba(196,142,86,' + (0.5 * a) + ')', 2.4);
      return;
    }

    /* A factory: a shed with no wall on the camera's side.

       It had one to begin with, and an opaque quad across the front of a
       building buries everything the section is about. So the near side is
       open, the roof is trusses rather than a filled plane, and the only
       solid surface is the far wall, which gives the switchboards something
       to stand against. */
    var HW = 720, HH = 320, HD = 400;
    g.quad([[-HW, y0, HD], [HW, y0, HD], [HW, y0 + HH, HD], [-HW, y0 + HH, HD]],
      wall, edge, 1.6);
    for (k = -3; k <= 3; k++) {
      /* the frames the shed is made of */
      g.line([k * 240, y0, -HD], [k * 240, y0 + HH, -HD], edge, 2.6);
      g.line([k * 240, y0, HD], [k * 240, y0 + HH, HD], edge, 2);
      g.line([k * 240, y0 + HH, -HD], [k * 240, y0 + HH + 60, 0], edge, 2.2);
      g.line([k * 240, y0 + HH, HD], [k * 240, y0 + HH + 60, 0], edge, 2.2);
    }
    /* purlins along the length, and the ridge */
    for (k = 0; k < 4; k++) {
      var pz = -HD + k * (HD * 2 / 3);
      g.line([-HW, y0 + HH, pz], [HW, y0 + HH, pz], 'rgba(120,128,110,' + (0.34 * a) + ')', 1.4);
    }
    g.line([-HW, y0 + HH + 60, 0], [HW, y0 + HH + 60, 0], edge, 2.6);
    g.line([-HW, y0, -HD], [HW, y0, -HD], 'rgba(120,128,110,' + (0.4 * a) + ')', 2);

    /* the main switchboard: a run of cubicles against the far wall */
    for (k = 0; k < 4; k++) {
      g.box(-470 + k * 122, y0 + 115, 300, 112, 230, 74,
        ['rgba(224,222,214,' + (0.95 * a) + ')', 'rgba(132,130,122,' + (0.95 * a) + ')',
         'rgba(182,180,172,' + (0.95 * a) + ')', 'rgba(170,168,160,' + (0.95 * a) + ')',
         'rgba(206,204,196,' + (0.95 * a) + ')', 'rgba(106,104,98,' + (0.95 * a) + ')'],
        rgba(A, 0.42 * a));
      breakers(g, -470 + k * 122, y0 + 150, 260, 5, a, A, 0.66, 1);
      g.dot([-470 + k * 122 + 42, y0 + 200, 260], 5, rgba(A, 0.85 * a), rgba(A, 0.3 * a));
    }
    /* the busbar overhead, and the machines hanging off it */
    g.line([-540, y0 + 280, 120], [580, y0 + 280, 120], rgba(A, 0.55 * a), 4);
    for (k = 0; k < 4; k++) {
      var mx = -300 + k * 210;
      g.line([mx, y0 + 280, 120], [mx, y0 + 140, -20], rgba(A, 0.4 * a), 2.2, [6, 8]);
      g.box(mx, y0 + 70, -20, 130, 140, 130,
        ['rgba(52,58,48,' + (0.95 * a) + ')', 'rgba(30,34,28,' + (0.95 * a) + ')',
         'rgba(40,45,37,' + (0.95 * a) + ')', 'rgba(40,45,37,' + (0.95 * a) + ')',
         'rgba(66,72,58,' + (0.95 * a) + ')', 'rgba(24,28,22,' + (0.95 * a) + ')'],
        rgba(A, 0.34 * a));
      ph = ((t * 1.4 + k * 0.25) % 1);
      g.dot([mx, y0 + 148 - ph * 8, -20], 5.5, rgba(A, 0.75 * a), rgba(A, 0.28 * a));
    }
    /* and the earthing under all of it */
    for (k = 0; k < 4; k++) electrode(g, -440 + k * 280, -330, 210, A, a);
    g.line([-440, y0 + 2, -330], [400, y0 + 2, -330], 'rgba(196,142,86,' + (0.55 * a) + ')', 2.8);
  }

  SCENES.premises = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(22,26,20,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = PREM.length, head = t * (N - 1);
    var cur = clamp(Math.floor(head), 0, N - 1), frac = clamp(head - cur, 0, 1);
    var nxt = Math.min(cur + 1, N - 1), e = ease(frac);

    var gx = g.W * 0.66, gy = g.H * 0.3;
    var gl = x.createRadialGradient(gx, gy, 0, gx, gy, 560);
    gl.addColorStop(0, rgba(A, 0.13)); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    g.cam.fov = 640;
    g.cam.dist = lerp(PREM[cur].dist, PREM[nxt].dist, e);
    g.cam.y = lerp(PREM[cur].y, PREM[nxt].y, e);
    g.cam.pitch = lerp(PREM[cur].pitch, PREM[nxt].pitch, e);
    g.cam.x = 0; g.cam.z = 0;
    g.cam.yaw = lerp(0.20, -0.16, t);

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 2400, 160);

    if (1 - e > 0.01) PREMISE(g, cur, A, 1 - e, e * 420, t);
    if (e > 0.01 && nxt !== cur) PREMISE(g, nxt, A, e, (1 - e) * -420, t);

    o.step = frac > 0.5 ? nxt : cur;
    o.label = PREM[o.step].k;
  };

  /* ------------------------------------------------------------- the earth
     Section 02. Everything else on this page happens above the ground, so
     this one goes under it: the camera sinks through the floor and the
     ground turns to glass, because the only way to show the part of the job
     nobody sees is to stop pretending the ground is opaque. */
  SCENES.earthing = function (g, t, o) {
    var A = o.accent, x = g.x, k, i;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(0.5, 'rgba(20,23,18,1)');
    sky.addColorStop(1, 'rgba(30,26,20,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = 4, head = t * (N - 1);
    function on(i2) { return clamp(1 - Math.abs(head - i2) * 0.7, 0, 1); }
    function lit(i2) { return head >= i2 - 0.35 ? 1 : 0; }
    var down = ease(clamp(t * 1.15, 0, 1));      /* how far below ground we are */

    g.cam.fov = 640;
    g.cam.dist = lerp(470, 740, ease(t));
    g.cam.y = lerp(60, -300, down);
    g.cam.z = lerp(-140, -60, ease(t));
    g.cam.x = lerp(-40, 60, ease(t));
    g.cam.yaw = lerp(0.22, -0.10, ease(t));
    g.cam.pitch = lerp(0.10, 0.02, down);

    /* the ground: a grid that fades as we drop through it, and a filled plane
       that goes translucent so what is underneath can be read */
    floor(g, -150, 1 - down * 0.65, 'rgba(242,236,225,.10)', 1600, 130);
    g.quad([[-900, -150, -700], [900, -150, -700], [900, -150, 700], [-900, -150, 700]],
      'rgba(62,52,36,' + (0.62 - 0.4 * down) + ')', 'rgba(178,144,96,' + (0.45) + ')', 2);
    /* the cut edge of the ground, so it is obvious we are looking under it */
    for (var ge = -1; ge <= 1; ge += 2) {
      g.line([-900, -150, ge * 700], [900, -150, ge * 700],
        'rgba(178,144,96,' + (0.2 + 0.35 * down) + ')', 2.4);
      g.quad([[-900, -150, ge * 700], [900, -150, ge * 700],
              [900, -560, ge * 700], [-900, -560, ge * 700]],
        'rgba(38,31,22,' + (0.5 * down) + ')', null, 0);
    }

    /* what stands on top of it, small and never the subject */
    g.line([-260, -150, 40], [-260, 60, 40], 'rgba(150,156,138,.7)', 3.4);
    g.box(-260, 110, 40, 90, 110, 34,
      ['rgba(222,220,212,.95)', 'rgba(130,128,120,.95)', 'rgba(180,178,170,.95)',
       'rgba(168,166,158,.95)', 'rgba(204,202,194,.95)', 'rgba(104,102,96,.95)'],
      rgba(A, 0.35));
    breakers(g, -260, 92, 20, 5, 0.7, A, 0.6, 1);

    /* 01 the first rod goes down */
    var d1 = 150 + lit(0) * (140 + on(0) * 60);
    g.line([0, -150, 0], [0, -150 - d1 * (0.5 + 0.5 * lit(0)), 0],
      'rgba(200,146,90,.95)', 7);
    g.line([-16, -168, 0], [16, -168, 0], 'rgba(220,172,112,.95)', 5);
    g.dot([0, -150, 0], 7, rgba(A, 0.85), rgba(A, 0.3));

    /* 02 coupled and driven on, and two more beside it */
    if (lit(1)) {
      var w2 = 0.4 + 0.6 * on(1);
      g.line([0, -150 - d1, 0], [0, -150 - d1 - 260 * w2, 0], 'rgba(184,132,78,.9)', 6.4);
      /* the coupler */
      g.box(0, -150 - d1, 0, 26, 26, 26,
        ['rgba(226,182,124,.95)', 'rgba(150,112,68,.95)', 'rgba(196,150,96,.95)',
         'rgba(186,142,90,.95)', 'rgba(214,170,112,.95)', 'rgba(126,94,58,.95)'], null);
      for (k = -1; k <= 1; k += 2) {
        g.line([k * 210, -150, k * 120], [k * 210, -150 - (d1 + 200 * w2), k * 120],
          'rgba(190,138,82,' + (0.75 * w2) + ')', 5.4);
        g.dot([k * 210, -150, k * 120], 6, rgba(A, 0.6 * w2), rgba(A, 0.22 * w2));
      }
    }

    /* 03 the conductor between them and the pit it is brought back to */
    if (lit(2)) {
      var w3 = 0.4 + 0.6 * on(2);
      g.line([-210, -186, -120], [0, -186, 0], 'rgba(196,142,86,' + (0.9 * w3) + ')', 4.4);
      g.line([0, -186, 0], [210, -186, 120], 'rgba(196,142,86,' + (0.9 * w3) + ')', 4.4);
      g.line([0, -186, 0], [-260, -186, 40], 'rgba(196,142,86,' + (0.8 * w3) + ')', 4);
      g.line([-260, -186, 40], [-260, -150, 40], 'rgba(196,142,86,' + (0.8 * w3) + ')', 4);
      /* the inspection chamber, open, because that is the point of it */
      g.box(150, -168, -190, 130, 96, 130,
        ['rgba(206,202,192,' + (0.9 * w3) + ')', 'rgba(120,118,110,' + (0.9 * w3) + ')',
         'rgba(168,164,156,' + (0.9 * w3) + ')', 'rgba(156,152,146,' + (0.9 * w3) + ')',
         'rgba(24,26,20,' + (0.9 * w3) + ')', 'rgba(96,94,88,' + (0.9 * w3) + ')'],
        rgba(A, 0.4 * w3));
      g.line([150, -132, -190], [150, -186, -190], 'rgba(196,142,86,' + (0.9 * w3) + ')', 4);
      g.line([150, -186, -190], [0, -186, 0], 'rgba(196,142,86,' + (0.85 * w3) + ')', 4);
      g.dot([150, -140, -190], 7, rgba(A, 0.9 * w3), rgba(A, 0.35 * w3));
    }

    /* 04 the test: three spikes, and a number that means something */
    if (lit(3)) {
      var w4 = 0.4 + 0.6 * on(3);
      var SP = [[430, 260], [560, -60], [330, -320]];
      for (k = 0; k < SP.length; k++) {
        g.line([SP[k][0], -150, SP[k][1]], [SP[k][0], -150 - 90, SP[k][1]],
          'rgba(196,200,188,' + (0.7 * w4) + ')', 3);
        g.dot([SP[k][0], -150, SP[k][1]], 5, rgba(A, 0.7 * w4), null);
        g.line([SP[k][0], -160, SP[k][1]], [150, -160, -190], rgba(A, 0.30 * w4), 1.6, [6, 8]);
      }
      for (k = 0; k < 4; k++) {
        var ph = ((t * 1.5 + k * 0.25) % 1);
        g.dot([lerp(430, 150, ph), -160, lerp(260, -190, ph)], 3,
          rgba(A, 0.8 * w4 * (1 - ph)), rgba(A, 0.25 * w4 * (1 - ph)));
      }
      g.tag([150, -60, -190], '6.66 Ω', rgba(A, w4), 26, 'center');
      g.tag([150, -96, -190], 'EARTH RESISTANCE', 'rgba(242,236,225,' + (0.5 * w4) + ')', 11, 'center');
    }

    o.step = clamp(Math.round(head), 0, N - 1);
  };

  /* ------------------------------------------------------- the route
     Section 04. The five things between the storm and the equipment, laid
     out as one line the camera drives along, with the earthing conductor
     running under all of it. A surge arrives at the left and is put into the
     ground at the second station, which is the whole argument. */
  var ROUTE = ['POWER IN', 'SURGE PROTECTION', 'DISTRIBUTION', 'THE SYSTEM', 'FIELD DEVICES'];

  function STATION(g, idx, ox, A, a, t, surge) {
    var y0 = -150, k, ph;
    var wire = 'rgba(150,156,138,' + (0.62 * a) + ')';
    var boxf = ['rgba(224,222,214,' + (0.95 * a) + ')', 'rgba(132,130,122,' + (0.95 * a) + ')',
                'rgba(182,180,172,' + (0.95 * a) + ')', 'rgba(170,168,160,' + (0.95 * a) + ')',
                'rgba(206,204,196,' + (0.95 * a) + ')', 'rgba(106,104,98,' + (0.95 * a) + ')'];

    if (idx === 0) {
      /* the pole the supply comes off */
      g.line([ox, y0, 0], [ox, y0 + 420, 0], 'rgba(140,146,128,' + (0.85 * a) + ')', 6);
      g.line([ox - 90, y0 + 380, 0], [ox + 90, y0 + 380, 0], 'rgba(140,146,128,' + (0.85 * a) + ')', 4);
      for (k = -1; k <= 1; k++) {
        g.line([ox + k * 66, y0 + 372, 0], [ox + k * 66, y0 + 352, 0], wire, 2.4);
        g.dot([ox + k * 66, y0 + 348, 0], 4, rgba(A, 0.5 * a), null);
      }
      g.box(ox + 40, y0 + 160, -20, 70, 96, 30, boxf, rgba(A, 0.35 * a));
      for (k = 0; k < 3; k++) {
        g.line([ox + 22, y0 + 186 - k * 18, -36], [ox + 22 + 36, y0 + 186 - k * 18, -36],
          rgba(A, 0.6 * a), 2.4);
      }
      return;
    }

    if (idx === 1) {
      /* the SPD enclosure: modules on a rail, and the fat conductor to earth */
      g.line([ox, y0, 0], [ox, y0 + 150, 0], wire, 4);
      g.box(ox, y0 + 260, 0, 210, 240, 76, boxf, rgba(A, 0.5 * a));
      g.quad([[ox - 84, y0 + 358, -40], [ox + 84, y0 + 358, -40],
              [ox + 84, y0 + 168, -40], [ox - 84, y0 + 168, -40]],
        'rgba(28,32,26,' + (0.95 * a) + ')', rgba(A, 0.3 * a), 1.2);
      /* AC SPD: four fat modules */
      for (k = 0; k < 4; k++) {
        g.box(ox - 60 + k * 34, y0 + 320, -54, 28, 60, 24,
          ['rgba(176,66,54,' + (0.95 * a) + ')', 'rgba(96,36,30,' + (0.95 * a) + ')',
           'rgba(140,52,42,' + (0.95 * a) + ')', 'rgba(132,50,40,' + (0.95 * a) + ')',
           'rgba(196,76,62,' + (0.95 * a) + ')', 'rgba(80,30,24,' + (0.95 * a) + ')'], null);
      }
      /* data / signal SPD: smaller, and a different colour, because it is a
         different job and the page says so */
      for (k = 0; k < 5; k++) {
        g.box(ox - 62 + k * 28, y0 + 232, -54, 22, 44, 22,
          ['rgba(70,110,170,' + (0.95 * a) + ')', 'rgba(34,54,86,' + (0.95 * a) + ')',
           'rgba(52,82,128,' + (0.95 * a) + ')', 'rgba(48,76,120,' + (0.95 * a) + ')',
           'rgba(84,128,190,' + (0.95 * a) + ')', 'rgba(28,44,70,' + (0.95 * a) + ')'], null);
      }
      /* the earth conductor, and the surge going down it */
      g.line([ox, y0 + 140, 20], [ox, y0, 20], 'rgba(200,146,90,' + (0.95 * a) + ')', 6);
      if (surge > 0.01) {
        for (k = 0; k < 4; k++) {
          ph = ((t * 2.2 + k * 0.25) % 1);
          g.dot([ox, lerp(y0 + 140, y0 - 150, ph), 20], 5,
            rgba(A, 0.95 * surge * (1 - ph * 0.6)), rgba(A, 0.4 * surge));
        }
      }
      return;
    }

    if (idx === 2) {
      /* the distribution panel */
      g.line([ox - 70, y0, 30], [ox - 70, y0 + 120, 30], wire, 3.4);
      g.line([ox + 70, y0, 30], [ox + 70, y0 + 120, 30], wire, 3.4);
      g.box(ox, y0 + 250, 0, 230, 280, 80, boxf, rgba(A, 0.45 * a));
      g.quad([[ox - 92, y0 + 366, -42], [ox + 92, y0 + 366, -42],
              [ox + 92, y0 + 138, -42], [ox - 92, y0 + 138, -42]],
        'rgba(28,32,26,' + (0.95 * a) + ')', rgba(A, 0.3 * a), 1.2);
      breakers(g, ox, y0 + 320, -56, 8, a, A, 0.9, 1);
      breakers(g, ox, y0 + 246, -56, 8, a * 0.8, A, 0.9, 1);
      breakers(g, ox - 20, y0 + 172, -56, 5, a * 0.6, A, 0.9, 1);
      return;
    }

    if (idx === 3) {
      /* the controller: the thing all of it exists to keep alive */
      g.line([ox, y0, 0], [ox, y0 + 150, 0], wire, 4);
      g.box(ox, y0 + 250, 0, 130, 170, 50, boxf, rgba(A, 0.55 * a));
      g.quad([[ox - 46, y0 + 306, -28], [ox + 46, y0 + 306, -28],
              [ox + 46, y0 + 226, -28], [ox - 46, y0 + 226, -28]],
        'rgba(16,20,18,' + (0.95 * a) + ')', rgba(A, 0.6 * a), 1.4);
      for (k = 0; k < 3; k++) {
        g.line([ox - 34, y0 + 292 - k * 20, -30], [ox - 34 + (k === 1 ? 58 : 40), y0 + 292 - k * 20, -30],
          rgba(A, 0.85 * a), 3);
      }
      g.quad([[ox - 62, y0 + 356, -20], [ox + 62, y0 + 356, -20],
              [ox + 62, y0 + 338, 40], [ox - 62, y0 + 338, 40]],
        C.panelA, rgba(A, 0.45 * a), 1.4);
      for (k = 0; k < 3; k++) {
        ph = ((t * 1.3 + k * 0.33) % 1);
        g.dot([ox, y0 + 380 + ph * 90, 0], 3.4,
          rgba(A, 0.8 * a * (1 - ph)), rgba(A, 0.25 * a * (1 - ph)));
      }
      return;
    }

    /* the field devices, out on their own cables across open ground */
    var DEV = [[-150, -220], [40, -300], [200, -140], [-60, 60], [180, 120], [-190, 190]];
    for (k = 0; k < DEV.length; k++) {
      var dx = ox + DEV[k][0], dz = DEV[k][1];
      g.line([dx, y0, dz], [dx, y0 + (k % 2 ? 190 : 120), dz],
        'rgba(170,176,158,' + (0.7 * a) + ')', 2.6);
      g.box(dx, y0 + (k % 2 ? 208 : 138), dz, 40, 36, 30, boxf, rgba(A, 0.4 * a));
      g.dot([dx, y0 + (k % 2 ? 232 : 162), dz], 5, rgba(A, 0.7 * a), rgba(A, 0.25 * a));
      g.line([ox - 300, y0 + 6, 0], [dx, y0 + 6, dz], rgba(A, 0.22 * a), 1.6, [6, 8]);
      ph = ((t * 1.4 + k * 0.17) % 1);
      g.dot([lerp(dx, ox - 300, ph), y0 + 6, lerp(dz, 0, ph)], 3,
        rgba(A, 0.7 * a), rgba(A, 0.22 * a));
    }
    /* the weather station, taller than the rest so the group has a subject */
    g.line([ox + 60, y0, -40], [ox + 60, y0 + 250, -40], 'rgba(180,186,166,' + (0.8 * a) + ')', 3.4);
    g.box(ox + 60, y0 + 282, -40, 44, 40, 44, boxf, rgba(A, 0.5 * a));
    for (k = 0; k < 3; k++) {
      var an = k / 3 * TAU + t * 2;
      g.line([ox + 60, y0 + 320, -40],
             [ox + 60 + Math.cos(an) * 34, y0 + 324, -40 + Math.sin(an) * 34],
        rgba(A, 0.7 * a), 2);
    }
  }

  SCENES.route = function (g, t, o) {
    var A = o.accent, x = g.x;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(21,25,19,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = 5, head = t * (N - 1), SPAN = 620;
    var i0 = clamp(Math.floor(head), 0, N - 1), f = ease(clamp(head - i0, 0, 1));
    var away = 0.5 - 0.5 * Math.cos(head * TAU);

    g.cam.fov = 640;
    g.cam.x = lerp(-SPAN * 2, SPAN * 2, t);
    g.cam.z = 0;
    g.cam.y = lerp(120, 150, t) + away * 40;
    g.cam.yaw = Math.sin(head * Math.PI) * 0.08;
    g.cam.dist = 820 + away * 180;
    g.cam.pitch = 0.10;

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 3400, 170);

    /* the earthing conductor under the whole run, with its electrodes: the
       one thing every station on this page has in common */
    g.line([-SPAN * 2 - 300, -186, 120], [SPAN * 2 + 300, -186, 120],
      'rgba(196,142,86,.55)', 3);
    for (var r = -5; r <= 5; r++) electrode(g, r * 320, 120, 150, A, 0.55);

    /* the surge: it comes down the line from the pole and stops at the SPD */
    var strike = 0.5 + 0.5 * Math.sin(t * TAU * 1.5);
    for (var i = 0; i < N; i++) {
      if (Math.abs(head - i) > 1.5) continue;
      STATION(g, i, (i - 2) * SPAN, A, clamp(1 - Math.abs(head - i) * 0.55, 0.18, 1), t,
        i === 1 ? strike : 0);
    }
    /* the run of cable between the stations */
    for (i = 0; i < N - 1; i++) {
      var ax = (i - 2) * SPAN, bx = (i - 1) * SPAN;
      g.line([ax, -30, 0], [bx, -30, 0], rgba(A, 0.26), 2, [7, 9]);
      for (var m = 0; m < 2; m++) {
        var ph = ((t * 1.3 + i * 0.3 + m * 0.5) % 1);
        g.dot([lerp(ax, bx, ph), -30, 0], 3.4, rgba(A, 0.8), rgba(A, 0.28));
      }
    }
    o.step = clamp(Math.round(head), 0, N - 1);
    o.label = ROUTE[o.step];
  };

  /* --------------------------------------------------------------- the ELCB
     One device, six beats: running, the surge, the trip, ten seconds, the
     re-close, running again.

     It was built out of booleans to begin with — tripped or not, flowing or
     not — so the toggle jumped, the light switched, and the whole thing read
     as six stills rather than one event. Everything here is a continuous
     function of the scroll instead, so the toggle travels, the current fades
     and the pump slows down and picks up again. The countdown is its own dial
     beside the device rather than a ring drawn through it, because a circle
     crossing the object it is timing is just a circle. */
  SCENES.elcb = function (g, t, o) {
    var A = o.accent, x = g.x, k, ph, prev;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(20,24,18,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = 6, head = t * (N - 1);
    /* the four things that actually move, all of them continuous */
    var surge = clamp(1 - Math.abs(head - 1.35) * 1.5, 0, 1);   /* the bolt, around beat 2 */
    var open = seg(head, 1.75, 2.15) - seg(head, 3.95, 4.35);   /* how far the toggle is down */
    open = clamp(open, 0, 1);
    var live = 1 - open;
    var count = clamp((head - 2.35) / 1.75, 0, 1);              /* the ten seconds filling */
    if (head > 4.35) count = 0;

    /* a warm flash while the surge is on the line, and nothing warm otherwise */
    if (surge > 0.01) {
      var fx = g.W * 0.16, fy = g.H * 0.24;
      var fl = x.createRadialGradient(fx, fy, 0, fx, fy, 460);
      fl.addColorStop(0, 'rgba(236,214,150,' + (0.22 * surge) + ')');
      fl.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = fl; x.fillRect(0, 0, g.W, g.H);
    }

    g.cam.fov = 640;
    g.cam.dist = lerp(540, 610, ease(t));
    g.cam.x = lerp(-60, 70, ease(t));
    g.cam.y = lerp(20, 40, ease(t));
    g.cam.z = -120;
    g.cam.yaw = lerp(0.17, -0.10, ease(t));
    g.cam.pitch = 0.07;

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1700, 140);

    var flow = function (v) { return rgba(A, v * live + 0.06); };
    var dead = 'rgba(122,126,114,.26)';

    /* ---- the device -------------------------------------------------- */
    var DX = -150, DY = 40, DZ = 0, W = 150, H = 230, D = 96;
    var FZ = DZ - D / 2;                    /* the face, toward the camera */

    /* the rail it clips on to, behind it */
    g.line([DX - 300, DY - H / 2 + 16, DZ + 30], [DX + 300, DY - H / 2 + 16, DZ + 30],
      'rgba(146,150,138,.85)', 5);

    g.box(DX, DY, DZ, W, H, D,
      ['rgba(234,232,224,.98)', 'rgba(146,144,136,.98)', 'rgba(196,194,186,.98)',
       'rgba(184,182,174,.98)', 'rgba(214,212,204,.98)', 'rgba(116,114,108,.98)'],
      rgba(A, 0.22 + 0.34 * live));

    /* the terminals: line in at the top, load out at the bottom */
    for (k = 0; k < 2; k++) {
      var ty2 = DY + (k ? -1 : 1) * (H / 2 - 26);
      g.quad([[DX - 56, ty2 + 18, FZ - 2], [DX + 56, ty2 + 18, FZ - 2],
              [DX + 56, ty2 - 18, FZ - 2], [DX - 56, ty2 - 18, FZ - 2]],
        'rgba(52,54,48,.96)', 'rgba(96,98,90,.8)', 1);
      for (var m = -1; m <= 1; m++) {
        g.dot([DX + m * 34, ty2, FZ - 4], 5, 'rgba(178,176,168,.95)', null);
      }
    }

    /* the slot the toggle travels in, and the toggle itself */
    g.quad([[DX - 26, DY + 52, FZ - 2], [DX + 26, DY + 52, FZ - 2],
            [DX + 26, DY - 52, FZ - 2], [DX - 26, DY - 52, FZ - 2]],
      'rgba(38,40,35,.97)', 'rgba(92,94,86,.7)', 1);
    var TY = DY + lerp(34, -34, open);
    g.box(DX, TY, FZ - 14, 42, 44, 26,
      [open > 0.5 ? 'rgba(182,76,58,.99)' : rgba(A, 0.55 + 0.4 * live),
       'rgba(62,60,56,.96)', 'rgba(118,116,110,.96)',
       'rgba(118,116,110,.96)', 'rgba(158,156,148,.96)', 'rgba(74,72,68,.96)'],
      'rgba(46,46,42,.9)');
    /* the two marks either end of the slot, which is how the state is read */
    g.line([DX - 16, DY + 62, FZ - 3], [DX + 16, DY + 62, FZ - 3],
      rgba(A, 0.25 + 0.6 * live), 3);
    g.line([DX - 16, DY - 62, FZ - 3], [DX + 16, DY - 62, FZ - 3],
      'rgba(182,76,58,' + (0.25 + 0.6 * open) + ')', 3);

    /* the test button and the label window, so it reads as a real device */
    g.dot([DX + 46, DY + 34, FZ - 4], 7, 'rgba(190,188,180,.92)', null);
    g.quad([[DX + 18, DY - 6, FZ - 3], [DX + 62, DY - 6, FZ - 3],
            [DX + 62, DY - 44, FZ - 3], [DX + 18, DY - 44, FZ - 3]],
      'rgba(206,204,196,.95)', 'rgba(140,138,130,.8)', 1);
    for (k = 0; k < 2; k++) {
      g.line([DX + 24, DY - 16 - k * 12, FZ - 5], [DX + 56, DY - 16 - k * 12, FZ - 5],
        'rgba(120,118,112,.8)', 1.6);
    }

    /* the state, well clear of the device rather than sitting on it */
    g.tag([DX, DY + H / 2 + 56, FZ], open > 0.5 ? 'TRIPPED' : 'CLOSED',
      open > 0.5 ? 'rgba(214,120,100,1)' : rgba(A, 1), 14, 'center');

    /* ---- the supply, through the device, to the load ------------------- */
    var TOPY = DY + H / 2 - 26, BOTY = DY - H / 2 + 26;
    g.line([DX - 620, TOPY + 150, DZ], [DX - 130, TOPY + 150, DZ], flow(0.44), 3);
    g.line([DX - 130, TOPY + 150, DZ], [DX - 40, TOPY, DZ], flow(0.44), 3);
    g.line([DX + 40, BOTY, DZ], [DX + 150, BOTY, DZ], flow(0.44), 3);
    g.line([DX + 150, BOTY, DZ], [DX + 620, BOTY, DZ], flow(0.44), 3);
    if (live > 0.02) {
      for (k = 0; k < 7; k++) {
        ph = ((t * 1.7 + k * (1 / 7)) % 1);
        /* one path, in four straight runs, so a dot never cuts the corner */
        var px, py;
        if (ph < 0.42) { px = lerp(DX - 620, DX - 130, ph / 0.42); py = TOPY + 150; }
        else if (ph < 0.5) { var u = (ph - 0.42) / 0.08; px = lerp(DX - 130, DX - 40, u); py = lerp(TOPY + 150, TOPY, u); }
        else if (ph < 0.58) { px = DX; py = lerp(TOPY, BOTY, (ph - 0.5) / 0.08); }
        else { px = lerp(DX + 40, DX + 620, (ph - 0.58) / 0.42); py = BOTY; }
        g.dot([px, py, DZ], 4.4, rgba(A, 0.9 * live), rgba(A, 0.3 * live));
      }
    }

    /* ---- the surge coming down the line ------------------------------- */
    if (surge > 0.01) {
      var zz = [[DX - 700, TOPY + 470], [DX - 630, TOPY + 370], [DX - 674, TOPY + 300],
                [DX - 600, TOPY + 226], [DX - 620, TOPY + 150]];
      for (k = 0; k < zz.length - 1; k++) {
        g.line([zz[k][0], zz[k][1], DZ], [zz[k + 1][0], zz[k + 1][1], DZ],
          'rgba(240,226,180,' + (0.92 * surge) + ')', 5);
      }
      g.dot([DX - 620, TOPY + 150, DZ], 12,
        'rgba(244,232,196,' + surge + ')', 'rgba(238,212,140,.5)');
      for (k = 0; k < 4; k++) {
        ph = ((t * 3 + k * 0.25) % 1);
        g.dot([lerp(DX - 620, DX - 40, ph), lerp(TOPY + 150, TOPY, ph), DZ], 5,
          'rgba(240,226,180,' + (0.9 * surge * (1 - ph)) + ')', 'rgba(236,212,150,.3)');
      }
    }

    /* ---- the countdown, as its own dial beside the device -------------- */
    if (count > 0.001) {
      var CX = 300, CY = DY + 40, CZ2 = -40, R = 118;
      var fade = clamp(count * 6, 0, 1) * clamp((1 - count) * 6 + 0.3, 0, 1);
      prev = null;
      for (k = 0; k <= 60; k++) {
        var a0 = -Math.PI / 2 + (k / 60) * TAU;
        var p0 = [CX + Math.cos(a0) * R, CY + Math.sin(a0) * R, CZ2];
        if (prev) g.line(prev, p0, rgba(A, 0.14 * fade), 2);
        prev = p0;
      }
      prev = null;
      var closed = Math.max(1, Math.round(60 * count));
      for (k = 0; k <= closed; k++) {
        var a1 = -Math.PI / 2 + (k / 60) * TAU;
        var p1 = [CX + Math.cos(a1) * R, CY + Math.sin(a1) * R, CZ2];
        if (prev) g.line(prev, p1, rgba(A, 0.9 * fade), 5);
        prev = p1;
      }
      g.tag([CX, CY + 22, CZ2 - 2], String(Math.max(0, Math.ceil(10 - count * 10))),
        rgba(A, fade), 46, 'center');
      g.tag([CX, CY - 40, CZ2 - 2], 'SECONDS',
        'rgba(242,236,225,' + (0.55 * fade) + ')', 11, 'center');
    }

    /* ---- what is on the other side of it ------------------------------ */
    var PX = 700, PZ = 150;
    g.line([DX + 620, BOTY, DZ], [PX, BOTY, DZ], flow(0.4), 3);
    g.line([PX, BOTY, DZ], [PX, -60, PZ], flow(0.4), 2.6);
    g.box(PX, -104, PZ, 150, 96, 116,
      ['rgba(52,58,48,.96)', 'rgba(30,34,28,.96)', 'rgba(40,45,37,.96)',
       'rgba(40,45,37,.96)', 'rgba(66,72,58,.96)', 'rgba(24,28,22,.96)'],
      live > 0.5 ? rgba(A, 0.2 + 0.35 * live) : dead);
    /* the impeller: it keeps its angle when the power goes, and picks the
       same angle back up, which is what makes the stop read as a stop */
    var spin = t * 6 * live;
    for (k = 0; k < 3; k++) {
      var an2 = k / 3 * TAU + spin;
      g.line([PX, -104, PZ - 60], [PX + Math.cos(an2) * 36, -104 + Math.sin(an2) * 36, PZ - 60],
        live > 0.4 ? rgba(A, 0.35 + 0.45 * live) : dead, 3.4);
    }
    for (k = 0; k < 2; k++) {
      var sx = 980 + k * 150, sz = -40 + k * 130;
      g.line([sx, -150, sz], [sx, -30, sz], 'rgba(150,156,138,.55)', 2.6);
      g.box(sx, -6, sz, 42, 38, 30,
        ['rgba(216,214,206,.95)', 'rgba(128,126,120,.95)', 'rgba(178,176,168,.95)',
         'rgba(168,166,158,.95)', 'rgba(200,198,190,.95)', 'rgba(104,102,96,.95)'],
        live > 0.5 ? rgba(A, 0.42 * live) : dead);
      g.dot([sx, 20, sz], 6,
        live > 0.4 ? rgba(A, 0.35 + 0.5 * live) : 'rgba(152,84,72,.55)',
        live > 0.4 ? rgba(A, 0.28 * live) : null);
      g.line([PX, -144, PZ], [sx, -144, sz], flow(0.2), 1.8, [6, 8]);
    }

    o.step = clamp(Math.round(head), 0, N - 1);
  };

  /* -------------------------------------------------------------- the damage
     What one strike does, drawn as one strike doing it. A small site stands
     complete, the bolt lands, and each beat takes something else off it: the
     controller, then the links, then the record, then the pump, then the crop,
     and finally the thing at the end of the list that is not about money. */
  SCENES.damage = function (g, t, o) {
    var A = o.accent, x = g.x, k, i, ph;
    var N = 7, head = t * (N - 1);
    /* every consequence is a value that rises once and stays, so the site is
       progressively wrecked rather than switched between seven states */
    function since(i2, w) { return ease(clamp((head - i2 + 0.55) / (w || 0.7), 0, 1)); }
    var hit = since(0, 0.5);
    var dead = since(1), links = since(2), gap = since(3);
    var parts = since(4), stopped = since(5), fire = since(6);
    var alive = 1 - dead;

    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(24,22,18,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);
    /* the flash, which is the only warm light in the whole page */
    var fx = g.W * 0.22, fy = g.H * 0.2;
    var fl = x.createRadialGradient(fx, fy, 0, fx, fy, 520);
    fl.addColorStop(0, 'rgba(236,214,150,' + (0.24 * hit * (1 - dead * 0.6)) + ')');
    fl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = fl; x.fillRect(0, 0, g.W, g.H);
    if (fire > 0.01) {
      var rx = g.W * 0.5, ry = g.H * 0.62;
      var rg = x.createRadialGradient(rx, ry, 0, rx, ry, 420);
      rg.addColorStop(0, 'rgba(214,104,52,' + (0.26 * fire) + ')');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = rg; x.fillRect(0, 0, g.W, g.H);
    }

    g.cam.fov = 640;
    g.cam.dist = lerp(620, 780, ease(t));
    g.cam.x = lerp(-70, 40, ease(t));
    g.cam.y = lerp(20, 70, ease(t));
    g.cam.z = -40;
    g.cam.yaw = lerp(0.20, -0.14, ease(t));
    g.cam.pitch = 0.11;

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1900, 150);

    var ok = function (v) { return rgba(A, v); };
    var bad = function (v) { return 'rgba(186,86,64,' + v + ')'; };
    var mix = function (v) { return dead > 0.5 ? bad(v) : ok(v); };

    /* the pole and the line the surge comes down */
    g.line([-520, -150, 60], [-520, 300, 60], 'rgba(140,146,128,.8)', 5);
    g.line([-600, 262, 60], [-440, 262, 60], 'rgba(140,146,128,.8)', 3.4);
    g.line([-520, 254, 60], [-140, 150, 20], 'rgba(150,156,138,.7)', 2.4);
    if (hit > 0.01) {
      var zz = [[-620, 470], [-556, 380], [-590, 316], [-520, 262]];
      for (k = 0; k < zz.length - 1; k++) {
        g.line([zz[k][0], zz[k][1], 60], [zz[k + 1][0], zz[k + 1][1], 60],
          'rgba(240,226,180,' + (0.9 * hit) + ')', 5);
      }
      g.dot([-520, 258, 60], 12, 'rgba(244,232,196,' + hit + ')', 'rgba(238,212,140,.55)');
      /* and the surge running down the service line into everything */
      for (k = 0; k < 5; k++) {
        ph = ((t * 2.4 + k * 0.2) % 1);
        g.dot([lerp(-520, -140, ph), lerp(254, 150, ph), lerp(60, 20, ph)], 4.4,
          'rgba(240,226,180,' + (0.9 * hit * (1 - ph * 0.4)) + ')', 'rgba(236,212,150,.3)');
      }
    }

    /* the controller, which is the first thing to go */
    g.line([-140, -150, 20], [-140, 30, 20], 'rgba(150,156,138,.7)', 3.4);
    g.box(-140, 110, 20, 130, 170, 50,
      ['rgba(224,222,214,.96)', 'rgba(132,130,122,.96)', 'rgba(182,180,172,.96)',
       'rgba(170,168,160,.96)', 'rgba(206,204,196,.96)', 'rgba(106,104,98,.96)'],
      mix(0.3 + 0.45 * Math.max(alive, dead)));
    g.quad([[-186, 166, -8], [-94, 166, -8], [-94, 86, -8], [-186, 86, -8]],
      'rgba(16,20,18,.96)', mix(0.5), 1.4);
    for (k = 0; k < 3; k++) {
      g.line([-174, 152 - k * 20, -10], [-174 + (k === 1 ? 58 : 40), 152 - k * 20, -10],
        alive > 0.5 ? ok(0.85 * alive) : bad(0.5 + 0.4 * dead), 3);
    }
    if (dead > 0.02) {
      /* a crack across the face, which is all a dead board ever looks like */
      g.line([-182, 160, -12], [-120, 116, -12], bad(0.85 * dead), 2.6);
      g.line([-120, 116, -12], [-150, 96, -12], bad(0.85 * dead), 2.6);
    }

    /* what it is connected to, and the links going out one by one */
    var DEV = [[120, -180], [260, 40], [80, 190], [330, -160]];
    for (i = 0; i < DEV.length; i++) {
      var dx = DEV[i][0], dz = DEV[i][1];
      var gone = clamp(links * 1.4 - i * 0.18, 0, 1);
      g.line([dx, -150, dz], [dx, -34, dz], 'rgba(150,156,138,' + (0.6 - 0.3 * gone) + ')', 2.6);
      g.box(dx, -10, dz, 42, 38, 32,
        ['rgba(214,212,204,.95)', 'rgba(128,126,120,.95)', 'rgba(176,174,166,.95)',
         'rgba(166,164,156,.95)', 'rgba(198,196,188,.95)', 'rgba(102,100,94,.95)'],
        gone > 0.5 ? bad(0.3 + 0.4 * gone) : ok(0.4));
      g.dot([dx, 16, dz], 5.5, gone > 0.5 ? bad(0.4 + 0.5 * gone) : ok(0.85), gone > 0.5 ? null : ok(0.3));
      g.line([-140, -144, 20], [dx, -144, dz],
        gone > 0.5 ? 'rgba(120,124,112,.16)' : ok(0.26), 1.8, [6, 8]);
      if (gone < 0.5) {
        ph = ((t * 1.5 + i * 0.2) % 1);
        g.dot([lerp(dx, -140, ph), -144, lerp(dz, 20, ph)], 3, ok(0.7), ok(0.22));
      }
    }

    /* the record, and the hole that appears in it */
    var px = 420, py = 130, pz = 120;
    g.line([px, -150, pz], [px, py - 90, pz], 'rgba(150,156,138,.6)', 3);
    g.quad([[px - 130, py + 80, pz - 8], [px + 130, py + 80, pz - 8],
            [px + 130, py - 80, pz - 8], [px - 130, py - 80, pz - 8]],
      'rgba(18,22,20,.96)', mix(0.35), 1.4);
    var prev = null;
    for (k = 0; k <= 16; k++) {
      var qx = px - 112 + k * 14;
      var qy = py - 40 + Math.sin(k * 0.7) * 26 + k * 2.2;
      var hole = gap > 0.02 && k > 9 && k < 14;
      if (prev && !hole) g.line(prev, [qx, qy, pz - 10], mix(0.8), 2.4);
      prev = hole ? null : [qx, qy, pz - 10];
    }
    if (gap > 0.02) {
      g.quad([[px - 12, py + 60, pz - 11], [px + 62, py + 60, pz - 11],
              [px + 62, py - 62, pz - 11], [px - 12, py - 62, pz - 11]],
        'rgba(186,86,64,' + (0.12 * gap) + ')', bad(0.5 * gap), 1.4, [5, 6]);
    }

    /* the parts that have to be bought, stacked where somebody left them */
    if (parts > 0.02) {
      for (k = 0; k < 3; k++) {
        g.box(-360 + k * 16, -124 + k * 44, -230, 110 - k * 10, 44, 90,
          ['rgba(120,104,78,' + (0.9 * parts) + ')', 'rgba(72,62,46,' + (0.9 * parts) + ')',
           'rgba(96,84,62,' + (0.9 * parts) + ')', 'rgba(96,84,62,' + (0.9 * parts) + ')',
           'rgba(140,122,92,' + (0.9 * parts) + ')', 'rgba(60,52,38,' + (0.9 * parts) + ')'],
          'rgba(170,148,112,' + (0.4 * parts) + ')');
      }
    }

    /* the pump, and the crop that notices it has stopped */
    var mx = 150, mz = 330;
    g.box(mx, -108, mz, 130, 84, 96,
      ['rgba(48,54,44,.95)', 'rgba(28,32,26,.95)', 'rgba(38,43,35,.95)',
       'rgba(38,43,35,.95)', 'rgba(60,66,52,.95)', 'rgba(22,26,20,.95)'],
      stopped > 0.5 ? bad(0.4) : ok(0.4));
    for (k = 0; k < 3; k++) {
      var an = k / 3 * TAU + (1 - stopped) * t * 6;
      g.line([mx, -108, mz - 50], [mx + Math.cos(an) * 30, -108 + Math.sin(an) * 30, mz - 50],
        stopped > 0.5 ? 'rgba(150,90,74,.55)' : ok(0.7), 3);
    }
    for (k = 0; k < 12; k++) {
      var cx = -260 + k * 62, cz = 420;
      var droop = stopped;
      var hgt = 70 - droop * 34;
      var col = droop > 0.3 ? 'rgba(172,146,74,' + (0.5 + 0.3 * droop) + ')' : 'rgba(126,158,84,.75)';
      g.line([cx, -150, cz], [cx + droop * 16, -150 + hgt, cz], col, 2.6);
      g.dot([cx + droop * 24, -150 + hgt * 0.8, cz + (k % 2 ? 10 : -10)], 6, col, null);
    }

    /* and the last item on the list */
    if (fire > 0.02) {
      for (k = 0; k < 7; k++) {
        var fph = ((t * 2.6 + k * 0.14) % 1);
        var fw = (1 - fph) * fire;
        g.dot([-140 + Math.sin(k * 2.2 + t * 5) * 26, 190 + fph * 190, 20], 7 * fw,
          'rgba(236,150,70,' + (0.85 * fw) + ')', 'rgba(224,110,50,' + (0.35 * fw) + ')');
      }
    }

    o.step = clamp(Math.round(head), 0, N - 1);
  };

  /* --------------------------------------------------------------- the bench
     What gets built when the answer is not in a catalogue. One bench, six
     things arriving on it, and a camera that walks the length of it. Nothing
     here is a claim about a past job: each object is the shape of a request. */
  var BENCH = ['SOMETHING TO MEASURE', 'NO NETWORK', 'TWO SYSTEMS', 'CONTROL',
               'AN ALARM', 'A RECORD'];

  function BUILT(g, idx, ox, A, a, t) {
    var y = 40, k, ph, prev;
    var wire = 'rgba(150,156,138,' + (0.6 * a) + ')';
    var boxf = ['rgba(224,222,214,' + (0.95 * a) + ')', 'rgba(132,130,122,' + (0.95 * a) + ')',
                'rgba(182,180,172,' + (0.95 * a) + ')', 'rgba(170,168,160,' + (0.95 * a) + ')',
                'rgba(206,204,196,' + (0.95 * a) + ')', 'rgba(106,104,98,' + (0.95 * a) + ')'];

    if (idx === 0) {
      /* a probe in a clamp, with a reading coming off it */
      g.line([ox, y, 0], [ox, y + 150, 0], 'rgba(196,200,188,' + (0.85 * a) + ')', 6);
      g.line([ox - 22, y + 96, 0], [ox + 22, y + 96, 0], 'rgba(214,212,204,' + (0.9 * a) + ')', 5);
      g.box(ox + 74, y + 60, 0, 66, 54, 30, boxf, rgba(A, 0.5 * a));
      for (k = 0; k < 2; k++) {
        g.line([ox + 52, y + 72 - k * 20, -17], [ox + 52 + (k ? 26 : 40), y + 72 - k * 20, -17],
          rgba(A, 0.85 * a), 3);
      }
      g.line([ox + 6, y + 120, 0], [ox + 44, y + 86, 0], wire, 2.4);
      for (k = 0; k < 3; k++) {
        ph = ((t * 1.4 + k * 0.33) % 1);
        g.dot([ox, y + 150 + ph * 110, 0], 3.4, rgba(A, 0.8 * a * (1 - ph)), rgba(A, 0.25 * a));
      }
      return;
    }

    if (idx === 1) {
      /* a mast with a long range radio, and the range it buys */
      g.line([ox, y, 0], [ox, y + 250, 0], 'rgba(180,186,166,' + (0.8 * a) + ')', 4);
      g.box(ox, y + 200, 0, 54, 66, 26, boxf, rgba(A, 0.5 * a));
      g.line([ox, y + 236, 0], [ox, y + 300, 0], 'rgba(180,186,166,' + (0.8 * a) + ')', 2.6);
      g.dot([ox, y + 304, 0], 6, rgba(A, a), rgba(A, 0.35 * a));
      for (k = 0; k < 4; k++) {
        var R = 60 + k * 60;
        prev = null;
        for (var j = 0; j <= 20; j++) {
          var an = Math.PI * (j / 20);
          var p3 = [ox - Math.cos(an) * R, y + 300 + Math.sin(an) * R * 0.4, 0];
          if (prev) g.line(prev, p3, rgba(A, (0.34 - k * 0.07) * a), 1.8);
          prev = p3;
        }
      }
      return;
    }

    if (idx === 2) {
      /* an old box and a new one, and the thing put between them */
      g.box(ox - 110, y + 54, 0, 96, 92, 54,
        ['rgba(126,128,118,' + (0.95 * a) + ')', 'rgba(70,72,66,' + (0.95 * a) + ')',
         'rgba(100,102,94,' + (0.95 * a) + ')', 'rgba(94,96,88,' + (0.95 * a) + ')',
         'rgba(112,114,106,' + (0.95 * a) + ')', 'rgba(58,60,54,' + (0.95 * a) + ')'],
        'rgba(150,154,142,' + (0.4 * a) + ')');
      g.box(ox + 110, y + 54, 0, 96, 92, 54, boxf, rgba(A, 0.5 * a));
      g.box(ox, y + 40, -20, 70, 60, 40, boxf, rgba(A, 0.7 * a));
      for (k = 0; k < 2; k++) {
        g.line([ox - 62, y + 54, -14], [ox - 36, y + 46, -22], wire, 3);
        g.line([ox + 36, y + 46, -22], [ox + 62, y + 54, -14], wire, 3);
      }
      for (k = 0; k < 3; k++) {
        ph = ((t * 1.6 + k * 0.33) % 1);
        g.dot([lerp(ox - 62, ox + 62, ph), y + 48, -20], 3.4,
          rgba(A, 0.85 * a), rgba(A, 0.28 * a));
      }
      return;
    }

    if (idx === 3) {
      /* a pipe, and a valve that turns itself */
      g.line([ox - 190, y + 40, 0], [ox + 190, y + 40, 0],
        'rgba(170,176,158,' + (0.75 * a) + ')', 14);
      g.box(ox, y + 96, 0, 74, 78, 60, boxf, rgba(A, 0.6 * a));
      g.line([ox, y + 56, 0], [ox, y + 40, 0], 'rgba(170,176,158,' + (0.8 * a) + ')', 10);
      for (k = 0; k < 3; k++) {
        var aa = k / 3 * TAU + t * 4;
        g.line([ox, y + 140, 0], [ox + Math.cos(aa) * 30, y + 140 + Math.sin(aa) * 30, 0],
          rgba(A, 0.75 * a), 3.4);
      }
      for (k = 0; k < 4; k++) {
        ph = ((t * 1.8 + k * 0.25) % 1);
        g.dot([lerp(ox - 190, ox + 190, ph), y + 40, 0], 4, rgba(A, 0.7 * a), rgba(A, 0.24 * a));
      }
      return;
    }

    if (idx === 4) {
      /* a phone on a stand, and the message that actually reaches it */
      g.line([ox, y, 0], [ox, y + 70, 0], wire, 4);
      g.box(ox, y + 200, 0, 126, 250, 20,
        ['rgba(28,32,34,' + (0.97 * a) + ')', 'rgba(46,50,54,' + (0.97 * a) + ')',
         'rgba(36,40,44,' + (0.97 * a) + ')', 'rgba(36,40,44,' + (0.97 * a) + ')',
         'rgba(58,62,66,' + (0.97 * a) + ')', 'rgba(30,33,36,' + (0.97 * a) + ')'],
        rgba(A, 0.6 * a));
      var blip = 0.5 + 0.5 * Math.sin(t * TAU * 2);
      /* the message, bright enough to be the thing you look at */
      g.quad([[ox - 48, y + 292, -13], [ox + 48, y + 292, -13],
              [ox + 48, y + 220, -13], [ox - 48, y + 220, -13]],
        rgba(A, (0.20 + 0.24 * blip) * a), rgba(A, (0.7 + 0.3 * blip) * a), 2.4);
      for (k = 0; k < 3; k++) {
        g.line([ox - 34, y + 274 - k * 20, -15], [ox - 34 + (k === 1 ? 66 : 44), y + 274 - k * 20, -15],
          rgba(A, (0.85 - k * 0.18) * a), 3.4);
      }
      /* and the alarm going off, as rings leaving the top of it */
      for (k = 0; k < 4; k++) {
        var rr = 44 + k * 40, o2 = (0.5 - k * 0.11) * a * (0.4 + 0.6 * blip);
        prev = null;
        for (var m = 0; m <= 18; m++) {
          var a2 = -Math.PI * 0.72 + (m / 18) * Math.PI * 1.44;
          var q4 = [ox + Math.sin(a2) * rr, y + 336 + Math.cos(a2) * rr * 0.5, 0];
          if (prev) g.line(prev, q4, rgba(A, o2), 2.4);
          prev = q4;
        }
      }
      g.dot([ox, y + 336, 0], 7, rgba(A, 0.9 * a * blip), rgba(A, 0.3 * a * blip));
      return;
    }

    /* a record: sheets, and a chart that somebody else will accept */
    for (k = 0; k < 4; k++) {
      g.quad([[ox - 100 + k * 4, y + 6 + k * 5, -70 + k * 3], [ox + 60 + k * 4, y + 6 + k * 5, -70 + k * 3],
              [ox + 60 + k * 4, y + 6 + k * 5, 60 + k * 3], [ox - 100 + k * 4, y + 6 + k * 5, 60 + k * 3]],
        'rgba(216,214,204,' + (0.85 * a) + ')', 'rgba(150,154,142,' + (0.5 * a) + ')', 1);
    }
    g.quad([[ox - 84, y + 180, -20], [ox + 96, y + 180, -20],
            [ox + 96, y + 44, -20], [ox - 84, y + 44, -20]],
      'rgba(20,24,22,' + (0.95 * a) + ')', rgba(A, 0.45 * a), 1.4);
    prev = null;
    for (k = 0; k <= 12; k++) {
      var bx = ox - 70 + k * 13.6;
      var by = y + 76 + Math.sin(k * 0.8) * 18 + k * 3.4;
      if (prev) g.line(prev, [bx, by, -22], rgba(A, 0.85 * a), 2.4);
      prev = [bx, by, -22];
    }
    g.line([ox - 70, y + 62, -22], [ox + 84, y + 62, -22], 'rgba(242,236,225,' + (0.2 * a) + ')', 1.4);
    /* the stamp, which is the whole point of keeping it */
    g.quad([[ox + 30, y + 168, -24], [ox + 88, y + 168, -24],
            [ox + 88, y + 132, -24], [ox + 30, y + 132, -24]],
      rgba(A, 0.14 * a), rgba(A, 0.7 * a), 2);
  }

  SCENES.bench = function (g, t, o) {
    var A = o.accent, x = g.x, i;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(20,24,18,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = 6, head = t * (N - 1), SPAN = 560;
    var away = 0.5 - 0.5 * Math.cos(head * TAU);

    var gx = g.W * 0.5, gy = g.H * 0.34;
    var gl = x.createRadialGradient(gx, gy, 0, gx, gy, 540);
    gl.addColorStop(0, rgba(A, 0.12)); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.fillRect(0, 0, g.W, g.H);

    g.cam.fov = 640;
    g.cam.x = lerp(-SPAN * 2.5, SPAN * 2.5, t);
    g.cam.z = 0;
    /* the objects stand up off the bench, so the eye line has to be about
       halfway up them rather than level with the bench top */
    g.cam.y = 196 + away * 30;
    g.cam.yaw = Math.sin(head * Math.PI) * 0.07;
    g.cam.dist = 540 + away * 140;
    g.cam.pitch = 0.09;

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 4200, 180);

    /* one bench the whole length of the scene, which is what makes it one
       workshop rather than six unrelated objects */
    var L = SPAN * 3.4;
    g.box(0, 20, 0, L * 2, 22, 300,
      ['rgba(74,66,50,.96)', 'rgba(48,43,33,.96)', 'rgba(58,52,40,.96)',
       'rgba(58,52,40,.96)', 'rgba(96,86,66,.96)', 'rgba(38,33,26,.96)'], null);
    for (i = -5; i <= 5; i++) {
      g.line([i * 320, -150, -120], [i * 320, 8, -120], 'rgba(120,110,88,.6)', 2.6);
      g.line([i * 320, -150, 120], [i * 320, 8, 120], 'rgba(120,110,88,.45)', 2.2);
    }
    for (i = 0; i < N; i++) {
      if (Math.abs(head - i) > 1.6) continue;
      BUILT(g, i, (i - 2.5) * SPAN, A, clamp(1 - Math.abs(head - i) * 0.5, 0.2, 1), t);
    }
    o.step = clamp(Math.round(head), 0, N - 1);
    o.label = BENCH[o.step];
  };

  /* ----------------------------------------------------------------- the kit
     What we fit, fitted. One enclosure on a post, and the six protections
     arriving on it in turn: a list of parts is a poor way to describe an
     assembly, so this is the assembly. */
  var KIT = ['SURGE PROTECTION', 'AUTO ELCB', 'EARTHING', 'LIGHTNING PROTECTION',
             'PANEL AND BONDING', 'ISOLATION'];

  SCENES.kit = function (g, t, o) {
    var A = o.accent, x = g.x, k, ph;
    var sky = x.createLinearGradient(0, 0, 0, g.H);
    sky.addColorStop(0, 'rgba(13,15,11,1)');
    sky.addColorStop(1, 'rgba(21,25,19,1)');
    x.fillStyle = sky; x.fillRect(0, 0, g.W, g.H);

    var N = 6, head = t * (N - 1);
    function on(i) { return clamp(1 - Math.abs(head - i) * 0.75, 0, 1); }
    function lit(i) { return ease(clamp((head - i + 0.5) / 0.6, 0, 1)); }

    g.cam.fov = 640;
    g.cam.dist = lerp(470, 800, ease(t));
    g.cam.x = lerp(20, -110, ease(t));
    g.cam.y = lerp(30, 84, ease(t));
    g.cam.z = -60;
    g.cam.yaw = lerp(0.20, -0.14, ease(t));
    g.cam.pitch = lerp(0.05, 0.12, ease(t));

    floor(g, -150, 1, 'rgba(242,236,225,.10)', 1800, 140);

    var boxf = ['rgba(226,224,216,.97)', 'rgba(134,132,124,.97)', 'rgba(184,182,174,.97)',
                'rgba(172,170,162,.97)', 'rgba(208,206,198,.97)', 'rgba(108,106,100,.97)'];

    /* the enclosure, always there, never the subject */
    g.line([-60, -150, 0], [-60, -20, 0], 'rgba(150,156,138,.75)', 4);
    g.line([60, -150, 0], [60, -20, 0], 'rgba(150,156,138,.75)', 4);
    g.box(0, 120, 0, 280, 300, 90, boxf, rgba(A, 0.25 + 0.45 * lit(4)));
    g.quad([[-112, 250, -48], [112, 250, -48], [112, -10, -48], [-112, -10, -48]],
      'rgba(28,32,26,.96)', rgba(A, 0.3), 1.2);

    /* 01 the SPD modules, red on the power and blue on the data */
    if (lit(0) > 0.02) {
      var w0 = 0.45 + 0.55 * on(0), y0m = 200;
      g.line([-96, y0m - 24, -58], [96, y0m - 24, -58], 'rgba(146,150,138,' + (0.9 * lit(0)) + ')', 3);
      for (k = 0; k < 4; k++) {
        g.box(-66 + k * 34, y0m, -60, 28, 56, 22,
          ['rgba(176,66,54,' + (0.96 * lit(0)) + ')', 'rgba(96,36,30,.96)', 'rgba(140,52,42,.96)',
           'rgba(132,50,40,.96)', 'rgba(196,76,62,.96)', 'rgba(80,30,24,.96)'], null);
      }
      for (k = 0; k < 3; k++) {
        g.box(72 - k * 26, y0m - 4, -60, 22, 44, 20,
          ['rgba(70,110,170,' + (0.96 * lit(0)) + ')', 'rgba(34,54,86,.96)', 'rgba(52,82,128,.96)',
           'rgba(48,76,120,.96)', 'rgba(84,128,190,.96)', 'rgba(28,44,70,.96)'], null);
      }
      g.dot([0, y0m + 42, -62], 6, rgba(A, 0.5 + 0.5 * w0), rgba(A, 0.3 * w0));
    }

    /* 02 the auto ELCB, wider than the rest, with its dial */
    if (lit(1) > 0.02) {
      var w1 = 0.45 + 0.55 * on(1), y1m = 110;
      g.line([-96, y1m - 30, -58], [96, y1m - 30, -58], 'rgba(146,150,138,' + (0.9 * lit(1)) + ')', 3);
      g.box(-40, y1m, -60, 96, 62, 24,
        ['rgba(232,230,222,' + (0.97 * lit(1)) + ')', 'rgba(146,144,136,.97)', 'rgba(192,190,182,.97)',
         'rgba(182,180,172,.97)', 'rgba(212,210,202,.97)', 'rgba(116,114,108,.97)'],
        rgba(A, 0.4 * w1));
      g.quad([[-56, y1m + 22, -73], [-24, y1m + 22, -73],
              [-24, y1m + 2, -73], [-56, y1m + 2, -73]], rgba(A, 0.75 * w1), 'rgba(58,58,54,.9)', 1);
      /* the dial that makes it the automatic one */
      var prev = null;
      for (k = 0; k <= 22; k++) {
        var an = -Math.PI / 2 + (k / 22) * TAU;
        var p2 = [42 + Math.cos(an) * 26, y1m + Math.sin(an) * 26, -74];
        if (prev) g.line(prev, p2, rgba(A, 0.5 + 0.45 * w1), 2.4);
        prev = p2;
      }
      g.dot([42, y1m, -75], 4, rgba(A, 0.9 * w1), null);
    }

    /* 03 the earth: bar, conductor, electrode, and the pit it comes back to */
    if (lit(2) > 0.02) {
      var w2 = 0.45 + 0.55 * on(2);
      g.line([-90, 10, -58], [90, 10, -58], 'rgba(200,146,90,' + (0.9 * lit(2)) + ')', 5);
      for (k = 0; k < 5; k++) {
        g.line([-70 + k * 35, 10, -60], [-70 + k * 35, 34, -60],
          'rgba(200,146,90,' + (0.55 * lit(2)) + ')', 2);
      }
      g.line([0, 6, -20], [0, -150, -20], 'rgba(200,146,90,' + (0.95 * lit(2)) + ')', 5);
      electrode(g, 0, -20, 210 * lit(2), A, lit(2));
      g.box(210, -170, -160, 120, 92, 120,
        ['rgba(206,202,192,' + (0.9 * lit(2)) + ')', 'rgba(120,118,110,.9)', 'rgba(168,164,156,.9)',
         'rgba(156,152,146,.9)', 'rgba(24,26,20,.9)', 'rgba(96,94,88,.9)'], rgba(A, 0.4 * w2));
      g.line([0, -186, -20], [210, -186, -160], 'rgba(196,142,86,' + (0.8 * lit(2)) + ')', 4);
      for (k = 0; k < 3; k++) {
        ph = ((t * 1.2 + k * 0.33) % 1);
        g.dot([0, lerp(0, -330, ph), -20], 3.4,
          rgba(A, 0.8 * lit(2) * (1 - ph)), rgba(A, 0.25 * lit(2) * (1 - ph)));
      }
    }

    /* 04 the air terminal on its mast, and the conductor down the side of it */
    if (lit(3) > 0.02) {
      var w3 = 0.45 + 0.55 * on(3), mx = -330;
      g.line([mx, -150, 60], [mx, -150 + 560 * lit(3), 60],
        'rgba(180,186,166,' + (0.85 * lit(3)) + ')', 5);
      g.line([mx, -150 + 560 * lit(3), 60], [mx, -150 + 620 * lit(3), 60],
        'rgba(214,212,204,' + (0.9 * lit(3)) + ')', 3);
      g.dot([mx, -150 + 626 * lit(3), 60], 8, rgba(A, w3), rgba(A, 0.4 * w3));
      g.line([mx + 8, -150 + 540 * lit(3), 60], [mx + 8, -150, 60],
        'rgba(200,146,90,' + (0.7 * lit(3)) + ')', 3);
      electrode(g, mx + 8, 60, 150 * lit(3), A, lit(3));
      for (k = 0; k < 3; k++) {
        g.line([mx - 40, -150 + (300 + k * 90) * lit(3), 60],
               [mx + 40, -150 + (270 + k * 90) * lit(3), 60],
          'rgba(180,186,166,' + (0.3 * lit(3)) + ')', 1.6);
      }
    }

    /* 05 the door, and the bonding that makes the enclosure part of the earth */
    if (lit(4) > 0.02) {
      var w4 = 0.45 + 0.55 * on(4);
      g.quad([[-140, 262, -46], [-140, -22, -46],
              [-268, -22, -186], [-268, 262, -186]],
        'rgba(40,46,42,' + (0.55 + 0.35 * lit(4)) + ')', rgba(A, 0.3 + 0.4 * w4), 1.6);
      g.line([-140, 120, -46], [-232, 120, -146], 'rgba(200,146,90,' + (0.85 * lit(4)) + ')', 3);
      for (k = 0; k < 2; k++) {
        g.line([-104 + k * 200, 250, -50], [-104 + k * 200, 10, -50],
          rgba(A, 0.35 * w4), 1.6, [5, 7]);
      }
      g.dot([-140, 120, -48], 5, rgba(A, 0.9 * w4), rgba(A, 0.3 * w4));
    }

    /* 06 an isolator on each way out, so one can be pulled without the rest */
    if (lit(5) > 0.02) {
      var w5 = 0.45 + 0.55 * on(5);
      for (k = 0; k < 3; k++) {
        var ix = 250 + k * 120, iz = 150 + k * 90;
        g.line([0, -20, 20], [ix, -20, iz], rgba(A, 0.3 * lit(5)), 2, [6, 8]);
        g.line([ix, -150, iz], [ix, -60, iz], 'rgba(150,156,138,' + (0.6 * lit(5)) + ')', 2.6);
        g.box(ix, -22, iz, 48, 60, 34,
          ['rgba(224,222,214,' + (0.95 * lit(5)) + ')', 'rgba(132,130,122,.95)', 'rgba(182,180,172,.95)',
           'rgba(170,168,160,.95)', 'rgba(206,204,196,.95)', 'rgba(106,104,98,.95)'],
          rgba(A, 0.5 * w5));
        g.quad([[ix - 10, -8, iz - 18], [ix + 10, -8, iz - 18],
                [ix + 10, -26, iz - 18], [ix - 10, -26, iz - 18]],
          rgba(A, 0.7 * w5), 'rgba(58,58,54,.9)', 1);
      }
    }

    o.step = clamp(Math.round(head), 0, N - 1);
    o.label = KIT[o.step];
  };

  /* -------------------------------------------------------------- quiet grid
     The placeholder page. Nothing is claimed here, so nothing is shown. It is
     a drawing board with the drawing not yet on it. */
  SCENES.grid = function (g, t, o) {
    var A = o.accent, x = g.x;
    x.fillStyle = 'rgba(13,15,11,1)'; x.fillRect(0, 0, g.W, g.H);
    g.cam.dist = 800; g.cam.pitch = 0.30;
    g.cam.yaw = 0.22 + Math.sin(t * TAU) * 0.06;
    g.cam.fov = 620;
    floor(g, -200, 1, 'rgba(242,236,225,.10)', 1600, 120);
    for (var i = 0; i < 5; i++) {
      var a = i / 5 * TAU + t * 0.4;
      g.dot([Math.cos(a) * 300, -160 + (i % 3) * 40, Math.sin(a) * 300],
        2.6, rgba(A, 0.4), rgba(A, 0.12));
    }
  };

  /* ================================================================== driver */

  /* One rAF for the whole page. Scenes register here and are drawn only while
     they are on screen and the tab is in front; a page with four canvases still
     costs one loop and only ever draws what a reader can actually see. */
  var mounts = [], raf = null, calm = matchMedia('(prefers-reduced-motion: reduce)');

  function frame() {
    raf = null;
    var live = false;
    for (var i = 0; i < mounts.length; i++) {
      var m = mounts[i];
      if (!m.on || document.hidden) continue;
      live = true;
      m.g.size();
      m.p += (m.target - m.p) * 0.14;             /* the scroll, given weight */
      if (Math.abs(m.target - m.p) < 0.0004) m.p = m.target;
      m.g.open();
      m.opts.accent = m.acc;
      m.scene(m.g, m.p, m.opts);
      m.g.flush();
      if (m.onDraw) m.onDraw(m.p, m.opts);
    }
    if (live) raf = requestAnimationFrame(frame);
  }
  function wake() { if (raf === null) raf = requestAnimationFrame(frame); }

  function mount(canvas, sceneName, opts) {
    var scene = SCENES[sceneName];
    if (!canvas || !scene) return null;
    var m = {
      g: new Gfx(canvas), scene: scene, opts: opts || {},
      p: 0, target: 0, on: false, acc: accent(canvas),
      onDraw: (opts && opts.onDraw) || null
    };
    m.g.size();
    /* the scene reads its accent from the options, and a scene that cannot read it
       cannot be measured, so it is in place before the measuring pass runs */
    m.opts.accent = m.acc;
    m.g.measure(scene, m.opts);
    mounts.push(m);
    new IntersectionObserver(function (es) {
      m.on = es[0].isIntersecting;
      if (m.on) wake();
    }, { rootMargin: '140px' }).observe(canvas);
    return {
      set: function (t) { m.target = clamp(t, 0, 1); wake(); },
      jump: function (t) { m.target = m.p = clamp(t, 0, 1); wake(); },
      opts: m.opts,
      /* the page tells the camera which part of the frame is free — on a phone
         the caption owns the bottom of it — and whether to centre the subject
         there. Passing null goes back to the desktop composition. */
      frame: function (band, centre) {
        m.g.band = band || null; m.g.centre = !!centre;
        m.g.reframe(); wake();
      },
      remeasure: function () { m.g.measure(scene, m.opts); wake(); }
    };
  }

  /* Progress across a sticky stage's pinned travel.

     The pinned child's own offsetTop is useless for this: once it is stuck it
     reports where it is stuck, not where it was laid out. Everything here is
     measured off the section instead, and the stage is assumed to pin at the
     top of the viewport, which is what .svpin does. */
  function pinned(sec, pin) {
    var r = sec.getBoundingClientRect();
    var span = sec.offsetHeight - pin.offsetHeight;
    return span > 0 ? clamp(-r.top / span, 0, 1) : 0;
  }

  window.Eng3D = {
    mount: mount,
    pinned: pinned,
    seg: seg,
    lerp: lerp,
    ease: ease,
    reduced: function () { return calm.matches; }
  };

  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
})();
