/* ==========================================================================
   Smart 7-in-1 Soil Tester — the opening film.

   One 20 second film, scrubbed by the scrollbar. The driver is the one the pest
   page and the home page hero already use (see driveFilm() in hero.js for why it
   chases the scroll with playbackRate instead of seeking every frame). What this
   file adds is the decision about whether the film runs at all.

   The page is written static first. The hero in .sstatic is a complete opening
   on its own, and it is what a visitor gets unless every one of these is true:
   the section names a film, the visitor has not asked for reduced motion, the
   screen is not a short landscape phone, the browser has not asked to save data,
   and the film actually loads. Only then does the section turn tall, pin its
   stage and hand the scroll to the film. A missing or broken film therefore
   costs the motion and nothing else.

   Pacing and words live in product-soil.html: --sfilm-h is the scroll length,
   data-seg maps scroll to film seconds, and each beat declares the window of
   scroll it owns. Retiming is an HTML edit, never an edit here.
   ========================================================================== */
(function(){
var d=document, w=window;
var clamp=w.clampN, ss=w.smoothstep;
/* site.js owns those helpers and loads first; without them the static page stands */
if(!clamp||!ss) return;

var sec=d.querySelector('.sfilm');
if(!sec) return;
var stage=sec.querySelector('.sstage'), vid=sec.querySelector('.svid'), post=sec.querySelector('.spost');
if(!stage||!vid) return;

var srcBig=(sec.getAttribute('data-src')||'').trim();
var srcSm=(sec.getAttribute('data-src-sm')||'').trim()||srcBig;
var poster=(sec.getAttribute('data-poster')||'').trim();
var FPS=parseFloat(sec.getAttribute('data-fps'))||30, FRAME=1/FPS;

var seg;
try{ seg=JSON.parse(sec.getAttribute('data-seg')||'null'); }catch(e){ seg=null; }
if(!(seg&&seg.length>1)) seg=[[0,0],[1,20]];

/* the same breakpoint soil.css uses for the phone cut and the shorter scroll */
var smallQ=w.matchMedia('(max-width: 860px)');
var MQLS=[
  w.matchMedia('(orientation: landscape) and (pointer: coarse) and (max-height: 480px)'),
  w.matchMedia('(prefers-reduced-motion: reduce)')
];
function gated(){
  for(var i=0;i<MQLS.length;i++) if(MQLS[i].matches) return true;
  var c=navigator.connection;
  return !!(c&&c.saveData);
}

/* ---- beats: read once, from the markup ---------------------------------- */
function num(el,at,dflt){ var v=parseFloat(el.getAttribute(at)); return isNaN(v)?dflt:v; }
var beats=[].map.call(stage.querySelectorAll('[data-in]:not([data-var])'), function(el){
  var win=[[num(el,'data-in',0), num(el,'data-out',1)]];
  if(el.hasAttribute('data-in2')) win.push([num(el,'data-in2',0), num(el,'data-out2',1)]);
  return {el:el, win:win};
});
var vars=[].map.call(stage.querySelectorAll('[data-var]'), function(el){
  return {el:el, name:el.getAttribute('data-var'),
          a:num(el,'data-in',0), b:num(el,'data-out',1),
          isRamp: el.getAttribute('data-mode')==='ramp'};
});
var beatState=[], varState=[];

function ramp(p,a,b,isRamp){
  if(isRamp) return clamp((p-a)/((b-a)||1),0,1);
  var f=(b-a)*0.14;
  return ss(p,a,a+f)*(1-ss(p,b-f,b));
}
function paint(p){
  var i,it,v,on,k;
  for(i=0;i<beats.length;i++){
    it=beats[i]; on=0;
    for(k=0;k<it.win.length;k++) if(p>=it.win[k][0]&&p<=it.win[k][1]){ on=1; break; }
    if(beatState[i]!==on){ it.el.classList.toggle('on',!!on); beatState[i]=on; }
  }
  for(i=0;i<vars.length;i++){
    it=vars[i]; v=ramp(p,it.a,it.b,it.isRamp).toFixed(3);
    if(varState[i]!==v){ it.el.style.setProperty(it.name,v); varState[i]=v; }
  }
}

/* ---- scroll to film time ------------------------------------------------- */
function progress(){
  var r=sec.getBoundingClientRect();
  var span=sec.offsetHeight-stage.offsetHeight;
  return span>0 ? clamp(-r.top/span,0,1) : 0;
}
function filmTime(p){
  for(var i=1;i<seg.length;i++){
    if(p<=seg[i][0]||i===seg.length-1){
      var t=(p-seg[i-1][0])/((seg[i][0]-seg[i-1][0])||1);
      return seg[i-1][1]+clamp(t,0,1)*(seg[i][1]-seg[i-1][1]);
    }
  }
  return 0;
}

/* ---- the film -------------------------------------------------------------
   Identical in behaviour to pest.js: pause and seek when the reader goes back or
   jumps, otherwise play forwards with a rate that closes the gap. */
var ready=false, started=false, priming=false, seekBusy=false, pending=null;
var lastFrame=-1, settledFilm=true, target=0, shown=0, raf=null, last=0;
var onScreen=true, live=false;
var HOLD_IN=0.015, HOLD_OUT=0.045, CHASE_MAX=5.0;

function requestSeek(t){
  if(!vid.duration) return;
  var f=Math.round(t*FPS);
  if(f===lastFrame){ pending=null; return; }
  if(seekBusy){ pending=t; return; }
  lastFrame=f; seekBusy=true;
  try{ vid.currentTime=Math.min(f*FRAME+FRAME*0.5, vid.duration-0.02); }
  catch(e){ seekBusy=false; }
}
vid.addEventListener('seeked', function(){
  seekBusy=false;
  if(pending!==null){ var t=pending; pending=null; requestSeek(t); }
});
function drive(t){
  if(!vid.duration||priming) return;
  var end=vid.duration-0.02; if(t>end) t=end;
  var err=t-vid.currentTime;
  if(err<-HOLD_IN||err>CHASE_MAX){
    if(!vid.paused) vid.pause();
    lastFrame=-1; requestSeek(t); settledFilm=false; return;
  }
  if(vid.paused ? err<HOLD_OUT : err<HOLD_IN){
    if(!vid.paused) vid.pause(); settledFilm=true; return;
  }
  settledFilm=false; lastFrame=-1;
  var rate=clamp(err*9,0.1,16);
  if(Math.abs(vid.playbackRate-rate)>0.03){ try{ vid.playbackRate=rate; }catch(e){} }
  if(vid.paused){ var pr=vid.play(); if(pr&&pr.catch) pr.catch(function(){}); }
}
function hold(){
  if(!vid.paused) vid.pause();
  settledFilm=true;
  if(raf!==null){ cancelAnimationFrame(raf); raf=null; }
}
/* a first play, immediately undone: some browsers will not seek a file they have
   never decoded, and the first scrub of an unprimed element lands as a jump */
function prime(){
  if(priming) return;
  priming=true;
  var back=vid.currentTime;
  var done=function(){ try{ vid.pause(); vid.currentTime=back; }catch(e){} lastFrame=-1; priming=false; };
  var pr; try{ pr=vid.play(); }catch(e){ priming=false; return; }
  if(pr&&pr.then) pr.then(function(){ setTimeout(done,60); }, function(){ priming=false; });
  else setTimeout(done,60);
}

function step(now){
  var dt=Math.min(100, now-(last||now));
  last=now;
  shown += (target-shown)*(1-Math.pow(1-0.17, dt/16.667));
  var settled=Math.abs(target-shown)<0.0004;
  if(settled) shown=target;
  paint(shown);
  if(ready) drive(filmTime(shown));
  if(settled&&settledFilm){ raf=null; last=0; }
  else raf=requestAnimationFrame(step);
}
function kick(){ if(raf===null&&onScreen&&live){ last=0; raf=requestAnimationFrame(step); } }
function onScroll(){ target=progress(); kick(); }

/* ---- falling back ---------------------------------------------------------
   If the film cannot be had, the section returns to its static hero. The reader
   may already be some way down a section that is about to lose most of its
   height, so they are put back at the top of the page rather than left
   somewhere in the middle of whatever follows it. */
function toStatic(){
  var wasFilm=sec.classList.contains('is-film');
  disable();
  sec.classList.remove('is-film');
  sec.classList.add('is-static');
  if(wasFilm && w.scrollY < sec.offsetTop + w.innerHeight) w.scrollTo(0,0);
}

/* ---- loading ----------------------------------------------------------------
   Fetched whole as a blob rather than streamed: a partly buffered file seeks
   badly, and the poster covers the wait. */
function load(){
  if(started) return;
  if(sec.offsetHeight <= stage.offsetHeight + 1) return;   /* not laid out yet */
  started=true;
  var src=smallQ.matches ? srcSm : srcBig;
  if(post&&poster) post.style.backgroundImage="url('"+poster+"')";
  fetch(src).then(function(r){ return r.ok ? r.blob() : Promise.reject(0); })
    .then(function(b){
      vid.src=URL.createObjectURL(b);
      vid.load();
      vid.addEventListener('canplay', function(){
        ready=true;
        stage.classList.add('film-ready');
        requestSeek(filmTime(progress()));
        prime();
        kick();
      },{once:true});
    })
    .catch(toStatic);
}
vid.addEventListener('error', function(){ if(started) toStatic(); });

/* ---- skip ---------------------------------------------------------------------
   Straight past the film to the first section of the page, without the smooth
   scroll the rest of the site uses: gliding through twenty seconds of footage
   would make the film race past as a blur. Focus follows, for keyboard users. */
var skip=stage.querySelector('.sskip');
if(skip) skip.addEventListener('click', function(e){
  var id=(skip.getAttribute('href')||'').replace(/^#/,''), el=id&&d.getElementById(id);
  if(!el) return;
  e.preventDefault();
  var y=el.getBoundingClientRect().top+w.scrollY-(parseFloat(getComputedStyle(el).scrollMarginTop)||0);
  try{ w.scrollTo({top:y, behavior:'instant'}); }catch(err){ w.scrollTo(0,y); }
  if(!el.hasAttribute('tabindex')) el.setAttribute('tabindex','-1');
  try{ el.focus({preventScroll:true}); }catch(err){ el.focus(); }
});

/* ---- wiring ------------------------------------------------------------------- */
function enable(){
  if(live) return;
  live=true;
  sec.classList.add('is-film');
  sec.classList.remove('is-static');
  w.addEventListener('scroll', onScroll, {passive:true});
  target=progress(); shown=target; last=0;
  beatState=[]; varState=[];
  paint(shown);
  load();
  kick();
  /* site.js set the bar's colour before this section had a stage to sit over;
     a scroll event is what it listens for, so it gets one now */
  w.dispatchEvent(new Event('scroll'));
}
function disable(){
  if(!live) return;
  live=false;
  w.removeEventListener('scroll', onScroll);
  hold();
}
function apply(){
  if(!srcBig||gated()){
    if(live){ disable(); }
    sec.classList.remove('is-film');
    if(!srcBig) sec.classList.add('is-static');
    return;
  }
  if(!sec.classList.contains('is-static')) enable();
}

new IntersectionObserver(function(es){
  onScreen=es[0].isIntersecting;
  if(!onScreen){ hold(); return; }
  if(live){ load(); kick(); }
},{rootMargin:'200px'}).observe(sec);

MQLS.forEach(function(m){ m.addEventListener('change', apply); });

var rz=null;
w.addEventListener('resize', function(){
  if(rz) clearTimeout(rz);
  rz=setTimeout(function(){
    if(!live) return;
    if(!started) load();
    target=progress(); shown=target; paint(shown); kick();
  },120);
});
w.addEventListener('load', function(){ if(live){ if(!started) load(); target=progress(); shown=target; paint(shown); kick(); } });
d.addEventListener('visibilitychange', function(){ if(d.hidden) hold(); else kick(); });

apply();
})();

/* ==========================================================================
   The hardware markers.

   Six numbered buttons on the render, six rows beside it. Pointing at either
   one previews the pair (CSS, :has). Clicking a number, or the row itself,
   holds that pair lit until it is clicked again or another is chosen: the
   marker fills with the action colour and the row gets a panel, an accent edge
   and a heavier sentence.

   The markers are real buttons, so they are reachable by keyboard and each one
   carries the part's name for a screen reader; the language switch reaches that
   name because it is an ordinary [data-ms] span. Nothing here is needed for the
   page to make sense: without JavaScript the numbers still mark the parts and
   the list still reads.
   ========================================================================== */
(function(){
var shw=document.querySelector('.shw');
if(!shw) return;
var pins=[].slice.call(shw.querySelectorAll('.pin'));
var rows=[].slice.call(shw.querySelectorAll('.spec[data-pin]'));
if(!pins.length || !rows.length) return;
var on=null;

function light(n){
  on = (n===on) ? null : n;
  pins.forEach(function(p){
    var is = p.getAttribute('data-n')===on;
    p.classList.toggle('is-on', is);
    p.setAttribute('aria-pressed', is ? 'true' : 'false');
  });
  rows.forEach(function(r){ r.classList.toggle('is-on', r.getAttribute('data-pin')===on); });
}

/* on a phone the list is under the picture, so a row lit by a marker may be off
   the screen; bring it up only when it actually is */
function reveal(){
  if(!on) return;
  var row=null;
  rows.forEach(function(r){ if(r.getAttribute('data-pin')===on) row=r; });
  if(!row) return;
  var b=row.getBoundingClientRect();
  var nav=document.querySelector('.nav');
  var top=(nav ? nav.offsetHeight : 0) + 16;
  if(b.top>=top && b.bottom<=window.innerHeight-16) return;
  var still=window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  row.scrollIntoView({block:'center', behavior:still ? 'auto' : 'smooth'});
}

pins.forEach(function(p){
  p.addEventListener('click', function(){ light(p.getAttribute('data-n')); reveal(); });
});
rows.forEach(function(r){
  r.addEventListener('click', function(){ light(r.getAttribute('data-pin')); });
});
})();
