/* About page behaviour.

   One scroll engine and one rAF loop, and it only works while something is on
   screen. Each scene gets --p, its own progress from 0 to 1; where a scene
   needs more than one number (the drawing, the milestones) its function writes
   those too. The stylesheet does all of the moving with transform and opacity.

   No library: everything here is reachable without GSAP's weight.

   Plain vanilla JS, no build step. Loaded after site.js. */
(function(){
var d=document, W=window;
var REDUCED=matchMedia('(prefers-reduced-motion: reduce)').matches;

function clamp(v){ return v<0?0:(v>1?1:v); }
/* an eased 0..1 window between two points of a scene's progress */
function win(a,b,v){ var t=clamp((v-a)/(b-a)); return t*t*(3-2*t); }

/* ------------------------------ the engine ------------------------------
   A pinned scene runs from its top meeting the viewport top to its bottom
   meeting the viewport bottom. An unpinned scene runs for as long as any part
   of it is on screen, which is what a plain parallax wants. */
var scenes=[], ticking=false, vh=W.innerHeight;
function addScene(el, fn, pinned, pre){
  scenes.push({el:el, fn:fn, pin:pinned!==false, pre:pre, p:-1, start:0, len:1});
}
function measure(){
  vh=W.innerHeight;
  var i, y=W.scrollY||W.pageYOffset;
  for(i=0;i<scenes.length;i++) if(scenes[i].pre) scenes[i].pre();   /* heights first, then positions */
  for(i=0;i<scenes.length;i++){
    var s=scenes[i], r=s.el.getBoundingClientRect(), h=s.el.offsetHeight, top=r.top+y;
    s.start = s.pin ? top : top-vh;
    s.len   = s.pin ? Math.max(1,h-vh) : Math.max(1,h+vh);
    s.p=-1;
  }
}
function frame(){
  ticking=false;
  var y=W.scrollY||W.pageYOffset;
  for(var i=0;i<scenes.length;i++){
    var s=scenes[i];
    if(y + vh*1.5 < s.start || y - vh*.5 > s.start + s.len + vh) continue;
    var p=clamp((y - s.start)/s.len);
    if(p!==s.p){ s.p=p; s.el.style.setProperty('--p', p.toFixed(4)); if(s.fn) s.fn(p, s.el); }
  }
}
function onScroll(){ if(!ticking){ ticking=true; requestAnimationFrame(frame); } }

/* ------------------------------ the bar ------------------------------
   site.js decides the bar's state for the rest of the site; on this page the
   ground behind it is usually dark, so the bar is told when that is true. This
   listener is registered after site.js's, so it has the last word on a scroll,
   and the observer catches the times site.js changes the bar on its own. */
(function(){
  var nav=d.getElementById('nav');
  if(!nav) return;
  var darks=[].slice.call(d.querySelectorAll('.fhero,.fjour,.ahero,.anums,.ab-dark,.scn,.aclose'));
  function darkBehind(){
    var probe=Math.max(40,(nav.offsetHeight||84)*.5);
    for(var i=0;i<darks.length;i++){
      var r=darks[i].getBoundingClientRect();
      if(r.top<=probe && r.bottom>probe) return true;
    }
    return false;
  }
  /* sync() also runs from a MutationObserver on the nav's class, so it must only
     write when something differs: classList.remove() of an absent class still
     rewrites the attribute, which would re-fire the observer forever. */
  function sync(){
    var c=nav.classList;
    if(c.contains('menu-open')){ if(c.contains('ab-navdark')) c.remove('ab-navdark'); return; }
    var dk=darkBehind(), solid=dk && (W.scrollY||W.pageYOffset)>30;
    if(c.contains('over-dark')!==dk) c.toggle('over-dark', dk);
    if(c.contains('ab-navdark')!==solid) c.toggle('ab-navdark', solid);
    if(dk && c.contains('solid')) c.remove('solid');
  }
  W.addEventListener('scroll', sync, {passive:true});
  W.addEventListener('resize', sync);
  new MutationObserver(sync).observe(nav, {attributes:true, attributeFilter:['class']});
  sync();
})();

/* The two heroes lean towards the pointer: each layer reads --mx/--my (-1..1),
   eased here, and moves by its own amount in CSS. Mouse only, and never when
   the reader has asked for stillness. */
function lean(el){
  if(REDUCED || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  var tx=0,ty=0,cx=0,cy=0,raf=null,seen=false;
  function loop(){
    cx+=(tx-cx)*.06; cy+=(ty-cy)*.06;
    el.style.setProperty('--mx', cx.toFixed(4));
    el.style.setProperty('--my', cy.toFixed(4));
    raf = seen && (Math.abs(tx-cx)>.001 || Math.abs(ty-cy)>.001) ? requestAnimationFrame(loop) : null;
  }
  function kick(){ if(raf===null) raf=requestAnimationFrame(loop); }
  new IntersectionObserver(function(es){ seen=es[0].isIntersecting; if(seen) kick(); }).observe(el);
  el.addEventListener('pointermove', function(e){
    var r=el.getBoundingClientRect();
    tx=((e.clientX-r.left)/r.width-.5)*2; ty=((e.clientY-r.top)/r.height-.5)*2; kick();
  }, {passive:true});
  el.addEventListener('pointerleave', function(){ tx=0; ty=0; kick(); });
}

/* ------------------------------ 01 leadership ------------------------------
   The founder arrives with the page. After that, scroll lets the portrait sink a
   little slower than the page as it leaves, and the pointer leans it and the
   light behind it apart. */
(function(){
  var hero=d.querySelector('.fhero');
  if(!hero) return;
  var lit=false;
  function light(){ if(!lit){ lit=true; hero.classList.add('lit'); } }
  requestAnimationFrame(function(){ requestAnimationFrame(light); });
  setTimeout(light, 400);                 /* a background tab may never produce a frame */
  W.addEventListener('pageshow', light);
  lean(hero);
  if(REDUCED) return;
  addScene(hero, function(p){ hero.style.setProperty('--sp', clamp((p-.5)*2).toFixed(4)); }, false);
})();

/* ------------------------------ the journey ------------------------------
   The stage pins and scrolling runs the chapters: chapter i owns the slice from
   i/N to (i+1)/N of the scene. Each button's line fills as the reader moves
   through its chapter, and its dots light as the fill reaches them. A button,
   or "Next chapter", scrolls to that chapter's slice; while that scroll is under
   way the chapters it passes are not shown, so the jump reads as one move. The
   last "Next" continues to the section below. On a phone, or for a reader who
   asks for stillness, nothing pins and the buttons are not shown. */
(function(){
  var sec=d.querySelector('.fjour');
  if(!sec) return;
  var scn=sec.querySelector('.fj-scn'), inner=sec.querySelector('.fj-inner');
  var tabs=[].slice.call(sec.querySelectorAll('.fj-tab'));
  var chs=[].slice.call(sec.querySelectorAll('.fj-ch'));
  var next=sec.querySelector('.fj-next'), after=d.querySelector('.ahero');
  var N=tabs.length, cur=-1, hold=0;
  if(!N || !scn) return;
  var desk=matchMedia('(min-width: 861px)');
  function pinned(){ return !REDUCED && desk.matches; }
  var dots=tabs.map(function(t){
    return [].slice.call(t.querySelectorAll('.fj-line i')).map(function(i){ return {el:i, at:parseFloat(i.style.left)/100}; });
  });
  function name(){
    if(!next) return;
    var last=cur===N-1;
    next.querySelector('.k-next').hidden=last;
    next.querySelector('.k-first').hidden=!last;
    var nm=next.querySelector('.nm');
    if(last){ var k=after && after.querySelector('.kicker'); nm.textContent=k ? k.textContent : ''; }
    else { var t=tabs[cur+1]; nm.textContent=t.querySelector('.n').textContent+' \u00b7 '+t.querySelector('.t').textContent; }
  }
  function show(i){
    if(i===cur) return;
    cur=i;
    for(var k=0;k<N;k++){
      tabs[k].classList.toggle('on', k===i);
      if(k===i) tabs[k].setAttribute('aria-current','step'); else tabs[k].removeAttribute('aria-current');
      if(chs[k]) chs[k].classList.toggle('on', k===i);
    }
    name();
  }
  /* the line of chapter i fills with its own progress; the ones before it are full */
  function fill(i, local){
    for(var k=0;k<N;k++){
      var f = k<i ? 1 : (k>i ? 0 : .06 + clamp(local)*.94);
      tabs[k].style.setProperty('--fp', f.toFixed(4));
      for(var j=0;j<dots[k].length;j++) dots[k][j].el.classList.toggle('lit', dots[k][j].at <= f + .001);
    }
  }
  /* on a short screen the stage is scaled down to fit, never cropped */
  function fit(){
    if(!inner) return;
    if(!pinned()){ inner.style.removeProperty('--fit'); return; }
    var st=scn.querySelector('.stage'), cs=W.getComputedStyle(st);
    var room=st.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom), need=inner.offsetHeight;
    inner.style.setProperty('--fit', need>room && room>0 ? (room/need).toFixed(3) : '1');
  }
  addScene(scn, function(p){
    if(!pinned()) return;
    var x=p*N, i=Math.min(N-1, Math.floor(x));
    if(Date.now()<hold) return;
    show(i); fill(i, x-i);
  }, true, fit);
  function go(i){
    if(!pinned()){ if(chs[i]) chs[i].scrollIntoView({block:'start', behavior: REDUCED ? 'auto' : 'smooth'}); return; }
    var top=scn.getBoundingClientRect().top+(W.scrollY||W.pageYOffset), len=Math.max(1, scn.offsetHeight-W.innerHeight);
    show(i); fill(i, .02);
    hold=Date.now()+1100;
    W.scrollTo({top:Math.round(top+(i+.02)/N*len), behavior:'smooth'});
  }
  tabs.forEach(function(t,i){ t.addEventListener('click', function(){ go(i); }); });
  if(next) next.addEventListener('click', function(){
    if(cur<N-1) go(cur+1);
    else if(after) W.scrollTo({top:after.getBoundingClientRect().top+(W.scrollY||W.pageYOffset), behavior: REDUCED ? 'auto' : 'smooth'});
  });
  /* the chapter names come from the page, so a language switch re-reads them */
  var prevLang=W.onLangChange;
  W.onLangChange=function(l){ if(prevLang) prevLang(l); name(); fit(); };
  show(0); fill(0, 0);
})();

/* ------------------------------ 02 about ------------------------------
   The hung photographs open when the section arrives, not at page load, now
   that the founder is first on the page. */
(function(){
  var hero=d.querySelector('.ahero');
  if(!hero) return;
  if(REDUCED || !('IntersectionObserver' in W)) hero.classList.add('lit');
  else new IntersectionObserver(function(es,obs){
    if(!es[0].isIntersecting) return;
    obs.disconnect(); hero.classList.add('lit');
  },{threshold:[0,.12], rootMargin:'0px 0px -10% 0px'}).observe(hero);
  lean(hero);
})();

/* ------------------------------ the three numbers ------------------------------ */
(function(){
  var row=d.querySelector('.anums-row');
  if(!row) return;
  if(REDUCED){ row.style.setProperty('--rp','1'); return; }
  new IntersectionObserver(function(es,obs){
    if(!es[0].isIntersecting) return;
    obs.disconnect();
    var t0=performance.now();
    (function grow(now){
      var t=clamp((now-t0)/1200);
      row.style.setProperty('--rp', (t*t*(3-2*t)).toFixed(4));
      if(t<1) requestAnimationFrame(grow);
    })(t0);
  },{threshold:.25}).observe(row);
})();

/* ------------------------------ 02 idea / engineering / reality ------------------------------
   Three acts on one drawing. The frame that ENGINEERING builds is the same box
   the photograph is clipped to, so when the frame opens the drawing has become
   the edge of the real greenhouse. */
(function(){
  var scn=d.querySelector('.amorph');
  if(!scn) return;
  /* The drawing is laid out across a wide frame. Filling a phone's portrait frame
     with it (slice) shows only the middle quarter, which is where both captions and
     half the constellation live, so on a narrow screen the whole drawing is fitted
     instead and about.css scales its type and points back up to size. This runs
     with or without motion, since it is framing rather than animation. */
  (function(){
    var svg=scn.querySelector('.am-draw');
    if(!svg) return;
    var q=W.matchMedia('(max-width:860px)');
    function fitDrawing(){ svg.setAttribute('preserveAspectRatio', q.matches ? 'xMidYMid meet' : 'xMidYMid slice'); }
    if(q.addEventListener) q.addEventListener('change', fitDrawing); else if(q.addListener) q.addListener(fitDrawing);
    W.addEventListener('orientationchange', fitDrawing);
    fitDrawing();
  })();
  if(REDUCED) return;
  var words=[].slice.call(scn.querySelectorAll('.am-w'));
  var caps=[].slice.call(scn.querySelectorAll('.am-cap div'));
  var read=scn.querySelector('.am-read');
  function set(k,v){ scn.style.setProperty(k,v); }
  addScene(scn, function(p){
    var rv=win(.64,.9,p);
    set('--pt', win(0,.05,p).toFixed(3));
    set('--d1', win(.02,.22,p).toFixed(3));
    set('--m1', (win(.1,.26,p)*(1-win(.6,.72,p))).toFixed(3));
    set('--i1', clamp(1 - win(.3,.46,p)*.72 - win(.6,.7,p)*.28).toFixed(3));
    set('--d2', win(.3,.52,p).toFixed(3));
    set('--n2', win(.44,.58,p).toFixed(3));
    set('--p2', win(.4,.62,p).toFixed(3));
    set('--po', win(.5,.64,p).toFixed(3));
    set('--fo', (win(.46,.6,p)*(1-win(.84,.96,p))).toFixed(3));
    set('--rv', rv.toFixed(3));
    set('--rec', win(.62,.84,p).toFixed(3));
    set('--do', (1-win(.7,.88,p)).toFixed(3));
    var v=(30*(1-rv)).toFixed(2)+'%', h=(28*(1-rv)).toFixed(2)+'%';
    set('--ft',v); set('--fb',v); set('--fl',h); set('--fr',h);
    set('--fr2', (6*(1-rv)).toFixed(1)+'px');
    var act = p<.33 ? 0 : (p<.66 ? 1 : 2);
    for(var i=0;i<words.length;i++) words[i].classList.toggle('on', i===act);
    for(var c=0;c<caps.length;c++) caps[c].classList.toggle('on', c===act);
    if(read) read.innerHTML='X '+(42.8+p*118).toFixed(1)+'<br>Y '+(118.4-p*64).toFixed(1)+'<br>1:'+Math.round(200-p*150);
  });
})();

/* ------------------------------ 04 how we work ------------------------------
   One stage at a time. Stages 01 to 03 bring in their photographs beside the
   words; 04 and 05 fill the screen. */
(function(){
  var scn=d.querySelector('.aflow');
  if(!scn || REDUCED) return;
  var steps=[].slice.call(scn.querySelectorAll('.aflow-step'));
  var ticks=[].slice.call(scn.querySelectorAll('.aflow-tick i'));
  var shows=[].slice.call(scn.querySelectorAll('.aflow-vis,.aflow-photo'));
  var N=steps.length;
  addScene(scn, function(p){
    var i=Math.min(N-1, Math.floor(p*N));
    for(var s=0;s<N;s++) steps[s].classList.toggle('on', s===i);
    for(var t=0;t<ticks.length;t++) ticks[t].classList.toggle('on', t<=i);
    for(var q=0;q<shows.length;q++) shows[q].classList.toggle('on', +shows[q].getAttribute('data-at')===i);
  });
})();

/* ------------------------------ 05 proof at scale ------------------------------ */
(function(){
  var sec=d.querySelector('.aproof');
  if(!sec || REDUCED) return;
  addScene(sec, null, false);   /* a plain parallax; the slots move in CSS off --p */
})();

/* the archive walls (the field archive and the accomplishment archive): each
   one's pinned height is whatever its rows need to travel, so the scroll that
   moves it sideways is measured, never guessed */
(function(){
  var walls=[].slice.call(d.querySelectorAll('section.arc'));
  if(!walls.length || REDUCED) return;
  var desk=matchMedia('(min-width: 861px)');
  var SPEED=1.9;   /* sideways pixels per pixel scrolled */
  walls.forEach(function(scn){
    var track=scn.querySelector('.arc-track'), stage=scn.querySelector('.stage');
    function pre(){
      if(!desk.matches){ scn.style.height=''; scn.style.setProperty('--travel','0px'); return; }
      var travel=Math.max(0, track.scrollWidth - stage.clientWidth);
      scn.style.setProperty('--travel', travel+'px');
      scn.style.height=Math.round(travel/SPEED + W.innerHeight)+'px';
    }
    addScene(scn, null, true, pre);
  });
  desk.addEventListener('change', function(){ measure(); onScroll(); });
})();

/* ------------------------------ 06 milestones ------------------------------
   Scroll decides which one milestone is on screen: item i owns the slice from
   i/N to (i+1)/N. The stylesheet fades between them in time, the old one out
   before the new one in, so they never overlap and the stage is never empty. */
(function(){
  var scn=d.querySelector('.amiles');
  if(!scn || REDUCED) return;
  var items=[].slice.call(scn.querySelectorAll('.ms'));
  var dots=[].slice.call(scn.querySelectorAll('.ms-dots li'));
  var N=items.length, desk=matchMedia('(min-width: 861px)'), cur=-1;
  /* one dot per milestone, spaced evenly from the top of the rail to the foot */
  for(var q=0;q<dots.length;q++) dots[q].style.top=(dots.length>1 ? q/(dots.length-1)*100 : 0).toFixed(3)+'%';
  /* on a short screen the evidence is scaled down to fit, never cropped */
  function fit(){
    for(var i=0;i<N;i++){
      var m=items[i].querySelector('.ms-media');
      if(!m) continue;
      if(!desk.matches){ m.style.removeProperty('--fit'); continue; }
      var cs=W.getComputedStyle(items[i]);
      var room=items[i].clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom);
      var need=m.offsetHeight;
      m.style.setProperty('--fit', need>room && room>0 ? (room/need).toFixed(3) : '1');
    }
  }
  addScene(scn, function(p){
    if(!desk.matches) return;
    var idx=Math.min(N-1, Math.floor(p*N));
    if(idx===cur) return;
    cur=idx;
    for(var i=0;i<N;i++){
      items[i].classList.toggle('active', i===idx);
      items[i].style.zIndex = String(i===idx ? 5 : 2);
    }
    for(var k=0;k<dots.length;k++) dots[k].classList.toggle('on', k<=idx);
  }, true, fit);
})();

/* ------------------------------ 09 in the field ------------------------------ */
(function(){
  var scn=d.querySelector('.afield');
  if(!scn || REDUCED) return;
  var frames=[].slice.call(scn.querySelectorAll('.afield-frame')), N=frames.length;
  addScene(scn, function(p){
    for(var i=0;i<N;i++){
      var el=frames[i], local=clamp((p*N - i + .15)/1.3);
      var o = local<=0 || local>=1 ? 0 : Math.min(1, Math.sin(local*Math.PI)*1.3);
      el.style.setProperty('--o', o.toFixed(3));
      el.style.setProperty('--z', (-760 + o*760).toFixed(0)+'px');
      el.style.setProperty('--tx', ((local-.5)*-90).toFixed(1)+'px');
      el.style.zIndex=String(Math.round(o*10));
      el.style.pointerEvents = o>.7 ? 'auto' : 'none';
    }
  });
})();

/* ------------------------------ 12 closing deck ------------------------------ */
(function(){
  var deck=d.querySelector('.aclose-deck');
  if(!deck) return;
  if(REDUCED){ deck.style.setProperty('--sp','1'); return; }
  new IntersectionObserver(function(es){ deck.style.setProperty('--sp', es[0].isIntersecting ? '1' : '0'); },
    {threshold:.3}).observe(d.querySelector('.aclose'));
})();

/* ------------------------------ pickers ------------------------------
   The capability core, the map and the partnership network share one pattern:
   buttons, one selected, a panel that follows. Hover selects on a mouse; click
   and keyboard work everywhere. The hub diagrams hide on a phone, so their
   buttons are cloned into a plain strip that drives the same selection. */
function mirror(rootSel, btnSel, stripSel){
  var host=d.querySelector(rootSel); if(!host) return;
  var strip=host.querySelector(stripSel); if(!strip || strip.children.length) return;
  [].slice.call(host.querySelectorAll(btnSel)).forEach(function(b){
    var c=b.cloneNode(true); c.removeAttribute('style'); strip.appendChild(c);
  });
}
mirror('.acore', '.acore-hub .acore-node', '.acore-tabs');
mirror('.apart', '.apart-net .apart-node', '.apart-tabs');

function picker(rootSel, btnSel, panelSel, linkSel){
  var host=d.querySelector(rootSel);
  if(!host) return;
  var btns=[].slice.call(host.querySelectorAll(btnSel));
  var panels=[].slice.call(host.querySelectorAll(panelSel));
  var links=linkSel ? [].slice.call(host.querySelectorAll(linkSel)) : [];
  if(!btns.length) return;
  var canHover=matchMedia('(hover: hover) and (pointer: fine)').matches;
  function select(k){
    for(var i=0;i<btns.length;i++) btns[i].setAttribute('aria-pressed', btns[i].dataset.k===k ? 'true' : 'false');
    for(var j=0;j<panels.length;j++) panels[j].classList.toggle('on', panels[j].dataset.k===k);
    for(var l=0;l<links.length;l++) links[l].classList.toggle('on', links[l].getAttribute('data-k')===k);
  }
  btns.forEach(function(b){
    b.addEventListener('click', function(){ select(b.dataset.k); });
    b.addEventListener('focus', function(){ select(b.dataset.k); });
    if(canHover) b.addEventListener('mouseenter', function(){ select(b.dataset.k); });
  });
  select(btns[0].dataset.k);
}
picker('.acore', '.acore-node', '.acore-shot', '.acore-hub .spoke');
picker('.aintl', '.aintl-pt[data-k]', '.aintl-card', '.aintl-map .arc');
picker('.apart', '.apart-node', '.apart-card', '.apart-net .link');

(function(){
  var map=d.querySelector('.aintl-map');
  if(!map) return;
  [].slice.call(map.querySelectorAll('.arc')).forEach(function(a){
    try{ a.style.setProperty('--len', a.getTotalLength()); }catch(e){}
  });
  if(REDUCED){ map.classList.add('in'); return; }
  new IntersectionObserver(function(es,obs){
    if(!es[0].isIntersecting) return; obs.disconnect(); map.classList.add('in');
  },{threshold:.3}).observe(map);
})();

/* ------------------------------ the viewer ------------------------------
   Several collections share it: the field frames, each archive wall and the
   milestone evidence. Each keeps its own order for next and previous. A wall's
   full photographs are fetched only here, when someone actually opens one. */
(function(){
  var box=d.getElementById('alb');
  if(!box) return;
  /* <main> is its own stacking context (z-index 2), under the fixed bar, so the
     viewer has to live directly under <body> to cover both the page and the bar */
  if(box.parentNode!==d.body) d.body.appendChild(box);
  var img=box.querySelector('.alb-img img'), cap=box.querySelector('[data-cap]'), count=box.querySelector('[data-count]');
  var sets=[[].slice.call(d.querySelectorAll('.afield-fig button'))]
    .concat([].slice.call(d.querySelectorAll('section.arc')).map(function(w){ return [].slice.call(w.querySelectorAll('.arc-btn')); }))
    .concat([[].slice.call(d.querySelectorAll('.ms-zoom'))]);
  var list=[], at=0, opener=null, token=0;
  var nat=[0,0], UP=2;   /* a small original may be shown at up to twice its size, never more */
  function srcOf(b){
    if(b.getAttribute('data-full')) return b.getAttribute('data-full');
    var fig=b.closest('figure'), im=fig && fig.querySelector('img');
    return im ? (im.currentSrc || im.src) : '';
  }
  /* sized here rather than in CSS, so a small image can grow to fill the viewer */
  function fit(){
    if(!nat[0]){ img.style.width=''; img.style.height=''; return; }
    var r=img.parentNode.getBoundingClientRect(), k=Math.min(r.width/nat[0], r.height/nat[1], UP);
    img.style.width=Math.floor(nat[0]*k)+'px'; img.style.height=Math.floor(nat[1]*k)+'px';
  }
  function show(i){
    at=(i+list.length)%list.length;
    var b=list[at], s=srcOf(b), mine=++token;
    img.classList.remove('ready');
    var pre=new Image();
    pre.onload=pre.onerror=function(){ if(mine!==token) return; nat=[pre.naturalWidth, pre.naturalHeight]; img.src=s; fit(); img.classList.add('ready'); };
    pre.src=s;
    var label=b.getAttribute('data-cap') || b.getAttribute('aria-label') || '';
    img.alt=label; cap.textContent=b.getAttribute('data-cap') || '';
    count.textContent=(at+1)+' / '+list.length;
  }
  function open(set, i){
    list=set; opener=set[i]; show(i);
    box.classList.add('on'); box.setAttribute('aria-hidden','false');
    d.body.style.overflow='hidden';
    box.querySelector('[data-close]').focus();
  }
  function close(){
    box.classList.remove('on'); box.setAttribute('aria-hidden','true');
    d.body.style.overflow='';
    token++;
    if(opener) opener.focus();
  }
  sets.forEach(function(set){
    set.forEach(function(b,i){ b.addEventListener('click', function(){ open(set, i); }); });
  });
  box.querySelector('[data-close]').addEventListener('click', close);
  box.querySelector('[data-prev]').addEventListener('click', function(){ show(at-1); });
  box.querySelector('[data-next]').addEventListener('click', function(){ show(at+1); });
  box.addEventListener('click', function(e){ if(e.target===box || e.target.classList.contains('alb-img')) close(); });
  W.addEventListener('resize', function(){ if(box.classList.contains('on')) fit(); });
  d.addEventListener('keydown', function(e){
    if(!box.classList.contains('on')) return;
    if(e.key==='Escape') close();
    else if(e.key==='ArrowLeft') show(at-1);
    else if(e.key==='ArrowRight') show(at+1);
    else if(e.key==='Tab'){
      var f=[].slice.call(box.querySelectorAll('button')), first=f[0], last=f[f.length-1];
      if(e.shiftKey && d.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && d.activeElement===last){ e.preventDefault(); first.focus(); }
    }
  });
})();

/* ------------------------------ start ------------------------------ */
if(!REDUCED && scenes.length){
  measure(); frame();
  W.addEventListener('scroll', onScroll, {passive:true});
  W.addEventListener('resize', function(){ measure(); onScroll(); });
  W.addEventListener('load', function(){ measure(); onScroll(); });
  if('ResizeObserver' in W){
    var last=0;
    new ResizeObserver(function(){
      var h=d.body.scrollHeight;
      if(Math.abs(h-last)>2){ last=h; measure(); onScroll(); }
    }).observe(d.body);
  }
}
})();
