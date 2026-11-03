/* ==========================================================================
   AI Pest Detection — the scroll engine.

   Four films on one page, all driven by the same object. The film driver itself
   is the one already proven twice on this site: play the film and shape
   playbackRate to close the gap on the scroll target, and only seek when the
   scroll runs backwards or jumps further than is worth chasing. The reasoning
   behind that is written up above driveFilm() in hero.js and is not repeated
   here. What is new is everything around it, because four films on one page
   raise problems one film does not:

   - Only the film the reader is actually looking at may hold a decode pipeline.
     Four <video> elements all seeking at once will stall a phone, so a film that
     scrolls out of view is paused and, on small screens, released entirely.
   - Nothing is fetched until it is close to being needed. A visitor who reads
     the hero and leaves should never have paid for the other three films.
   - The words are markup, so a beat is declared in the HTML with the window of
     scroll it owns, and this file only decides when that window is open.

   Everything a beat can do is declared with data attributes, so adding or
   retiming a beat is an edit to product-pest.html and never to this file.
   ========================================================================== */
(function(){
var d=document, w=window;
var clamp=w.clampN, ss=w.smoothstep;
/* site.js owns those helpers and loads first. If it did not, the page is still
   perfectly readable: the CSS gate below leaves every static block visible. */
if(!clamp||!ss) return;

var films=[].slice.call(d.querySelectorAll('.pfilm'));
if(!films.length) return;

/* Judged on the viewport rather than screen.width, which lies under emulation
   and on scaled displays. Matches the breakpoint pest.css uses. */
var smallQ=w.matchMedia('(max-width: 860px)');

/* Every film is cut at this size, and the stage draws it with object-fit:cover.
   Both numbers are needed to turn a position measured on the film into a
   position on the stage: see placeBoxes(). */
var VID_W=1280, VID_H=720;

/* The same two exits as the rest of the site. Both hand the reader the whole
   story as an ordinary page, which is why there is no third "lite" mode: a
   half-speed film is worse than a well set page, not better. */
var MQLS=[
  w.matchMedia('(orientation: landscape) and (pointer: coarse) and (max-height: 480px)'),
  w.matchMedia('(prefers-reduced-motion: reduce)')
];
function gated(){
  for(var i=0;i<MQLS.length;i++) if(MQLS[i].matches) return true;
  return false;
}

/* --------------------------------------------------------------------------
   One film
   -------------------------------------------------------------------------- */

function Film(sec){
  this.sec   = sec;
  this.stage = sec.querySelector('.pstage');
  this.vid   = sec.querySelector('.pvid');
  this.post  = sec.querySelector('.ppost');
  if(!this.stage||!this.vid) return;

  this.srcBig = sec.getAttribute('data-src')    || '';
  this.srcSm  = sec.getAttribute('data-src-sm') || this.srcBig;
  this.poster = sec.getAttribute('data-poster') || '';

  /* Scroll position to film time, as a piecewise map. It is data rather than
     code because the two are not proportional and should not be: the moment the
     whitefly meets the grid is a third of a second of footage that has to own
     several hundred pixels of scroll, and the long pull back at the end is
     seconds of footage that can pass quickly. Each entry is [scroll, seconds]. */
  var seg;
  try{ seg=JSON.parse(sec.getAttribute('data-seg')||'null'); }catch(e){ seg=null; }
  this.seg = (seg&&seg.length>1) ? seg : [[0,0],[1,1]];

  /* The windows are read out of the markup once, here, and never again. They
     cannot change while the page is open, and re-reading them per frame would
     mean a hundred-odd getAttribute and parseFloat calls every frame on the
     longest film, for numbers that are already known. */
  function each(sel, fn){ return [].map.call(sec.querySelectorAll(sel), fn); }
  function num(el, at, dflt){
    var v = parseFloat(el.getAttribute(at));
    return isNaN(v) ? dflt : v;
  }

  this.beats = each('.pbeat', function(el){
    return { el:el, a:num(el,'data-in',0), b:num(el,'data-out',1) };
  });
  this.vars = each('[data-var]', function(el){
    return { el:el, name:el.getAttribute('data-var'),
             a:num(el,'data-in',0), b:num(el,'data-out',1),
             isRamp: el.getAttribute('data-mode')==='ramp' };
  });
  this.boxes = each('.pbox', function(el){
    return { el:el, a:num(el,'data-in',0),
             vx:num(el,'data-vx',NaN), vy:num(el,'data-vy',NaN),
             vs:num(el,'data-vs',0.09) };
  });
  /* the window the detection overlay is up for: the pull back below is tied to it */
  var det = sec.querySelector('.pdet');
  this.detIn  = det ? num(det,'data-in',0.44) : 0;
  this.detOut = det ? num(det,'data-out',0.60) : 0;
  this.nums = each('[data-num]', function(el){
    return { el:el, a:num(el,'data-in',0), b:num(el,'data-out',1),
             from:num(el,'data-from',0), to:num(el,'data-to',0) };
  });

  /* A dashed line cannot be drawn on without knowing how long it is, and that
     is only knowable once the browser has laid the path out. */
  this.paths = [].slice.call(sec.querySelectorAll('.trend'));

  this.ready=false; this.started=false; this.priming=false;
  this.seekBusy=false; this.pending=null; this.lastFrame=-1; this.settledFilm=true;
  this.target=0; this.shown=0; this.raf=null; this.last=0;
  this.onScreen=false; this.live=false;
  this.beatState=[]; this.boxState=[]; this.varState=[]; this.numState=[];

  var self=this;
  this.vid.addEventListener('seeked', function(){
    self.seekBusy=false;
    if(self.pending!==null){ var t=self.pending; self.pending=null; self.requestSeek(t); }
  });
  this.vid.addEventListener('error', function(){
    self.seekBusy=false; self.pending=null;
    self.stage.classList.add('film-failed');
  });

  this.onScroll = function(){
    self.target=self.progress();
    if(self.raf===null && self.onScreen && self.live){
      self.last=0; self.raf=requestAnimationFrame(self.tick);
    }
  };
  this.tick = function(now){ self.step(now); };

  /* 320px of margin is roughly half a screen of warning on a phone, which is
     enough for the first frames to arrive before the section is on it. */
  new IntersectionObserver(function(es){
    self.onScreen=es[0].isIntersecting;
    if(!self.onScreen){ self.hold(); return; }
    self.load();
    if(self.live && self.raf===null){ self.last=0; self.raf=requestAnimationFrame(self.tick); }
  },{rootMargin:'320px'}).observe(this.stage);

  /* The load guard refuses a section that has no height yet, and a layout
     arriving is not a scroll and not a resize, so nothing else here would ever
     ask again. This does: it fires exactly when the section gets its height and
     costs nothing in between. */
  if(w.ResizeObserver){
    var ro=new ResizeObserver(function(){
      if(self.started){ ro.disconnect(); return; }
      if(self.live && self.onScreen) self.load();
    });
    ro.observe(this.sec);
  }
}

Film.prototype.progress=function(){
  var r=this.sec.getBoundingClientRect();
  var span=this.sec.offsetHeight-this.stage.offsetHeight;
  return span>0 ? clamp(-r.top/span,0,1) : 0;
};

Film.prototype.filmTime=function(p){
  var s=this.seg;
  for(var i=1;i<s.length;i++){
    if(p<=s[i][0]||i===s.length-1){
      var t=(p-s[i-1][0])/((s[i][0]-s[i-1][0])||1);
      return s[i-1][1]+clamp(t,0,1)*(s[i][1]-s[i-1][1]);
    }
  }
  return 0;
};

/* ---- loading ------------------------------------------------------------
   Fetched as a blob rather than handed to the element as a src, because a
   partially buffered file seeks badly: the driver asks for a time, the browser
   has not got it, and the picture stalls at exactly the moment the reader is
   moving. Waiting for the whole file and then scrubbing something complete is
   visibly steadier, and the poster covers the wait. */
Film.prototype.load=function(){
  if(this.started||!this.srcBig) return;
  /* A film section is many times taller than its own stage. If it is not, this
     page has not been laid out yet — on a cold load the stylesheet can still be
     arriving when this runs, and until it lands every section collapses to the
     height of the sticky stage inside it. All four then sit stacked at the top
     of the document, every observer reports itself on screen at once, and the
     page fetches all four films instead of the one being read. Waiting costs
     nothing: resize() retries as soon as the layout is real. */
  if(this.sec.offsetHeight <= this.stage.offsetHeight + 1) return;
  this.started=true;
  var self=this, src=smallQ.matches ? this.srcSm : this.srcBig;
  if(this.post&&this.poster) this.post.style.backgroundImage="url('"+this.poster+"')";
  fetch(src).then(function(r){ return r.ok ? r.blob() : Promise.reject(0); })
    .then(function(b){
      self.vid.src=URL.createObjectURL(b);
      self.vid.load();
      self.vid.addEventListener('canplay', function(){
        self.ready=true;
        self.stage.classList.add('film-ready');
        self.requestSeek(self.filmTime(self.progress()));
        self.prime();
      },{once:true});
    })
    .catch(function(){
      /* the poster carries the scene on its own, and every word is still in the
         page, so a failed fetch costs the motion and nothing else */
      self.stage.classList.add('film-failed');
    });
};

/* ---- the film ---------------------------------------------------------- */
var FPS=30, FRAME=1/FPS;
var HOLD_IN=0.015, HOLD_OUT=0.045, CHASE_MAX=5.0;

Film.prototype.requestSeek=function(t){
  var v=this.vid;
  if(!v||!v.duration) return;
  var f=Math.round(t*FPS);
  if(f===this.lastFrame){ this.pending=null; return; }
  if(this.seekBusy){ this.pending=t; return; }
  this.lastFrame=f; this.seekBusy=true;
  try{ v.currentTime=Math.min(f*FRAME+FRAME*0.5, v.duration-0.02); }
  catch(e){ this.seekBusy=false; }
};

Film.prototype.drive=function(t){
  var v=this.vid;
  if(!v||!v.duration||this.priming) return;
  var end=v.duration-0.02; if(t>end) t=end;
  var err=t-v.currentTime;
  if(err<-HOLD_IN||err>CHASE_MAX){
    if(!v.paused) v.pause();
    this.lastFrame=-1; this.requestSeek(t); this.settledFilm=false; return;
  }
  if(v.paused ? err<HOLD_OUT : err<HOLD_IN){
    if(!v.paused) v.pause(); this.settledFilm=true; return;
  }
  this.settledFilm=false; this.lastFrame=-1;
  var rate=clamp(err*9,0.1,16);
  if(Math.abs(v.playbackRate-rate)>0.03){ try{ v.playbackRate=rate; }catch(e){} }
  if(v.paused){ var pr=v.play(); if(pr&&pr.catch) pr.catch(function(){}); }
};

Film.prototype.hold=function(){
  var v=this.vid;
  if(v&&!v.paused) v.pause();
  this.settledFilm=true;
  if(this.raf!==null){ cancelAnimationFrame(this.raf); this.raf=null; }
};

/* A first play, immediately undone. Some browsers will not seek a file they
   have never decoded, and the first scrub of an un-primed element lands as a
   jump rather than a move. */
Film.prototype.prime=function(){
  var v=this.vid, self=this;
  if(!v||this.priming) return;
  this.priming=true;
  var back=v.currentTime;
  var done=function(){
    try{ v.pause(); v.currentTime=back; }catch(e){}
    self.lastFrame=-1; self.priming=false;
  };
  var pr; try{ pr=v.play(); }catch(e){ this.priming=false; return; }
  if(pr&&pr.then) pr.then(function(){ setTimeout(done,60); }, function(){ self.priming=false; });
  else setTimeout(done,60);
};

/* ---- painting ----------------------------------------------------------
   Every write below is guarded by a comparison against what was last written.
   Setting a CSS custom property that already holds that value still costs a
   style recalculation, and at sixty frames across four films those add up to
   more than the film driver itself. */

function ramp(p,a,b,isRamp){
  if(isRamp) return clamp((p-a)/((b-a)||1),0,1);
  /* fade: in over the first seventh of the window, out over the last seventh */
  var f=(b-a)*0.14;
  return ss(p,a,a+f)*(1-ss(p,b-f,b));
}

Film.prototype.paint=function(p){
  var i,it,v;

  for(i=0;i<this.beats.length;i++){
    it=this.beats[i];
    var on=(p>=it.a&&p<=it.b)?1:0;
    if(this.beatState[i]!==on){ it.el.classList.toggle('on',!!on); this.beatState[i]=on; }
  }

  for(i=0;i<this.vars.length;i++){
    it=this.vars[i];
    v=ramp(p,it.a,it.b,it.isRamp).toFixed(3);
    if(this.varState[i]!==v){ it.el.style.setProperty(it.name, v); this.varState[i]=v; }
  }

  for(i=0;i<this.boxes.length;i++){
    it=this.boxes[i];
    var bon=(p>=it.a)?1:0;
    if(this.boxState[i]!==bon){ it.el.classList.toggle('on',!!bon); this.boxState[i]=bon; }
  }

  /* The camera pulls back while the model is naming, and pushes in again after,
     so every bracket is on the screen for the part of the film that is about
     them. On a frame wide enough to hold them already this is a no-op. */
  if(this.boxes.length && this.detOut>this.detIn){
    var lead=(this.detOut-this.detIn)*0.28;
    var pull=ss(p,this.detIn-lead,this.detIn)*(1-ss(p,this.detOut,this.detOut+lead));
    var q=Math.round(pull*50)/50;
    if(this.pullState!==q){ this.pullState=q; this.placeBoxes(q); }
  }

  /* The counts are the one number on the page a visitor might read as a claim,
     so they move continuously with the scroll rather than ticking on a timer:
     the reader can stop on any value and see that it belongs to that moment of
     the film. */
  for(i=0;i<this.nums.length;i++){
    it=this.nums[i];
    var n=Math.round(it.from+(it.to-it.from)*ss(p,it.a,it.b));
    if(this.numState[i]!==n){ it.el.textContent=n; this.numState[i]=n; }
  }
};

/* ---- drive -------------------------------------------------------------- */
Film.prototype.step=function(now){
  var dt=Math.min(100, now-(this.last||now));
  this.last=now;
  /* the scroll position is chased rather than followed, which is what turns a
     trackpad's steps into a move */
  this.shown += (this.target-this.shown)*(1-Math.pow(1-0.17, dt/16.667));
  var settled=Math.abs(this.target-this.shown)<0.0004;
  if(settled) this.shown=this.target;
  this.paint(this.shown);
  if(this.ready) this.drive(this.filmTime(this.shown));
  if(settled&&this.settledFilm){ this.raf=null; this.last=0; }
  else this.raf=requestAnimationFrame(this.tick);
};

/* The detection boxes are the one overlay that has to agree with the picture
   underneath it, so they are positioned from coordinates measured off the film
   frame itself rather than set as percentages of the stage. Those two are only
   the same thing when the stage happens to be 16:9. object-fit:cover crops the
   film to fill the stage, so on a tall window the sides are cut off and a box at
   "78% across the stage" is no longer over the insect that sits 78% across the
   frame. Working out the drawn box and reading off that keeps every bracket on
   its insect at any window shape.

   This runs on resize rather than per frame: the mapping only changes when the
   stage does, and a layout read every frame would cost more than the scrub. */
/* How wide the film has to be drawn for every bracket, and the label hanging off
   it, to be on the screen. On a desktop the answer is always "as wide as cover
   draws it" and nothing below does anything. A phone is the other shape entirely:
   a 16:9 film filling a tall frame is cropped to about a quarter of its width, and
   four of the six insects the model names sit outside it. */
Film.prototype.fitWidth=function(W){
  if(this.boxes.length<2) return 0;
  var lo=1, hi=0;
  for(var i=0;i<this.boxes.length;i++){
    var it=this.boxes[i];
    if(isNaN(it.vx)) continue;
    if(it.vx<lo) lo=it.vx;
    if(it.vx+it.vs>hi) hi=it.vx+it.vs;
  }
  var span=hi-lo;
  if(!(span>0.05)) return 0;
  /* room for the label that hangs under a bracket, and never narrower than the
     frame itself: the film still fills the width, it just stops filling the height */
  return Math.max(W, (W-80)/span);
};

Film.prototype.placeBoxes=function(pull){
  if(!this.boxes.length) return;
  var W=this.stage.clientWidth, H=this.stage.clientHeight;
  if(!W||!H) return;
  var cover=Math.max(W/VID_W, H/VID_H)*VID_W;      /* drawn width, filling the frame */
  var need=this.fitWidth(W);
  var canPull=need>0 && need<cover;                /* false on any frame wide enough already */
  var dw=canPull ? cover+(need-cover)*(pull||0) : cover;
  var dh=dw*VID_H/VID_W;
  var ox=(W-dw)/2, oy=(H-dh)/2;
  /* the picture is drawn to that box rather than to the frame, so the brackets and
     the film move together and neither is ever measured against the other */
  /* A frame that already holds every bracket is left exactly as the stylesheet
     drew it — inset to the stage, cropped by object-fit — and nothing here writes
     to it at all. The box is only taken over where the picture has to be pulled
     back, which is a narrow screen. */
  var key=canPull ? (Math.round(ox)+','+Math.round(oy)+','+Math.round(dw)+','+Math.round(dh)) : 'css';
  if(this.picCSS!==key){
    this.picCSS=key;
    var pics=[this.vid,this.post];
    for(var q=0;q<pics.length;q++){
      var el=pics[q];
      if(!el) continue;
      if(!canPull){
        el.style.removeProperty('left'); el.style.removeProperty('top');
        el.style.removeProperty('width'); el.style.removeProperty('height');
      } else {
        el.style.left=Math.round(ox)+'px';
        el.style.top=Math.round(oy)+'px';
        el.style.width=Math.round(dw)+'px';
        el.style.height=Math.round(dh)+'px';
      }
    }
  }
  for(var i=0;i<this.boxes.length;i++){
    var it=this.boxes[i];
    if(isNaN(it.vx)||isNaN(it.vy)) continue;
    var x=ox+it.vx*dw;
    it.el.style.left  = Math.round(x)+'px';
    it.el.style.top   = Math.round(oy+it.vy*dh)+'px';
    it.el.style.width = Math.round(it.vs*dw)+'px';
    /* a bracket whose label would run off the right edge flips it inward */
    it.el.classList.toggle('flip', x > W*0.62);
  }
};

Film.prototype.measure=function(){
  for(var i=0;i<this.paths.length;i++){
    var pth=this.paths[i], len;
    try{ len=pth.getTotalLength(); }catch(e){ len=300; }
    if(len) pth.style.setProperty('--len', Math.ceil(len));
  }
  this.picCSS=null;
  this.placeBoxes(this.pullState||0);
};

Film.prototype.enable=function(){
  if(this.live) return;
  this.live=true;
  this.measure();
  w.addEventListener('scroll', this.onScroll, {passive:true});
  this.target=this.progress(); this.shown=this.target; this.last=0;
  this.beatState=[]; this.boxState=[]; this.varState=[]; this.numState=[];
  if(this.onScreen) this.load();
  this.paint(this.shown);
  if(this.raf===null&&this.onScreen) this.raf=requestAnimationFrame(this.tick);
};

Film.prototype.disable=function(){
  if(!this.live) return;
  this.live=false;
  w.removeEventListener('scroll', this.onScroll);
  this.hold();
};

Film.prototype.resize=function(){
  if(!this.live) return;
  this.measure();
  /* the retry for a film whose section had no height when its observer fired */
  if(this.onScreen) this.load();
  this.target=this.progress(); this.shown=this.target;
  this.paint(this.shown);
};

/* --------------------------------------------------------------------------
   Wiring
   -------------------------------------------------------------------------- */

var all=films.map(function(sec){ return new Film(sec); })
             .filter(function(f){ return !!f.stage; });

function apply(){
  var off=gated();
  all.forEach(function(f){ if(off) f.disable(); else f.enable(); });
}
MQLS.forEach(function(m){ m.addEventListener('change', apply); });

var rz=null;
w.addEventListener('resize', function(){
  /* a resize fires in a burst on a phone as the address bar collapses, and each
     one costs four layout reads */
  if(rz) clearTimeout(rz);
  rz=setTimeout(function(){ all.forEach(function(f){ f.resize(); }); }, 120);
});
w.addEventListener('load', function(){ all.forEach(function(f){ f.resize(); }); });

/* Switching language changes the length of every line over the film, and a
   sparkline's dash length with it. */
var prevLang=w.onLangChange;
w.onLangChange=function(l){
  if(prevLang) prevLang(l);
  all.forEach(function(f){ f.resize(); });
};

apply();
})();
