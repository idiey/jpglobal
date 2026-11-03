/* The drop sequence: one film, scrubbed by the scrollbar, with every word drawn
   in the page over the top.

   The film driver below is deliberately the same shape as the one in hero.js:
   play the film and shape playbackRate to close the gap on the scroll target,
   and only seek when the scroll runs backwards or jumps further than is worth
   chasing. That was arrived at by measurement rather than taste, and the working
   is written up above driveFilm() in hero.js. The two copies are kept apart on
   purpose: the hero's is load bearing and tangled with its own state, and forty
   lines of duplication is a cheaper price than a regression in it. */
(function(){
var d=document;
var stage=d.getElementById('dropstage');
if(!stage) return;
var sec=d.getElementById('soil');
var vid=d.getElementById('dropvid'), post=d.getElementById('dpost');
var head=d.getElementById('dhead'), ring=d.getElementById('dring'), endEl=d.getElementById('dend');
var calls=[].slice.call(d.querySelectorAll('#calls .call'));
var clamp=window.clampN, ss=window.smoothstep;

/* phones and small tablets get the lighter cut, judged on the viewport, because
   screen.width lies under emulation and on scaled displays */
var SMALL=window.innerWidth<=860;
var SRC   = SMALL ? 'assets/drop-scrub-sm.mp4' : 'assets/drop-scrub.mp4';
var VID_W = SMALL ? 1280 : 1920, VID_H = SMALL ? 720 : 1080;

/* Where the in-focus droplet actually is, frame by frame. Measured off the film
   itself by review/kie/track_drop.py, not guessed: the tracker scores each part
   of the frame on edge sharpness, which is what separates the one droplet in
   focus from the soft bokeh behind it. Times are film seconds, x and y are
   normalised to the video frame so the numbers survive any crop.
   The camera follows the droplet on this shot, so it holds near the middle of
   the frame while the ground rises past it. The drift is small on purpose: the
   readings should sit with the droplet, not swing around it. The track stops at
   the moment of impact, after which there is no droplet left to follow. */
var TRACK=[[0,0.492,0.500],[0.17,0.492,0.518],[0.33,0.492,0.532],
           [0.50,0.493,0.543],[0.62,0.492,0.552]];

function dropAt(t){
  if(!TRACK.length) return [0.5,0.4];
  if(t<=TRACK[0][0]) return [TRACK[0][1],TRACK[0][2]];
  for(var i=1;i<TRACK.length;i++){
    if(t<=TRACK[i][0]){
      var a=TRACK[i-1], b=TRACK[i], u=(t-a[0])/((b[0]-a[0])||1);
      return [a[1]+u*(b[1]-a[1]), a[2]+u*(b[2]-a[2])];
    }
  }
  var L=TRACK[TRACK.length-1];
  return [L[1],L[2]];
}

/* Scroll position to film time. The film is thirteen seconds and the droplet
   lands six tenths of a second in, so the fall still takes forty four percent of
   the scroll: that is where the four readings have to fit, and FADE_A and FADE_B
   below are set against that number rather than against the film.

   The last nine seconds are the fruit setting, and they take a third of the
   scroll. What makes a scrub feel smooth is not the frame rate but how much the
   picture changes between one scroll pixel and the next, so the fix for a tail
   that felt steppy was to widen the section and hand those seconds more scroll,
   not to manufacture frames. Motion interpolating the tail to a true 48fps was
   tried and thrown away: the estimator smeared the withering flower, which is
   the one thing in the shot that has to stay legible. The tail is therefore left
   at the cadence it was filmed at. The droplet is the opposite case and the
   reason the fall keeps its share: it crosses the frame in twenty nine frames
   and needs every pixel it can get. */
var SEG=[[0,0],[0.44,0.60],[0.52,1.60],[0.65,3.79],[1,13.08]];
var FADE_A=0.36, FADE_B=0.43;      /* the readings leave, then it lands */

function filmTime(p){
  for(var i=1;i<SEG.length;i++){
    if(p<=SEG[i][0]||i===SEG.length-1){
      var t=(p-SEG[i-1][0])/(SEG[i][0]-SEG[i-1][0]);
      return SEG[i-1][1]+clamp(t,0,1)*(SEG[i][1]-SEG[i-1][1]);
    }
  }
  return 0;
}
function progress(){
  var r=sec.getBoundingClientRect();
  var span=sec.offsetHeight-stage.offsetHeight;
  return span>0 ? clamp(-r.top/span,0,1) : 0;
}

/* ---- leader lines, drawn from each reading to the drop it describes ---- */
var svg=null, lines=[];
if(!SMALL){
  svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('class','dlines');
  svg.setAttribute('aria-hidden','true');
  calls.forEach(function(){
    var ln=document.createElementNS('http://www.w3.org/2000/svg','line');
    ln.setAttribute('opacity','0');
    svg.appendChild(ln); lines.push(ln);
  });
  stage.insertBefore(svg, d.getElementById('calls'));
}
var ax=0, ay=0, sizes=[];
var flatQ=matchMedia('(max-width: 860px)');
var GAP=112, VGAP=30, EDGE=18;

/* the boxes only change size when the viewport does, so measure them then and
   never during the scroll, where a layout read every frame would cost more than
   the whole rest of the sequence */
function measure(){
  sizes=calls.map(function(c){ var b=c.getBoundingClientRect(); return {w:b.width,h:b.height}; });
}

function place(t){
  var W=stage.clientWidth, H=stage.clientHeight;
  /* object-fit: cover, so work out the drawn box and read the droplet off that */
  var s=Math.max(W/VID_W, H/VID_H), dw=VID_W*s, dh=VID_H*s;
  var d=dropAt(t);
  ax=(W-dw)/2 + d[0]*dw;
  ay=(H-dh)/2 + d[1]*dh;
  var axr=Math.round(ax), ayr=Math.round(ay);
  if(stage.__ax!==axr){ stage.style.setProperty('--ax', axr+'px'); stage.__ax=axr; }
  if(stage.__ay!==ayr){ stage.style.setProperty('--ay', ayr+'px'); stage.__ay=ayr; }
  if(flatQ.matches) return;          /* stacked layout, nothing to track */

  for(var i=0;i<calls.length;i++){
    var c=calls[i], sz=sizes[i];
    if(!sz || !sz.w) continue;
    var left=c.classList.contains('side-l'), up=c.classList.contains('row-up');
    var x=left ? ax-GAP-sz.w : ax+GAP;
    var y=up   ? ay-VGAP-sz.h : ay+VGAP;
    /* the readings travel with the droplet but never off the edge of the shot */
    x=Math.max(EDGE, Math.min(W-EDGE-sz.w, x));
    y=Math.max(EDGE, Math.min(H-EDGE-sz.h, y));
    x=Math.round(x); y=Math.round(y);
    if(c.__x!==x){ c.style.setProperty('--cx', x+'px'); c.__x=x; }
    if(c.__y!==y){ c.style.setProperty('--cy', y+'px'); c.__y=y; }
    var ln=lines[i];
    if(ln){
      /* the leader runs from the inner edge of the box to the droplet, so it
         stays connected even when the box has been held back from the edge */
      var ex=left ? x+sz.w+10 : x-10, ey=y+sz.h/2;
      var vx=ax-ex, vy=ay-ey, len=Math.sqrt(vx*vx+vy*vy)||1;
      var back=Math.min(56, len*0.3);
      var nx=Math.round(ax-vx/len*back), ny=Math.round(ay-vy/len*back);
      ex=Math.round(ex); ey=Math.round(ey);
      if(ln.__k!==ex+','+ey+','+nx+','+ny){
        ln.setAttribute('x1',ex); ln.setAttribute('y1',ey);
        ln.setAttribute('x2',nx); ln.setAttribute('y2',ny);
        ln.__k=ex+','+ey+','+nx+','+ny;
      }
    }
  }
}

/* ---- the film ---- */
var ready=false, seekBusy=false, pending=null, lastFrame=-1, settledFilm=true, priming=false;
var FPS=48, FRAME=1/FPS;
function requestSeek(t){
  if(!vid||!vid.duration) return;
  var f=Math.round(t*FPS);
  if(f===lastFrame){ pending=null; return; }
  if(seekBusy){ pending=t; return; }
  lastFrame=f; seekBusy=true;
  try{ vid.currentTime=Math.min(f*FRAME+FRAME*0.5, vid.duration-0.02); }catch(e){ seekBusy=false; }
}
if(vid){
  vid.addEventListener('seeked',function(){
    seekBusy=false;
    if(pending!==null){ var t=pending; pending=null; requestSeek(t); }
  });
  vid.addEventListener('error',function(){ seekBusy=false; pending=null; });
}
var HOLD_IN=0.015, HOLD_OUT=0.045, CHASE_MAX=5.0;
function driveFilm(t){
  if(!vid||!vid.duration||priming) return;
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
function holdFilm(){ if(vid&&!vid.paused) vid.pause(); settledFilm=true; }
function primeFilm(){
  if(!vid||priming) return;
  priming=true;
  var back=vid.currentTime;
  var done=function(){ try{ vid.pause(); vid.currentTime=back; }catch(e){} lastFrame=-1; priming=false; };
  var pr; try{ pr=vid.play(); }catch(e){ priming=false; return; }
  if(pr&&pr.then) pr.then(function(){ setTimeout(done,60); }, function(){ priming=false; });
  else setTimeout(done,60);
}

var started=false;
function loadFilm(){
  if(started) return; started=true;
  if(post) post.style.backgroundImage="url('assets/drop-poster.jpg')";
  fetch(SRC).then(function(r){ return r.ok ? r.blob() : Promise.reject(0); })
    .then(function(b){
      vid.src=URL.createObjectURL(b);
      vid.load();
      vid.addEventListener('canplay',function(){
        ready=true; stage.classList.add('drop-ready');
        requestSeek(filmTime(progress()));
        primeFilm();
      },{once:true});
    })
    .catch(function(){ /* the poster carries the scene on its own */ });
}

/* ---- painting ---- */
var shownCall=[-1,-1,-1,-1];
function paint(p){
  var hOp=1-ss(p,0.015,0.065);
  if(head && head.__o!==hOp){ head.style.setProperty('--headop',hOp.toFixed(3)); head.__o=hOp; }
  var rOp=ss(p,0.04,0.09)*(1-ss(p,FADE_A,FADE_B));
  if(ring && ring.__o!==rOp){ ring.style.setProperty('--ringop',rOp.toFixed(3)); ring.__o=rOp; }
  /* set on the stage, so the closing line and the veil under it share one value */
  var eOp=ss(p,0.84,0.93);
  if(stage.__eo!==eOp){ stage.style.setProperty('--endop',eOp.toFixed(3)); stage.__eo=eOp; }

  var out=1-ss(p,FADE_A,FADE_B);
  for(var i=0;i<calls.length;i++){
    var a=parseFloat(calls[i].dataset.in);
    var on=(p>=a)&&(out>0.02);
    if(shownCall[i]!==(on?1:0)){ calls[i].classList.toggle('on',on); shownCall[i]=on?1:0; }
    if(lines[i]) lines[i].setAttribute('opacity', (on?out:0).toFixed(3));
  }
}

/* ---- drive ---- */
var target=0, shown=0, raf=null, last=0, on=false, live=false;
function tick(now){
  var dt=Math.min(100, now-(last||now)); last=now;
  shown += (target-shown)*(1-Math.pow(1-0.17, dt/16.667));
  var settled=Math.abs(target-shown)<0.0004;
  if(settled) shown=target;
  var ft=filmTime(shown);
  place(ft);
  paint(shown);
  if(ready) driveFilm(ft);
  if(settled && settledFilm){ raf=null; last=0; } else raf=requestAnimationFrame(tick);
}
function onScroll(){
  target=progress();
  if(raf===null && on && live){ last=0; raf=requestAnimationFrame(tick); }
}

var GATES=[
  '(orientation: landscape) and (pointer: coarse) and (max-height: 480px)',
  '(prefers-reduced-motion: reduce)'
];
var MQLS=GATES.map(function(q){ return matchMedia(q); });
function enable(){
  if(live) return; live=true;
  measure(); place(0); loadFilm();
  window.addEventListener('scroll', onScroll, {passive:true});
  target=progress(); shown=target; last=0;
  shownCall=[-1,-1,-1,-1];
  if(raf===null) raf=requestAnimationFrame(tick);
}
function disable(){
  if(!live) return; live=false;
  window.removeEventListener('scroll', onScroll);
  if(raf!==null){ cancelAnimationFrame(raf); raf=null; }
  holdFilm();
}
function apply(){ if(MQLS.some(function(m){ return m.matches; })) disable(); else enable(); }
MQLS.forEach(function(m){ m.addEventListener('change', apply); });

new IntersectionObserver(function(es){
  on=es[0].isIntersecting;
  if(!on){ holdFilm(); return; }
  if(live && raf===null){ last=0; raf=requestAnimationFrame(tick); }
},{rootMargin:'160px'}).observe(stage);

window.addEventListener('resize', function(){
  if(!live) return;
  measure(); target=progress(); shown=target; place(filmTime(shown)); paint(shown);
});
window.addEventListener('load', function(){ if(live){ measure(); place(filmTime(shown)); } });
flatQ.addEventListener('change', function(){ if(live){ measure(); place(filmTime(shown)); } });

apply();
})();
