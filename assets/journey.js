/* ==========================================================================
   From plant to decision: the 3D system film on the home page.

   One thirty second film in six five second chapters, scrubbed by the
   scrollbar, with the six buttons under it jumping straight to a chapter. The
   film carries its own words, so wherever the frame is cut down to its drawing,
   on a phone and on a desktop screen, the same lines are set in the page
   instead. With reduced motion it stops being a stage: the film holds on the
   sensor chapter, the buttons step between stills, and the story is written
   out underneath.

   This is the approved Emerald section's own driver, written out in the same
   plain style as the rest of the site. The one real change is where the film
   comes from. The supplied page carried it inline as base64, which would have
   put ten megabytes into index.html on every visit; here it is an ordinary file
   that caches like the other films. It is still fetched whole into memory
   before it plays, so seeking behaves exactly as it did.

   On a desktop screen the section no longer shows the frame letterboxed. The
   words are set in the page and the film is cut down to its drawing, scaled to
   fill the height beside them; place() works out that frame. See journey.css.
   ========================================================================== */
(function(){
'use strict';
var d=document, W=window;
var calm=matchMedia('(prefers-reduced-motion: reduce)');
var deskQ=matchMedia('(min-width: 701px)'), tallQ=matchMedia('(max-aspect-ratio: 4/5)');
/* Where the drawing sits in the 1920 by 1080 frame, as fractions of it, measured
   off the film itself. Every chapter's drawing falls inside this box, and the
   film's own lettering, top labels and progress bar all fall outside it. */
var ART={x0:0.517, x1:0.879, y0:0.096, y1:0.845};
function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
function onMQ(q,fn){ if(q.addEventListener) q.addEventListener('change',fn); else if(q.addListener) q.addListener(fn); }

[].slice.call(d.querySelectorAll('.jpv')).forEach(function(section){
  var video=section.querySelector('video');
  if(!video) return;
  var nav=[].slice.call(section.querySelectorAll('.jpv-nav button'));
  var articles=[].slice.call(section.querySelectorAll('.jpv-copy article'));
  var status=section.querySelector('.jpv-status');
  var pin=section.querySelector('.jpv-pin'), bar=section.querySelector('.jpv-nav'), copy=section.querySelector('.jpv-copy');
  var countBox=section.querySelector('.jpv-count'), count=countBox && countBox.querySelector('b');
  var ready=false, visible=false, started=false, first=true, target=0, raf=0, active=-1, fill='';

  section.classList.add('is-ready');
  video.muted=true;

  /* Over the pinned film the bar goes dark and tucks away, as it does over the
     other films. Laid out as ordinary page instead, the section takes the dark
     bar, so the words never slide under clear links. */
  function flat(){
    if(calm.matches || !section.classList.contains('is-ready')) section.setAttribute('data-cine-flat','');
    else section.removeAttribute('data-cine-flat');
  }
  function mode(){
    section.classList.toggle('is-calm',calm.matches);
    flat(); place(); video.pause(); read();
  }
  /* The drawing is scaled to the largest size that fits beside the words and
     above the chapter bar, or under the words on a tall screen. Across, it sits
     a little nearer the words than the far edge, so a very wide screen does not
     open a gap between them; the frame's faded edges and the glow drawn behind
     it cover whatever it does not reach. */
  function place(){
    if(!deskQ.matches || calm.matches) return;
    var w=pin.clientWidth, h=pin.clientHeight;
    if(!w || !h) return;
    var nav=bar.offsetHeight, edge=bar.offsetLeft, L, R, T, B, lean;
    if(tallQ.matches){
      L=edge; R=w-edge; T=copy.offsetTop+copy.offsetHeight+h*0.03;
      B=h-nav-h*0.02-(countBox ? countBox.offsetHeight+h*0.03 : 0); lean=0.5;
    } else {
      L=copy.offsetLeft+copy.offsetWidth+w*0.02; R=w-edge*0.5; T=h*0.02; B=h-nav-h*0.02; lean=0.42;
    }
    var aw=1920*(ART.x1-ART.x0), ah=1080*(ART.y1-ART.y0);
    var s=Math.max(0.1, Math.min((R-L)/aw, (B-T)/ah));
    var fw=1920*s, fh=1080*s;
    var fx=L+(R-L-aw*s)*lean-fw*ART.x0, fy=(T+B)/2-fh*(ART.y0+ART.y1)/2;
    var st=section.style, px=function(v){ return v.toFixed(1)+'px'; };
    st.setProperty('--fw',px(fw)); st.setProperty('--fx',px(fx)); st.setProperty('--fy',px(fy));
    st.setProperty('--gcx',px(fx+fw*0.70)); st.setProperty('--gcy',px(fy+fh*0.42));
    st.setProperty('--grw',px(fw*0.5)); st.setProperty('--grh',px(fh*0.6));
    st.setProperty('--navh',nav+'px');
  }
  function update(t){
    var idx=clamp(Math.floor(t/5),0,5);
    /* how far through its five seconds the chapter is, for the bar's fill */
    var f=clamp(t/5-idx,0,1).toFixed(3);
    if(f!==fill){ section.style.setProperty('--cp',f); fill=f; }
    if(idx===active) return;
    active=idx;
    section.setAttribute('data-chapter',idx);
    if(count) count.textContent='0'+(idx+1);
    nav.forEach(function(b,i){ if(i===idx) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current'); });
    articles.forEach(function(a,i){ a.classList.toggle('on',i===idx); a.setAttribute('aria-hidden',i===idx?'false':'true'); });
  }
  function seek(){
    raf=0;
    if(!ready || !visible || calm.matches || d.hidden) return;
    if(video.seeking) return;                    /* seeked asks again */
    /* A video shows its poster until it first seeks or plays. Arriving from
       above, the film is already at its first frame and there is nothing to
       seek to, so the first seek is made anyway: otherwise the poster, not the
       plant, would stand in the frame until the reader had scrolled into it. */
    if(first || Math.abs(target-video.currentTime)>0.045){ first=false; video.currentTime=target; }
    update(target);
  }
  function schedule(){ if(!raf) raf=requestAnimationFrame(seek); }
  function read(){
    if(calm.matches) return;
    var r=section.getBoundingClientRect();
    target=clamp(-r.top/Math.max(1,section.offsetHeight-W.innerHeight),0,1)*29.95;
    if(visible){ update(target); schedule(); }
  }
  /* the section falls back to its written version rather than an empty stage */
  function fail(){
    if(status){ status.textContent='This browser could not play the film.'; status.hidden=false; }
    section.classList.remove('is-ready');
    flat();
  }

  video.addEventListener('loadedmetadata',function(){
    ready=true;
    if(status) status.hidden=true;
    read();
    if(calm.matches){ video.currentTime=5.7; update(5.7); }
  });
  video.addEventListener('seeked',function(){ if(Math.abs(video.currentTime-target)>0.08) schedule(); });
  video.addEventListener('error',fail);

  nav.forEach(function(b,i){
    b.addEventListener('click',function(){
      video.pause();
      target=i*5+0.2;
      update(target);
      if(calm.matches){ if(ready) video.currentTime=target; }
      else{
        var top=W.scrollY+section.getBoundingClientRect().top+(section.offsetHeight-W.innerHeight)*(target/29.95);
        W.scrollTo({top:top,behavior:'instant'});
        schedule();
      }
    });
  });

  /* Fetched a few screens before it is reached, so while the hero and the drop
     are the films on screen they have the connection to themselves. */
  function load(){
    if(started) return;
    started=true;
    /* a phone shows the film cropped to its middle, so it is given the 1280x720 cut
       (data-src-sm, about half the bytes of the 1920x1080 one), as the hero and the
       drop already are */
    var src=(!deskQ.matches && video.getAttribute('data-src-sm')) || video.getAttribute('data-src');
    fetch(src)
      .then(function(r){ return r.ok ? r.blob() : Promise.reject(r.status); })
      .then(function(b){
        video.src=URL.createObjectURL(b.type==='video/mp4' ? b : new Blob([b],{type:'video/mp4'}));
      })
      .catch(fail);
  }
  var near=new IntersectionObserver(function(es){
    if(es[0].isIntersecting){ near.disconnect(); load(); }
  },{rootMargin:'300% 0px'});
  near.observe(section);

  new IntersectionObserver(function(es){
    visible=es[0].isIntersecting;
    if(visible){ read(); schedule(); }
    else{ video.pause(); cancelAnimationFrame(raf); raf=0; }
  },{threshold:0,rootMargin:'50px'}).observe(section);

  W.addEventListener('scroll',read,{passive:true});
  W.addEventListener('resize',function(){ place(); read(); });
  d.addEventListener('visibilitychange',function(){ if(d.hidden) video.pause(); else read(); });
  onMQ(calm,mode);
  onMQ(deskQ,function(){ place(); read(); });
  onMQ(tallQ,function(){ place(); read(); });
  /* the chapter bar's height and the words' size depend on the loaded type */
  if(d.fonts && d.fonts.ready) d.fonts.ready.then(place);
  /* the words change size with the language switch, and the drawing makes room */
  if('ResizeObserver' in W) { var ro=new ResizeObserver(function(){ place(); }); ro.observe(copy); ro.observe(bar); }
  mode();
  update(0);
});
})();
