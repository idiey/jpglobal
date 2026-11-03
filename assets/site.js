/* Shared behaviour: navigation, mega menu, language, entrances, counters.
   Plain vanilla JS, no build step. Loaded by every page. */
(function(){
var d = document, root = d.documentElement;
root.classList.add('js');

window.clampN     = function(v,lo,hi){ return v<lo?lo:(v>hi?hi:v); };
window.smoothstep = function(p,e0,e1){ var t=clampN((p-e0)/(e1-e0),0,1); return t*t*(3-2*t); };
window.lerpN      = function(a,b,t){ return a+(b-a)*t; };

/* ------------------------------ language ------------------------------ */
window.LANG='en';
var langBtn=d.getElementById('lang'), langNow=d.getElementById('langnow'), langNext=d.getElementById('langnext');
window.applyLang=function(l){
  LANG=l;
  var nodes=d.querySelectorAll('[data-ms]');
  for(var i=0;i<nodes.length;i++){
    var el=nodes[i];
    if(el.__en===undefined) el.__en=el.innerHTML;
    el.innerHTML = (l==='ms') ? el.getAttribute('data-ms') : el.__en;
  }
  root.setAttribute('lang', l==='ms' ? 'ms' : 'en');
  if(langNow) langNow.textContent  = l==='ms' ? 'BM' : 'EN';
  if(langNext) langNext.textContent= l==='ms' ? 'EN' : 'BM';
  try{ localStorage.setItem('jpg-lang', l); }catch(e){}
  if(menuBtn) menuBtn.textContent = sheetOpen() ? (l==='ms'?'Tutup':'Close') : 'Menu';
  if(window.onLangChange) window.onLangChange(l);
};
try{ var saved=localStorage.getItem('jpg-lang'); if(saved==='ms') LANG='ms'; }catch(e){}
if(langBtn) langBtn.addEventListener('click', function(){ applyLang(LANG==='en'?'ms':'en'); });

/* ------------------------------ nav state ------------------------------
   The bar has to answer to whatever is actually behind it, not just the hero.
   A cream bar over a dark film reads as two pages stitched together, and on a
   full bleed shot the bar is simply in the way. So over a cinematic stage it
   goes dark and then tucks out of sight, and it comes straight back the moment
   the reader scrolls up or reaches ordinary page content. The first screenful
   always keeps its bar, or a visitor would land on a page with no way out. */
var nav=d.getElementById('nav');
var hero=d.getElementById('hero');
var dropSec=d.querySelector('.dropsec');
/* The pest page's films are the same kind of surface as the drop sequence: a
   dark sticky stage that the bar has to sit over rather than in front of. They
   flatten to ordinary light sections under the same motion gates, so they are
   tested the same way, by asking whether their stage still has a height. */
var pFilms=[].slice.call(d.querySelectorAll('.pfilm'));
/* The home page's own dark scenes mark themselves with data-cine. One whose top
   edge is still light says how far down the dark begins with data-cine-skip. */
var cineEls=[].slice.call(d.querySelectorAll('[data-cine]'));
var lastY=window.scrollY;

/* the section flattens to an ordinary light section under the motion gates, and
   then it is not cinematic at all. The hero is its own stage; the others hold
   one inside them. */
function stageOf(el){
  if(el===dropSec) return d.getElementById('dropstage');
  if(el && el.classList && el.classList.contains('pfilm')) return el.querySelector('.pstage');
  return el;
}
function cineBehindBar(){
  var probe=Math.max(56, nav ? nav.offsetHeight*0.7 : 56);
  var stages=[hero, dropSec].concat(pFilms, cineEls);
  for(var i=0;i<stages.length;i++){
    var el=stages[i];
    if(!el || !el.offsetHeight) continue;
    var st=stageOf(el);
    if(!st || !st.offsetHeight) continue;
    var r=el.getBoundingClientRect();
    var skip=parseFloat(el.getAttribute('data-cine-skip'))||0;
    if(r.top+skip<=probe && r.bottom>probe+30) return el;
  }
  return null;
}
/* Reading down, the bar gets out of the way and the page gets the whole screen.
   Reaching back up, it returns immediately, because that is the gesture people
   make when they want the menu. A small deadband keeps a trackpad's jitter from
   flickering it, and the top of the page always keeps its bar so nobody lands
   on a page with no way out. */
var TUCK_AFTER = 140;   /* px scrolled before the bar is allowed to leave */
var DEADBAND   = 6;     /* px of movement that count as a real direction   */

function navState(){
  if(!nav) return;
  var y=window.scrollY, cineEl=cineBehindBar(), cine=!!cineEl;
  var down = y > lastY + DEADBAND;
  var up   = y < lastY - DEADBAND;
  if(down || up) lastY=y;

  nav.classList.toggle('over-dark', cine);
  nav.classList.toggle('solid', !cine && y>30);
  /* a dark section that scrolls as ordinary page, rather than holding a stage,
     would slide its words under a clear bar, so the bar takes a dark ground */
  nav.classList.toggle('over-flat', cine && y>30 && cineEl.hasAttribute('data-cine-flat'));

  if(nav.classList.contains('menu-open') || y <= TUCK_AFTER){
    nav.classList.remove('tucked');
  } else if(up){
    nav.classList.remove('tucked');
  } else if(down){
    nav.classList.add('tucked');
  }
}
window.addEventListener('scroll', navState, {passive:true});
window.addEventListener('resize', navState);
/* a reader reaching for the bar should find it, even while it is tucked */
window.addEventListener('pointermove', function(e){
  if(e.clientY<70 && nav && nav.classList.contains('tucked')) nav.classList.remove('tucked');
}, {passive:true});

/* ------------------------------ mega menu ------------------------------ */
var megaTriggers=[].slice.call(d.querySelectorAll('[data-mega]'));
var veil=d.getElementById('megaveil');
var openKey=null, hoverTimer=null, leaveTimer=null;
function panelFor(k){ return d.getElementById('mega-'+k); }
function closeMega(){
  if(openKey===null) return;
  var p=panelFor(openKey); if(p) p.classList.remove('open');
  megaTriggers.forEach(function(t){ t.setAttribute('aria-expanded','false'); });
  if(veil) veil.classList.remove('open');
  if(nav) nav.classList.remove('menu-open');
  openKey=null; navState();
}
function openMega(k){
  if(openKey===k) return;
  if(openKey!==null){ var old=panelFor(openKey); if(old) old.classList.remove('open'); }
  var p=panelFor(k); if(!p) return;
  p.classList.add('open');
  megaTriggers.forEach(function(t){ t.setAttribute('aria-expanded', t.dataset.mega===k?'true':'false'); });
  if(veil) veil.classList.add('open');
  if(nav){ nav.classList.add('menu-open'); nav.classList.remove('over-dark'); }
  openKey=k;
}
var canHover = matchMedia('(hover: hover) and (pointer: fine)').matches;
megaTriggers.forEach(function(t){
  var k=t.dataset.mega, panel=panelFor(k);
  t.addEventListener('click', function(e){
    e.preventDefault();
    if(openKey===k) closeMega(); else openMega(k);
  });
  if(canHover){
    var enter=function(){ clearTimeout(leaveTimer); clearTimeout(hoverTimer);
      hoverTimer=setTimeout(function(){ openMega(k); }, 90); };
    var leave=function(){ clearTimeout(hoverTimer);
      leaveTimer=setTimeout(closeMega, 220); };
    t.addEventListener('mouseenter', enter);
    t.addEventListener('mouseleave', leave);
    t.addEventListener('focus', function(){ openMega(k); });
    if(panel){ panel.addEventListener('mouseenter', function(){ clearTimeout(leaveTimer); });
               panel.addEventListener('mouseleave', leave); }
  }
});
if(veil) veil.addEventListener('click', closeMega);
d.addEventListener('keydown', function(e){ if(e.key==='Escape') { closeMega(); setSheet(false); } });
d.addEventListener('focusin', function(e){
  if(openKey===null) return;
  var p=panelFor(openKey);
  if(p && !p.contains(e.target) && !e.target.closest('[data-mega]')) closeMega();
});

/* ------------------------------ mobile sheet ------------------------------ */
var menuBtn=d.getElementById('menubtn'), sheet=d.getElementById('sheet');
function sheetOpen(){ return !!(sheet && sheet.classList.contains('open')); }
function setSheet(open){
  if(!sheet || !menuBtn) return;
  sheet.classList.toggle('open',open);
  menuBtn.setAttribute('aria-expanded', open?'true':'false');
  menuBtn.textContent = open ? (LANG==='ms'?'Tutup':'Close') : 'Menu';
  d.body.style.overflow = open ? 'hidden' : '';
  if(open){ closeMega(); if(nav){ nav.classList.add('menu-open'); nav.classList.remove('over-dark'); } }
  else { if(nav) nav.classList.remove('menu-open'); navState(); }
}
if(menuBtn && sheet){
  menuBtn.addEventListener('click', function(){ setSheet(!sheetOpen()); });
  sheet.addEventListener('click', function(e){ if(e.target.closest('a')) setSheet(false); });
}

/* ------------------------------ entrances ------------------------------
   A block arrives when a seventh of it is on the screen — which is the right
   measure while a block is smaller than the screen. A tall grid on a phone held
   sideways is several screens long, so a seventh of it can never be showing at
   once, and asking for one leaves the whole block sitting at opacity 0 with the
   reader looking straight at it. Anything that big is shown once its top has
   come far enough up the screen instead. The thresholds are a ladder rather
   than a single step, because a ratio that never reaches the step would
   otherwise never be reported again after the first crossing. */
var eio=new IntersectionObserver(function(es){
  es.forEach(function(e){
    if(!e.isIntersecting) return;
    var el=e.target;
    if(e.intersectionRatio<0.14 &&
       e.boundingClientRect.top>(window.innerHeight||0)*0.72) return;
    el.classList.add('in');
    if(el.classList.contains('stag')) setTimeout(function(){ el.classList.add('done'); }, 1700);
    if(el.id==='ledger') runLedger();
    if(el.id==='chain')  runChain();
    eio.unobserve(el);
  });
},{threshold:[0,0.03,0.07,0.14], rootMargin:'0px 0px -8% 0px'});
[].slice.call(d.querySelectorAll('.rise,.stag,#ledger,#chain')).forEach(function(el){ eio.observe(el); });

/* ------------------------------ counters ------------------------------ */
window.countTo=function(el,to,ms){
  var suffix=el.querySelector('i'), sTxt=suffix?suffix.outerHTML:'';
  var t0=performance.now(), last=-1;
  (function step(now){
    var t=clampN((now-t0)/ms,0,1);
    var v=Math.round(to*(t*t*(3-2*t)));
    if(v!==last){ el.innerHTML=v+sTxt; last=v; }
    if(t<1) requestAnimationFrame(step);
  })(t0);
};
window.runLedger=function(){
  if(runLedger.done) return; runLedger.done=true;
  var rows=[].slice.call(d.querySelectorAll('#ledger .lrow'));
  rows.forEach(function(row,i){
    setTimeout(function(){
      row.classList.add('lit');
      countTo(row.querySelector('.num'), +row.querySelector('.num').dataset.n, 780);
    }, 200+i*140);
  });
  var tot=d.getElementById('ltot');
  if(tot) setTimeout(function(){ countTo(tot, +tot.dataset.n, 1300); }, 200+rows.length*140);
};
window.runChain=function(){
  if(runChain.done) return; runChain.done=true;
  var steps=[].slice.call(d.querySelectorAll('#chain .step'));
  var svg=d.getElementById('chainsvg');
  if(!svg) return;
  var vertical=window.matchMedia('(max-width:900px)').matches;
  svg.innerHTML = vertical
    ? '<line x1="1" y1="0" x2="1" y2="100%" stroke-linecap="round"/><line class="draw" x1="1" y1="0" x2="1" y2="100%" stroke-linecap="round"/>'
    : '<line x1="0" y1="1" x2="100%" y2="1" stroke-linecap="round"/><line class="draw" x1="0" y1="1" x2="100%" y2="1" stroke-linecap="round"/>';
  var dr=svg.querySelector('.draw');
  var r=svg.getBoundingClientRect();
  dr.style.setProperty('--len', Math.max(10, vertical ? r.height : r.width));
  var t0=performance.now();
  (function grow(now){
    var t=clampN((now-t0)/1700,0,1);
    dr.style.setProperty('--d',(t*t*(3-2*t)).toFixed(3));
    if(t<1) requestAnimationFrame(grow);
  })(t0);
  steps.forEach(function(s,i){ setTimeout(function(){ s.classList.add('lit'); }, 300+i*250); });
};
window.pinShared=function(){
  [].slice.call(d.querySelectorAll('.rise,.stag')).forEach(function(el){ el.classList.add('in','done'); });
  runLedger.done=true;
  [].slice.call(d.querySelectorAll('#ledger .lrow')).forEach(function(row){
    row.classList.add('lit');
    var n=row.querySelector('.num'), s=n.querySelector('i');
    n.innerHTML=n.dataset.n+(s?s.outerHTML:'');
  });
  var tot=d.getElementById('ltot'); if(tot) tot.textContent=tot.dataset.n;
  runChain();
  [].slice.call(d.querySelectorAll('#chain .step')).forEach(function(s){ s.classList.add('lit'); });
  var dr=d.querySelector('#chainsvg .draw'); if(dr) dr.style.setProperty('--d','1');
};

d.addEventListener('visibilitychange', function(){
  d.body.classList.toggle('paused', d.hidden);
  if(!d.hidden && window.onTabVisible) window.onTabVisible();
});

var yr=d.getElementById('yr'); if(yr) yr.textContent=new Date().getFullYear();
applyLang(LANG);
navState();
if(matchMedia('(prefers-reduced-motion: reduce)').matches) pinShared();
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', function(e){
  if(e.matches) pinShared();
});
})();


/* ------------------------------ the client field ------------------------------
   The field leans towards the pointer, and that lean is the whole illusion: the
   near plates travel further across the screen than the far ones, and the eye
   reads the difference as depth. Left alone it breathes slowly so the wall is
   never quite still. The loop only runs while the field is actually on screen,
   and not at all on a touch screen, where there is nothing to lean towards. */
(function(){
  var field=document.getElementById('lfield'), space=document.getElementById('lspace');
  if(!field || !space) return;
  if(!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var cx=0, cy=0, mx=0, my=0, hovering=false, visible=false, raf=null, t0=0;
  function frame(now){
    if(!t0) t0=now;
    var tx=mx, ty=my;
    if(!hovering){
      var s=(now-t0)/1000;
      tx=Math.sin(s*0.34)*0.20;
      ty=Math.cos(s*0.27)*0.13;
    }
    cx+=(tx-cx)*0.06; cy+=(ty-cy)*0.06;
    space.style.setProperty('--px',cx.toFixed(4));
    space.style.setProperty('--py',cy.toFixed(4));
    raf = visible ? requestAnimationFrame(frame) : null;
  }
  new IntersectionObserver(function(es){
    visible=es[0].isIntersecting;
    if(visible){ if(raf===null) raf=requestAnimationFrame(frame); }
    else if(raf!==null){ cancelAnimationFrame(raf); raf=null; }
  },{rootMargin:'80px'}).observe(field);

  field.addEventListener('pointermove', function(e){
    var r=field.getBoundingClientRect();
    mx=((e.clientX-r.left)/r.width-0.5)*2;
    my=((e.clientY-r.top)/r.height-0.5)*2;
    hovering=true;
  });
  field.addEventListener('pointerleave', function(){ hovering=false; });
})();
