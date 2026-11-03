/* gd.js: the Agro-IoT Garden Site page (sol-garden.html) only.
   The four loop steps (with Play/Pause for the schematic), the nine part hotspots, the
   page menu, the WhatsApp enquiry, the phone enquiry button, the optional hero clip and
   the language hooks. Plain vanilla JS, no build step. Loaded after site.js and
   farm-pulse.js. Nothing here fetches data or controls equipment: the schematic is an
   explanation, not a garden interface. */
(function(){
'use strict';
var d=document, body=d.body;
if(!body || !body.classList.contains('gd')) return;
function $(s,c){ return (c||d).querySelector(s); }
function $$(s,c){ return [].slice.call((c||d).querySelectorAll(s)); }
var reduce=matchMedia('(prefers-reduced-motion: reduce)');
function lang(){ return window.LANG==='ms' ? 'ms' : 'en'; }
function smooth(){ return reduce.matches ? 'auto' : 'smooth'; }

/* ------------------------------ the flow steps ------------------------------
   Choosing a step sets data-step on the schematic; the stylesheet brings the parts of
   that step forward and fades the rest. */
var flowSec=$('#how'), panel=$('#loop-panel'), playBtn=$('#loop-play');
var stepButtons=panel ? $$('.gd-steps button', panel) : [];
function steps(){ return stepButtons.map(function(b){ return b.getAttribute('data-step'); }); }
function setStep(step){
  if(!panel) return;
  var fig=$('.gd-loop', panel);
  if(fig) fig.setAttribute('data-step', step);
  stepButtons.forEach(function(b){
    if(b.getAttribute('data-step')===step) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
  });
  $$('.gd-say p', panel).forEach(function(p){ p.classList.toggle('on', p.getAttribute('data-step')===step); });
  panel.__step=step;
  var btn=$('.gd-steps button[data-step="'+step+'"]', panel), list=btn && btn.closest('.gd-steps');
  if(list && list.scrollWidth > list.clientWidth + 1){
    var li=btn.parentNode, l=li.offsetLeft - list.offsetLeft, r=l + li.offsetWidth;
    if(l < list.scrollLeft || r > list.scrollLeft + list.clientWidth) list.scrollTo({left:Math.max(0, l - 16), behavior:smooth()});
  }
}
stepButtons.forEach(function(b, i){
  b.addEventListener('click', function(){ stopPlay(); setStep(b.getAttribute('data-step')); });
  b.addEventListener('keydown', function(e){
    var j=null;
    if(e.key==='ArrowRight') j=Math.min(i+1, stepButtons.length-1);
    else if(e.key==='ArrowLeft') j=Math.max(i-1, 0);
    if(j===null || j===i) return;
    e.preventDefault(); stopPlay();
    stepButtons[j].focus();
    setStep(stepButtons[j].getAttribute('data-step'));
  });
});

/* Play steps through the schematic on its own. It explains; it controls nothing. */
var timer=0, playing=false;
function tick(){
  var s=steps(), i=s.indexOf(panel.__step);
  setStep(s[(i+1) % s.length]);
}
function startPlay(){
  if(playing || !playBtn) return;
  playing=true;
  playBtn.setAttribute('aria-pressed','true');
  $$('.gd-say').forEach(function(x){ x.setAttribute('aria-live','off'); });
  timer=setInterval(tick, 4600);
}
function stopPlay(){
  if(!playing) return;
  playing=false; clearInterval(timer);
  playBtn.setAttribute('aria-pressed','false');
  $$('.gd-say').forEach(function(x){ x.setAttribute('aria-live','polite'); });
}
if(playBtn) playBtn.addEventListener('click', function(){ if(playing) stopPlay(); else startPlay(); });
d.addEventListener('visibilitychange', function(){ if(d.hidden) stopPlay(); });
if(flowSec && 'IntersectionObserver' in window){
  new IntersectionObserver(function(es){
    var vis=es[0].isIntersecting;
    flowSec.classList.toggle('play', vis);
    if(!vis) stopPlay();
  }, {rootMargin:'60px 0px'}).observe(flowSec);
}
if(stepButtons.length) setStep(stepButtons[0].getAttribute('data-step'));

/* ------------------------------ the nine part hotspots ------------------------------ */
var art=$('.gd-parts-art'), detail=$('#parts-detail');
var spots=$$('.gd-hs', art || d), items=detail ? $$('.gd-part-item', detail) : [], hint=$('.gd-parts-hint', detail || d);
function showPart(part){
  if(art){ if(part) art.setAttribute('data-part', part); else art.removeAttribute('data-part'); }
  spots.forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-part')===part ? 'true' : 'false'); });
  items.forEach(function(x){ x.hidden = x.getAttribute('data-part')!==part; });
  if(hint) hint.hidden = !!part;
}
spots.forEach(function(b){
  b.addEventListener('click', function(){
    var part=b.getAttribute('data-part');
    showPart(b.getAttribute('aria-pressed')==='true' ? null : part);
  });
});
showPart(null);

/* ------------------------------ enquiry ------------------------------
   No form backend exists, so nothing is submitted here: the answers become a
   WhatsApp message the visitor reads, and sends, themselves. */
var form=$('#enq-form'), waLink=$('#enq-wa'), bookLink=$('#enq-book');
var WA='https://wa.me/60102110447?text=';
var OPEN={
  en:{discuss:'Hi JP Global, I would like to plan an Agro-IoT Garden Site.',
      book:'Hi JP Global, I would like to book a site assessment for the Agro-IoT Garden Site.'},
  ms:{discuss:'Hai JP Global, saya ingin merancang Laman Kebun Agro IoT.',
      book:'Hai JP Global, saya ingin menempah penilaian tapak untuk Laman Kebun Agro IoT.'}
};
function answers(){
  var out=[];
  if(!form) return out;
  $$('.gd-field', form).forEach(function(f){
    var lab=$('label', f), el=$('input,select', f), v='';
    if(!lab || !el) return;
    if(el.tagName==='SELECT'){ if(el.value) v=el.options[el.selectedIndex].textContent; }
    else v=el.value;
    v=v.replace(/\s+/g, ' ').trim().slice(0, 160);
    if(v) out.push(lab.textContent.trim() + ': ' + v);
  });
  return out;
}
function message(kind){ return WA + encodeURIComponent([OPEN[lang()][kind]].concat(answers()).join('\n')); }
function relink(){
  if(waLink) waLink.href=message('discuss');
  if(bookLink) bookLink.href=message('book');
}
if(form){
  form.addEventListener('input', relink);
  form.addEventListener('change', relink);
  form.addEventListener('submit', function(e){
    e.preventDefault(); relink();
    window.open(waLink.href, '_blank', 'noopener');
  });
}

/* ------------------------------ phone enquiry button ------------------------------ */
var flt=$('#gd-float');
if(flt && 'IntersectionObserver' in window){
  var heroEl=$('#hero'), pastHero=false, upward=false, lastY=scrollY, quiet=[], idle=0;
  var sync=function(){ flt.classList.toggle('on', pastHero && upward && quiet.length===0); };
  var rest=function(){ clearTimeout(idle); idle=setTimeout(function(){ upward=false; sync(); }, 3000); };
  var fio=new IntersectionObserver(function(es){
    es.forEach(function(e){
      if(e.target===heroEl){ pastHero=!e.isIntersecting; return; }
      var at=quiet.indexOf(e.target);
      if(e.isIntersecting){ if(at<0) quiet.push(e.target); }
      else if(at>-1) quiet.splice(at, 1);
    });
    sync();
  });
  if(heroEl) fio.observe(heroEl);
  [$('#enquire'), $('#jp-farm-pulse .fp-shell'), d.querySelector('footer')].forEach(function(el){ if(el) fio.observe(el); });
  addEventListener('scroll', function(){
    var y=scrollY;
    if(y < lastY - 8){ upward=true; lastY=y; sync(); rest(); }
    else if(y > lastY + 8){ upward=false; lastY=y; sync(); }
  }, {passive:true});
}

/* ------------------------------ optional hero clip ------------------------------
   Empty by default. Set data-video (and optionally data-video-sm for phones) on
   .gd-hero-media to a short muted clip: it plays over the photograph, which stays as
   its poster and fallback, with a pause button, and only when motion is welcome. */
var media=$('.gd-hero-media'), vLabel=null;
(function(){
  if(!media) return;
  var src=media.getAttribute('data-video'), srcSm=media.getAttribute('data-video-sm');
  if(!src && !srcSm) return;
  var conn=navigator.connection;
  if(reduce.matches || (conn && conn.saveData)) return;
  var small=matchMedia('(max-width: 900px)').matches, file=(small && srcSm) ? srcSm : (src || srcSm);
  var img=$('img', media), v=d.createElement('video'), btn=d.createElement('button');
  v.muted=true; v.loop=true; v.playsInline=true; v.preload='auto';
  v.setAttribute('playsinline',''); v.setAttribute('muted',''); v.setAttribute('aria-hidden','true'); v.tabIndex=-1;
  if(img) v.poster=img.currentSrc || img.src;
  btn.type='button'; btn.className='gd-vbtn'; btn.setAttribute('aria-pressed','true');
  btn.innerHTML='<svg class="i-pa" aria-hidden="true"><use href="#i-pause"/></svg><svg class="i-pl" aria-hidden="true"><use href="#i-play"/></svg>';
  vLabel=function(){
    var on=btn.getAttribute('aria-pressed')==='true', ms=lang()==='ms';
    btn.setAttribute('aria-label', on ? (ms ? 'Jeda video latar' : 'Pause background video') : (ms ? 'Mainkan video latar' : 'Play background video'));
  };
  v.addEventListener('error', function(){ v.remove(); btn.remove(); vLabel=null; });
  btn.addEventListener('click', function(){
    if(v.paused){ v.play(); btn.setAttribute('aria-pressed','true'); }
    else { v.pause(); btn.setAttribute('aria-pressed','false'); }
    vLabel();
  });
  v.src=file;
  media.insertBefore(v, $('figcaption', media));
  media.appendChild(btn);
  vLabel();
  var p=v.play();
  if(p && p.catch) p.catch(function(){ btn.setAttribute('aria-pressed','false'); if(vLabel) vLabel(); });
  if('IntersectionObserver' in window){
    new IntersectionObserver(function(es){
      if(!es[0].isIntersecting) v.pause();
      else if(btn.getAttribute('aria-pressed')==='true'){ var q=v.play(); if(q && q.catch) q.catch(function(){}); }
    }).observe(media);
  }
})();

/* ------------------------------ language ------------------------------
   site.js swaps every [data-ms] element's text. This covers what it cannot:
   placeholders, labels, alt text, the WhatsApp message and the estimate. */
function relang(l){
  $$('[data-ms-ph]').forEach(function(el){
    if(el.__ph===undefined) el.__ph=el.getAttribute('placeholder');
    el.setAttribute('placeholder', l==='ms' ? el.getAttribute('data-ms-ph') : el.__ph);
  });
  $$('[data-ms-label]').forEach(function(el){
    if(el.__lb===undefined) el.__lb=el.getAttribute('aria-label');
    el.setAttribute('aria-label', l==='ms' ? el.getAttribute('data-ms-label') : el.__lb);
  });
  $$('[data-ms-alt]').forEach(function(el){
    if(el.__alt===undefined) el.__alt=el.getAttribute('alt');
    el.setAttribute('alt', l==='ms' ? el.getAttribute('data-ms-alt') : el.__alt);
  });
  if(vLabel) vLabel();
  relink();
}
var prevLang=window.onLangChange;
window.onLangChange=function(l){
  if(typeof prevLang==='function') prevLang(l);
  relang(l);
};
relang(lang());
})();
