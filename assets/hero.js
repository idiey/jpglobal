/* The opening sequence: the supplied earth film, scrubbed by scroll, with the
   twelve deployed states lighting on top of it once Malaysia settles.
   Home page only. Requires site.js. Replaces the drawn globe that was here before;
   the band system, the lerp drive and the gates are unchanged. */
(function(){
var d=document;
var hero=d.getElementById('hero'), stage=d.getElementById('stage');
if(!hero || !stage) return;
var vid=d.getElementById('herovid');
var poster=d.querySelector('.poster'), ring=d.querySelector('.ring');
var marks=d.getElementById('marks');
var hudEl=d.getElementById('hud'), hudN=d.getElementById('hudn'), chip=d.getElementById('statechip');

/* phones and small tablets get a 960-wide cut: 40% of the bytes and far less to
   decode while scrubbing. Judged on the viewport alone, because screen.width lies
   under device emulation and on scaled displays. */
var SMALL = window.innerWidth <= 820;
var VIDEO_URL  = SMALL ? 'assets/hero-scrub-sm.mp4' : 'assets/hero-scrub.mp4';
var VIDEO_BYTES= SMALL ? 1955000 : 4772000;   /* fallback when Content-Length is missing */
var TOTAL_SITES=175;

/* the twelve deployed states, as fractions of the film's own frame.
   Measured against the lit country in the final frame, so they sit on the right
   state whatever the screen crops away. */
var MARKERS=[["Perlis",0.1125,0.3045],["Kedah",0.1272,0.3487],["Pulau Pinang",0.1175,0.3894],
["Perak",0.1479,0.4459],["Kelantan",0.1893,0.3936],["Terengganu",0.2239,0.4262],
["Pahang",0.2100,0.5132],["Selangor",0.1600,0.5481],["Negeri Sembilan",0.1935,0.5776],
["Melaka",0.1968,0.6180],["Johor",0.2348,0.6478],["Sarawak",0.6198,0.6104]];
var VID_W=1440, VID_H=810;

var bands=[].slice.call(d.querySelectorAll('.band')).map(function(el){
  return {el:el, a:parseFloat(el.dataset.a), b:parseFloat(el.dataset.b),
          sub:el.dataset.sub==='1', op:-1, k:-1, kb:-1};
});

/* ------------------------------ split text ------------------------------ */
function rng(seed){ var s=seed>>>0; return function(){ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; }
function splitAll(){
  var nodes=d.querySelectorAll('.split');
  for(var i=0;i<nodes.length;i++) splitOne(nodes[i], i);
}
function splitOne(el, seed){
  var raw = (el.__lastHTML===el.innerHTML && el.__raw!==undefined) ? el.__raw : el.textContent;
  el.__raw=raw;
  var r=rng(seed*7919+13);
  var words=raw.split(' ');
  var mode = el.classList.contains('e-scatter') ? 'char'
           : el.classList.contains('e-snap')    ? 'char'
           : el.classList.contains('e-blur')    ? 'blur' : 'word';
  var esc=function(s){ return s.replace(/&/g,'&amp;').replace(/</g,'&lt;'); };
  var html='<span class="vh">'+esc(raw)+'</span>';
  if(mode==='blur'){
    var t=esc(raw);
    el.innerHTML=html+'<span aria-hidden="true" class="soft">'+t+'</span><span aria-hidden="true" class="sharp">'+t+'</span>';
    el.__lastHTML=el.innerHTML; return;
  }
  var vis='<span aria-hidden="true">';
  var total=raw.replace(/ /g,'').length, ci=0;
  for(var w=0; w<words.length; w++){
    var th = (w/Math.max(1,words.length))*0.42 + r()*0.05;
    var em = (el.classList.contains('e-punch') && w===words.length-1) ? ' em' : '';
    vis+='<span class="w'+em+'" style="--th:'+(mode==='word'?th.toFixed(3):0)+'">';
    for(var c=0;c<words[w].length;c++){
      if(mode==='char'){
        var snap=el.classList.contains('e-snap');
        var t2 = snap ? (ci/Math.max(1,total))*0.46 + r()*0.05 : r()*0.5;
        var jx = snap ? (-40 - r()*70) : ((r()-0.5)*150);
        var jy = snap ? 0 : ((r()-0.5)*130);
        var jr = snap ? 0 : ((r()-0.5)*44);
        vis+='<span class="c" style="--th:'+t2.toFixed(3)+';--jx:'+jx.toFixed(0)+'px;--jy:'+jy.toFixed(0)+'px;--jr:'+jr.toFixed(0)+'deg">'
            + esc(words[w].charAt(c)) + '</span>';
        ci++;
      } else vis+=esc(words[w].charAt(c));
    }
    vis+='</span>';
    if(w<words.length-1) vis+='<span class="w"> </span>';
  }
  el.innerHTML=html+vis+'</span>';
  el.__lastHTML=el.innerHTML;
}

/* ------------------------------ the markers ------------------------------ */
var markEls=[];
function buildMarks(){
  if(!marks || markEls.length) return;
  var html='';
  for(var i=0;i<MARKERS.length;i++) html+='<i data-n="'+MARKERS[i][0]+'"></i>';
  marks.innerHTML=html;
  markEls=[].slice.call(marks.querySelectorAll('i'));
}
/* A 16:9 film cover-cropped into a portrait screen slices the country in half, so on
   tall screens the film is contained and instead scaled: it opens tight on the globe
   and eases out to the whole frame as Malaysia settles. The markers read the very same
   numbers, so they stay on their state in either mode. */
var isPortrait=false;
function layout(p){
  var W=stage.clientWidth, H=stage.clientHeight;
  isPortrait = H > W*1.05;
  var fit = isPortrait ? Math.min(W/VID_W, H/VID_H) : Math.max(W/VID_W, H/VID_H);
  var T  = isPortrait ? lerpN(1.90, 1.18, smoothstep(p,0.41,0.68)) : 1;
  var ty = isPortrait ? lerpN(0, H*0.12, smoothstep(p,0.41,0.68)) : 0;
  return {W:W,H:H,s:fit*T,T:T,ty:ty};
}
function applyLayout(p){
  var L=layout(p);
  if(stage.__pt!==isPortrait){ stage.classList.toggle('fit-contain',isPortrait); stage.__pt=isPortrait; }
  if(vid && (Math.abs((vid.__T||1)-L.T)>0.002 || Math.abs((vid.__ty||0)-L.ty)>0.5)){
    vid.style.transform='translateY('+L.ty.toFixed(1)+'px) scale('+L.T.toFixed(3)+')';
    vid.__T=L.T; vid.__ty=L.ty;
  }
  if(isPortrait){
    var dh=VID_H*L.s, top=(L.H-dh)/2, bot=top+dh;
    /* the mask lives on the untransformed box, so undo the scale the transform adds */
    var mt=L.H/2+(top-L.H/2)/L.T, mb=L.H/2+(bot-L.H/2)/L.T;
    if(Math.abs((vid.__mt||-1)-mt)>0.5){
      vid.style.setProperty('--mt', mt.toFixed(1)+'px');
      vid.style.setProperty('--mb', mb.toFixed(1)+'px');
      vid.__mt=mt;
    }
  }
  placeMarks(L);
}
function placeMarks(L){
  if(!markEls.length) return;
  if(marks.__s===L.s && marks.__ty===L.ty && marks.__W===L.W) return;   /* delta gated */
  marks.__s=L.s; marks.__ty=L.ty; marks.__W=L.W;
  var dw=VID_W*L.s, dh=VID_H*L.s;
  var cx=L.W/2, cy=L.H/2+L.ty;
  for(var i=0;i<markEls.length;i++){
    markEls[i].style.left=(cx+(MARKERS[i][1]-0.5)*dw).toFixed(1)+'px';
    markEls[i].style.top =(cy+(MARKERS[i][2]-0.5)*dh).toFixed(1)+'px';
  }
}

/* ------------------------------ scroll to film time ------------------------------ */
function heroProgress(){
  var range=hero.offsetHeight-window.innerHeight;
  if(range<=0) return 0;
  return clampN((window.scrollY-hero.offsetTop)/range,0,1);
}
/* Piecewise so the spin, the descent and the settled hold each get the scroll they
   need. The whole film still plays, first frame to last, but over a much shorter
   section than it was drawn for: the spin gives up most of the scroll, the country
   settles at 0.52 rather than 0.62, and the last frame arrives at 0.90, leaving the
   tail of the section as a hold on the lit map while the JPIoT reveal is read. */
var SEG=[[0,0],[0.33,14.0],[0.52,21.5],[0.90,26.3]];
function videoTime(p){
  for(var i=1;i<SEG.length;i++){
    if(p<=SEG[i][0]||i===SEG.length-1){
      var t=(p-SEG[i-1][0])/(SEG[i][0]-SEG[i-1][0]);
      return SEG[i-1][1]+clampN(t,0,1)*(SEG[i][1]-SEG[i-1][1]);
    }
  }
  return 0;
}

/* Gated seeks: never write currentTime while one is still in flight.
   The film runs at 30fps, so a seek landing inside the frame already on screen
   costs a full demux and decode round trip and changes not one pixel. Scrolling
   produces plenty of those, because a single wheel notch moves the film less than
   one frame near the slow parts of the curve. Quantising to frame centres and
   dropping the no-op seeks is what keeps the scrub smooth on a modest CPU. */
var FILM_FPS=30, FRAME=1/FILM_FPS;
var seekBusy=false, pendingTime=null, lastFrame=-1;
function requestSeek(t){
  if(!vid || !vid.duration) return;
  var f=Math.round(t*FILM_FPS);
  if(f===lastFrame){ pendingTime=null; return; }
  if(seekBusy){ pendingTime=t; return; }
  lastFrame=f;
  seekBusy=true;
  /* aim at the middle of the frame, so rounding never lands on a boundary */
  try{ vid.currentTime=Math.min(f*FRAME+FRAME*0.5, vid.duration-0.02); }catch(e){ seekBusy=false; }
}
if(vid){
  vid.addEventListener('seeked', function(){
    seekBusy=false;
    if(pendingTime!==null){ var t=pendingTime; pendingTime=null; requestSeek(t); }
  });
  vid.addEventListener('error', function(){ seekBusy=false; pendingTime=null; failVideo(); });
}

/* ------------------------------ the film driver ------------------------------
   Measured in Chrome, not guessed: a seek is delivered about twenty times a
   second and no faster. That ceiling does not move for any encode we tried, at
   any frame rate, at either resolution, with or without B frames. Plain linear
   playback delivers every frame instead. So the film is driven forward by
   playing it and shaping the rate to close the gap, and it only seeks when the
   scroll runs backwards or jumps further ahead than is worth chasing.
   Hysteresis on the hold band stops it chattering between play and pause. */
var HOLD_IN=0.015, HOLD_OUT=0.045, CHASE_MAX=5.0, filmSettled=true;
function driveFilm(t){
  if(!vid || !vid.duration || priming) return;
  var end=vid.duration-0.02;
  if(t>end) t=end;
  var err=t-vid.currentTime;

  if(err<-HOLD_IN || err>CHASE_MAX){          /* backwards, or a jump */
    if(!vid.paused) vid.pause();
    lastFrame=-1;
    requestSeek(t);
    filmSettled=false;
    return;
  }
  if(vid.paused ? err<HOLD_OUT : err<HOLD_IN){ /* arrived: hold this frame */
    if(!vid.paused) vid.pause();
    filmSettled=true;
    return;
  }
  filmSettled=false;
  lastFrame=-1;
  var rate=clampN(err*9, 0.1, 16);
  if(Math.abs(vid.playbackRate-rate)>0.03){ try{ vid.playbackRate=rate; }catch(e){} }
  if(vid.paused){ var pr=vid.play(); if(pr&&pr.catch) pr.catch(function(){}); }
}
function holdFilm(){ if(vid && !vid.paused) vid.pause(); filmSettled=true; }

/* The first play() costs about two thirds of a second while Chrome brings the
   decode pipeline up. Measured at frame one of the descent, every time. Spend it
   here instead, while the visitor is still reading the opening line. */
var priming=false;
function primeFilm(){
  if(!vid || priming) return;
  priming=true;
  var back=vid.currentTime;
  var done=function(){
    try{ vid.pause(); vid.currentTime=back; }catch(e){}
    lastFrame=-1; priming=false;
  };
  var pr;
  try{ pr=vid.play(); }catch(e){ priming=false; return; }
  if(pr && pr.then) pr.then(function(){ setTimeout(done,60); }, function(){ priming=false; });
  else setTimeout(done,60);
}

/* ------------------------------ blob load, behind an honest ring ------------------------------ */
var started=false, videoReady=false;
function startBlobFetch(){ if(started) return; started=true; loadHeroBlob().catch(failVideo); }
function initHeroOnce(){
  if(initHeroOnce.done) return; initHeroOnce.done=true;
  if(poster) poster.style.backgroundImage="url('assets/hero-poster.jpg')";
  var img=new Image();
  img.onload=startBlobFetch; img.onerror=startBlobFetch;
  img.src='assets/hero-poster.jpg';
  setTimeout(startBlobFetch, 4000);
}
async function loadHeroBlob(){
  var ctrl=new AbortController();
  var watchdog=setTimeout(function(){ ctrl.abort(); }, 20000);
  var res=await fetch(VIDEO_URL,{priority:'low',signal:ctrl.signal});
  var total=Number(res.headers.get('Content-Length'))||VIDEO_BYTES;
  var reader=res.body.getReader(), chunks=[], got=0, lastRing=0;
  for(;;){
    var r=await reader.read();
    if(r.done) break;
    clearTimeout(watchdog);
    watchdog=setTimeout(function(){ ctrl.abort(); }, 20000);
    chunks.push(r.value); got+=r.value.length;
    var frac=Math.min(1,got/total), now=performance.now();
    if(now-lastRing>100||frac===1){
      lastRing=now;
      if(ring) ring.style.setProperty('--ld', Math.round(126*(1-frac)));
    }
  }
  clearTimeout(watchdog);
  if(ring) ring.style.setProperty('--ld',0);
  vid.src=URL.createObjectURL(new Blob(chunks,{type:'video/mp4'}));
  vid.load();
  vid.addEventListener('canplay', function(){
    videoReady=true;
    stage.classList.add('video-ready');
    requestSeek(videoTime(heroProgress()));
    primeFilm();
  },{once:true});
}
function failVideo(){
  stage.classList.add('video-failed');   /* the poster carries the whole sequence */
}

/* ------------------------------ captions and readouts ------------------------------ */
var loadK=0, loadStart=0, litCount=0;
function updateCaptions(p){
  for(var i=0;i<bands.length;i++){
    var b=bands[i], a=b.a, bb=b.b, f=Math.min(0.02,(bb-a)/3);
    var inE=(i===0)?1:smoothstep(p,a,a+f);
    var outE=(i===bands.length-1)?0:smoothstep(p,bb-f,bb);
    var op=inE*(1-outE);
    if(Math.abs(op-b.op)>0.004){ b.el.style.opacity=op.toFixed(3); b.op=op; }
    var ramp=Math.min(0.025,(bb-a)*0.35);
    var k=clampN((p-a)/ramp,0,1);
    if(i===0) k=Math.max(k, loadK);
    if(Math.abs(k-b.k)>0.008){
      b.el.style.setProperty('--k',k.toFixed(3));
      if(i===bands.length-1){
        b.el.style.setProperty('--ks2', clampN((k-0.5)*2.6,0,1).toFixed(3));
        b.el.style.setProperty('--ks3', clampN((k-0.68)*3.2,0,1).toFixed(3));
      }
      b.k=k;
    }
    /* a band that stages its own handover gets progress across its whole span,
       not just the entry ramp, so the CSS can time the pieces against each other */
    if(b.sub){
      var kb=clampN((p-a)/(bb-a),0,1);
      if(Math.abs(kb-b.kb)>0.004){ b.el.style.setProperty('--kb',kb.toFixed(3)); b.kb=kb; }
    }
  }
  /* the markers bloom only once the film has actually lit the country */
  var n=0;
  for(var m=0;m<markEls.length;m++){
    var t0=0.620+m*0.0109;
    var on=p>t0;
    if(on) n++;
    if(markEls[m].__on!==on){ markEls[m].classList.toggle('on',on); markEls[m].__on=on; }
  }
  litCount=n;
  if(marks){
    var mo=smoothstep(p,0.60,0.645);
    if(Math.abs(mo-(marks.__o||0))>0.02){ marks.style.opacity=mo.toFixed(2); marks.__o=mo; }
  }

  var sites=Math.round(TOTAL_SITES*clampN((p-0.52)/0.16,0,1));
  if(hudN && hudN.__n!==sites){ hudN.textContent=sites; hudN.__n=sites; }
  var hudOp=smoothstep(p,0.50,0.58);
  if(hudEl && Math.abs(hudOp-(hudEl.__o||0))>0.02){
    hudEl.style.setProperty('--hudop',hudOp.toFixed(2));
    if(chip) chip.style.setProperty('--hudop',hudOp.toFixed(2));
    hudEl.__o=hudOp;
  }
  var cue=d.querySelector('.cue');
  if(cue){ var co=1-smoothstep(p,0.06,0.16);
    if(Math.abs(co-(cue.__o===undefined?1:cue.__o))>0.02){ cue.style.setProperty('--cueop',co.toFixed(2)); cue.__o=co; } }
  var txt = n>0 ? (n+(LANG==='ms'?' negeri menyala':' states lit')) : 'Malaysia';
  if(chip && chip.__t!==txt){ chip.textContent=txt; chip.__t=txt; }
}

/* ------------------------------ drive ------------------------------ */
var target=0, shown=0, rafId=null, lastTick=0, heroOn=true, scrubOn=false;
function tick(now){
  var dt=Math.min(100, now-(lastTick||now)); lastTick=now;
  shown += (target-shown)*(1-Math.pow(1-0.17, dt/16.667));
  var settled=Math.abs(target-shown)<0.0004;
  if(settled) shown=target;
  if(loadK<1 && loadStart) loadK=clampN((now-loadStart)/900,0,1);
  applyLayout(shown);
  if(videoReady) driveFilm(videoTime(shown));
  updateCaptions(shown);
  /* the film now rolls under its own steam, so the loop may only rest once the
     film has arrived as well, or it would run on with nobody minding the gap */
  if(settled && loadK>=1 && filmSettled){ rafId=null; lastTick=0; }
  else rafId=requestAnimationFrame(tick);
}
function onScroll(){
  target=heroProgress();
  if(rafId===null && heroOn && scrubOn){ lastTick=0; rafId=requestAnimationFrame(tick); }
}

/* Only two ways out now: a screen too short to hold the sequence at all, and a
   visitor who asked for less motion. These strings stay character-for-character
   identical to the CSS block that hides the film. */
var GATES=[
  '(orientation: landscape) and (pointer: coarse) and (max-height: 480px)',
  '(prefers-reduced-motion: reduce)'
];
var MQLS=GATES.map(function(q){ return matchMedia(q); });
function enableScrub(){
  if(scrubOn) return; scrubOn=true;
  buildMarks(); applyLayout(0);
  initHeroOnce();
  if(!loadStart) loadStart=performance.now();
  window.addEventListener('scroll', onScroll, {passive:true});
  bands.forEach(function(b){ b.op=-1; b.k=-1; b.kb=-1; });
  target=heroProgress(); shown=target; lastTick=0;
  if(rafId===null) rafId=requestAnimationFrame(tick);
}
function disableScrub(){
  if(!scrubOn) return; scrubOn=false;
  window.removeEventListener('scroll', onScroll);
  if(rafId!==null){ cancelAnimationFrame(rafId); rafId=null; }
  holdFilm();
}
function applyHeroMode(){
  if(MQLS.some(function(m){ return m.matches; })) disableScrub(); else enableScrub();
}
MQLS.forEach(function(m){ m.addEventListener('change', applyHeroMode); });

new IntersectionObserver(function(es){
  heroOn=es[0].isIntersecting;
  if(!heroOn){ holdFilm(); return; }
  if(scrubOn && rafId===null){ lastTick=0; rafId=requestAnimationFrame(tick); }
},{rootMargin:'120px'}).observe(stage);

window.addEventListener('resize', function(){
  if(scrubOn){ marks.__W=-1; applyLayout(shown); target=heroProgress(); shown=target;
    applyLayout(shown); updateCaptions(shown); }
});
window.onTabVisible=function(){
  if(scrubOn && heroOn && rafId===null){ lastTick=0; rafId=requestAnimationFrame(tick); }
};
window.onLangChange=function(){
  splitAll();
  bands.forEach(function(b){ b.op=-1; b.k=-1; b.kb=-1; });
  if(scrubOn) updateCaptions(shown);
};
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', function(e){
  if(e.matches) disableScrub(); else applyHeroMode();
});

splitAll();
applyHeroMode();
})();
