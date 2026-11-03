/* Farmer training, in their own words (voices/voices.py writes the markup).
   The figure counts up once, the first time it comes into view, while the
   photograph behind it settles and the rule under it draws. The page already
   says 5,000 without this script: the figure is only set back to 0 while it is
   still off screen, and with reduced motion it is never touched. Screen readers
   are given the whole sentence once, in the heading's hidden copy, so they never
   hear the count. */
(function(){
  var sec=document.getElementById('voices');
  if(!sec) return;
  var num=sec.querySelector('.vc-num');
  var to=num ? +num.getAttribute('data-to') : 0;
  function on(){ sec.classList.add('vc-on'); }
  function fmt(v){ return v.toLocaleString('en-US'); }

  if(!num || !to || !('IntersectionObserver' in window) ||
     matchMedia('(prefers-reduced-motion: reduce)').matches){ on(); return; }

  /* already on screen (a reload part way down, or a link to #voices): leave it be */
  var r=num.getBoundingClientRect();
  if(r.top<innerHeight && r.bottom>0){ on(); return; }

  num.textContent=fmt(0);
  var io=new IntersectionObserver(function(es){
    for(var i=0;i<es.length;i++){
      if(!es[i].isIntersecting) continue;
      io.disconnect(); on(); run(); return;
    }
  },{threshold:0.35});
  io.observe(num);

  function run(){
    var t0=performance.now(), D=2400, last=-1;
    (function step(now){
      var t=Math.min(1,(now-t0)/D), k=1-Math.pow(1-t,3.4);
      var v=t<1 ? Math.round(to*k) : to;
      if(v!==last){ num.textContent=fmt(v); last=v; }
      if(t<1) requestAnimationFrame(step);
    })(t0);
  }
})();
