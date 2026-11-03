/* ==========================================================================
   The home page, between its approved chapters.

   Recognition     six chapters on one pinned stage
   From the field  photographs on three depth planes
   Talk to us      the thread that becomes the contact band

   The hero film, the drop film and the two turntables keep their own drivers
   and are not touched. Requires site.js and scenes.js.
   ========================================================================== */
(function(){
'use strict';
var S=window.JPScenes;
if(!S) return;
var d=document, W=window, clamp=S.clamp, ss=S.ss, lerp=S.lerp, set=S.set, px=S.px, CALM=S.CALM, deskQ=S.deskQ, onMQ=S.onMQ;

/* ==========================================================================
   06  Recognition
   The bridge darkens the page as one orange line draws down the middle; the
   line moves to the left edge and becomes the progress rail; then each
   milestone takes the stage in turn and leaves as a tile in the archive tray.
   Below the desktop breakpoint the chapters are ordinary blocks in a column,
   with a little depth on each photograph as it passes.
   ========================================================================== */
(function(){
  var sec=d.getElementById('recognition');
  if(!sec) return;
  /* the stacked version opens on a light-to-dark wash, so the bar only turns
     light once the dark has actually reached it */
  function skip(){
    var flat=CALM || !deskQ.matches;
    sec.setAttribute('data-cine-skip', flat ? 200 : 0);
    if(flat) sec.setAttribute('data-cine-flat',''); else sec.removeAttribute('data-cine-flat');
  }
  skip(); W.addEventListener('resize',skip); onMQ(deskQ,skip);
  if(CALM) return;
  var chs=[].slice.call(sec.querySelectorAll('.rc-ch'));
  var dots=[].slice.call(sec.querySelectorAll('.rc-rail li'));
  var tiles=[].slice.call(sec.querySelectorAll('.rc-tile'));
  var cnt=sec.querySelector('.rc-count b');
  var N=chs.length, C0=0.17, C1=0.935, SL=(C1-C0)/N, lastIdx=-1, fin=false;

  function desk(p){
    set(sec,'--ln',ss(p,0,0.07));
    set(sec,'--hd',ss(p,0.025,0.075)*(1-ss(p,0.125,0.16))); set(sec,'--hu',ss(p,0.125,0.165));
    set(sec,'--rl',ss(p,0.14,0.18));
    set(sec,'--rp',clamp((p-C0)/(C1-C0),0,1));
    var idx=clamp(Math.floor((p-C0)/SL),0,N-1), best=-1, bestV=0, i;
    for(i=0;i<N;i++){
      var l=(p-(C0+i*SL))/SL;
      var inn=i===0 ? ss(p,0.155,0.205) : ss(l,-0.2,0.14);
      var out=i===N-1 ? ss(p,0.945,0.985) : ss(l,0.8,1.08);
      var ch=chs[i];
      set(ch,'--in',inn); set(ch,'--out',out); set(ch,'--tr',clamp(l,-0.2,1.1));
      var vis=inn>0.002 && out<0.998, v=inn*(1-out);
      if(ch.__v!==vis){ ch.classList.toggle('on',vis); ch.__v=vis; }
      if(v>bestV){ bestV=v; best=i; }
      if(tiles[i]) set(tiles[i],'--t', inn);
    }
    for(i=0;i<N;i++){
      var a=(i===best && bestV>0.6);
      if(chs[i].__a!==a){ chs[i].classList.toggle('act',a); chs[i].__a=a; }
      /* the tile of the chapter on stage is marked, so the tray reads as where you are */
      var c=(i===best);
      if(tiles[i] && tiles[i].__c!==c){ tiles[i].classList.toggle('cur',c); tiles[i].__c=c; }
    }
    if(idx!==lastIdx){
      dots.forEach(function(dt,k){ dt.classList.toggle('on',k<=idx); });
      if(cnt) cnt.textContent=(idx<9?'0':'')+(idx+1);   /* 01 to 09, then 10 */
      lastIdx=idx;
    }
    set(sec,'--end',ss(p,0.955,0.995));
    var f=p>0.97; if(f!==fin){ sec.classList.toggle('fin',f); fin=f; }
  }
  function flow(){
    var vh=W.innerHeight, r=sec.getBoundingClientRect();
    set(sec,'--rp',clamp((vh*0.62-r.top)/Math.max(1,r.height-vh*0.5),0,1));
    for(var i=0;i<N;i++){
      var rr=chs[i].getBoundingClientRect();
      set(chs[i],'--py',clamp((rr.top+rr.height*0.5-vh*0.5)/vh,-1.4,1.4));
    }
  }
  /* the bridge: while the section rises into view the light goes down, so the
     page is already dark by the time the stage takes hold */
  S.add(sec,{pin:false, lead:1, run:function(q){
    var dk=deskQ.matches;
    set(sec,'--bf', dk ? ss(q,0.2,0.62) : 1); set(sec,'--br', dk ? ss(q,0.45,0.97) : 1);
  }});
  S.add(sec,{pin:true, smooth:0.18, run:function(p){ if(deskQ.matches) desk(p); else flow(); }});
})();

/* ==========================================================================
   07  From the field: three depth planes crossing at three speeds
   ========================================================================== */
(function(){
  var sec=d.getElementById('field');
  if(!sec) return;
  function flat(){ if(CALM || !deskQ.matches) sec.setAttribute('data-cine-flat',''); else sec.removeAttribute('data-cine-flat'); }
  flat(); W.addEventListener('resize',flat); onMQ(deskQ,flat);
  if(CALM) return;
  S.add(sec,{pin:true, smooth:0.14, run:function(p){ if(deskQ.matches) set(sec,'--fp',p); }});
})();

/* ==========================================================================
   08  Talk to us: the thread comes down, pulses once, and the band rises
   ========================================================================== */
(function(){
  var sec=d.getElementById('talk');
  if(!sec || CALM) return;
  sec.classList.add('tk-live');
  S.add(sec,{pin:false, lead:0.95, run:function(q){ set(sec,'--tk',q); }});
})();

})();
