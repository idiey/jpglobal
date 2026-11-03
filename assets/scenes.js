/* ==========================================================================
   Scroll scenes: the shared engine.

   One requestAnimationFrame loop drives every scene on the page from scroll
   position, and it only runs while one of them is on or near the screen. A
   scene registers with JPScenes.add(element, {pin, lead, smooth, run}).

   Requires site.js. Plain vanilla JS, no build step.
   ========================================================================== */
(function(){
'use strict';
var d=document, W=window;

function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function ss(p,a,b){ var t=clamp((p-a)/(b-a),0,1); return t*t*(3-2*t); }
function lerp(a,b,t){ return a+(b-a)*t; }
/* custom properties are written only when their value actually changes */
function set(el,k,v){
  if(!el) return;
  var s=typeof v==='number' ? (Math.abs(v)<5e-5 ? '0' : String(Math.round(v*10000)/10000)) : v;
  var c=el.__hk||(el.__hk={});
  if(c[k]!==s){ el.style.setProperty(k,s); c[k]=s; }
}
function px(v){ return (Math.round(v*10)/10)+'px'; }

var calmQ=matchMedia('(prefers-reduced-motion: reduce)');
var deskQ=matchMedia('(min-width: 861px) and (min-height: 540px)');
var CALM=calmQ.matches;
function onMQ(q,fn){ if(q.addEventListener) q.addEventListener('change',fn); else if(q.addListener) q.addListener(fn); }

/* ------------------------------ the loop ------------------------------
   A pinned scene runs from its top meeting the top of the screen to its bottom
   meeting the bottom. An unpinned one runs across `lead` screens of approach.
   Progress is eased toward the scroll target, which is what makes a camera
   move feel like a camera rather than a slider. */
var scenes=[], raf=0, lastT=0, vh=W.innerHeight;
function addScene(el,o){
  var s={el:el, pin:o.pin!==false, lead:o.lead||1, run:o.run, smooth:o.smooth||0,
         top:0, span:1, near:false, cur:-1, dirty:true};
  scenes.push(s);
  new IntersectionObserver(function(es){
    s.near=es[0].isIntersecting;
    if(s.near){ s.dirty=true; wake(); }
  },{rootMargin:'60% 0px 60% 0px'}).observe(el);
  vh=W.innerHeight; measureOne(s); wake();
  return s;
}
function measureOne(s){
  var r=s.el.getBoundingClientRect();
  s.top=r.top+(W.scrollY||W.pageYOffset);
  s.span=s.pin ? Math.max(1, s.el.offsetHeight-vh) : Math.max(1, vh*s.lead);
  s.dirty=true;
}
function measure(){
  vh=W.innerHeight;
  for(var i=0;i<scenes.length;i++) measureOne(scenes[i]);
}
function frame(now){
  raf=0;
  var dt=lastT ? Math.min(64, now-lastT) : 16.7; lastT=now;
  var y=W.scrollY||W.pageYOffset, busy=false;
  for(var i=0;i<scenes.length;i++){
    var s=scenes[i];
    if(!s.near) continue;
    var tgt=s.pin ? clamp((y-s.top)/s.span,0,1) : clamp((y+vh-s.top)/s.span,0,1);
    var v=s.cur<0 ? tgt : s.cur;
    if(s.smooth){
      v+=(tgt-v)*(1-Math.pow(1-s.smooth, dt/16.67));
      if(Math.abs(tgt-v)<0.00015) v=tgt;
    } else v=tgt;
    if(v!==s.cur || s.dirty){ s.cur=v; s.dirty=false; s.run(v); }
    if(v!==tgt) busy=true;
  }
  if(busy) raf=requestAnimationFrame(frame); else lastT=0;
}
function wake(){ if(!raf) raf=requestAnimationFrame(frame); }

/* ------------------------------ start ------------------------------ */
function init(){ measure(); wake(); }
init();
W.addEventListener('scroll',wake,{passive:true});
W.addEventListener('resize',init);
W.addEventListener('load',init);
if(d.fonts && d.fonts.ready) d.fonts.ready.then(init);
if('ResizeObserver' in W){
  var lastH=0;
  new ResizeObserver(function(){
    var hh=d.body.scrollHeight;
    if(Math.abs(hh-lastH)>2){ lastH=hh; init(); }
  }).observe(d.body);
}
onMQ(deskQ,init);
W.onTabVisible=(function(prev){ return function(){ if(prev) prev(); init(); }; })(W.onTabVisible);

/* the scenes on each page register through this */
W.JPScenes={add:addScene, wake:wake, set:set, ss:ss, lerp:lerp, clamp:clamp, px:px, onMQ:onMQ, CALM:CALM, deskQ:deskQ};
})();
