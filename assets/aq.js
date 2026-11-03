/* aq.js: the Aquaculture & Fish Farm page (sol-aquaculture.html) only.
   The five pond steps (with Play/Pause for the schematic), the control dashboard's tabs
   and switches, the WhatsApp enquiry, the phone enquiry button, the
   optional hero clip and the language hooks. Plain vanilla JS, no build step. Loaded
   after site.js and farm-pulse.js. Nothing here fetches data or controls equipment: the
   schematic explains the pond and the dashboard is a preview of the product's own
   interface, not a connection to one. */
(function(){
'use strict';
var d=document, body=d.body;
if(!body || !body.classList.contains('aq')) return;
function $(s,c){ return (c||d).querySelector(s); }
function $$(s,c){ return [].slice.call((c||d).querySelectorAll(s)); }
var reduce=matchMedia('(prefers-reduced-motion: reduce)');
function lang(){ return window.LANG==='ms' ? 'ms' : 'en'; }
function smooth(){ return reduce.matches ? 'auto' : 'smooth'; }

/* ------------------------------ the pond steps ------------------------------
   Choosing a step sets data-step on the schematic; the stylesheet brings the parts of
   that step forward and fades the rest. */
var pondSec=$('#pond'), panel=$('#pond-panel'), playBtn=$('#pond-play');
var stepButtons=panel ? $$('.aq-steps button', panel) : [];
function steps(){ return stepButtons.map(function(b){ return b.getAttribute('data-step'); }); }
function setStep(step){
  if(!panel) return;
  var fig=$('.aq-pond', panel);
  if(fig) fig.setAttribute('data-step', step);
  stepButtons.forEach(function(b){
    if(b.getAttribute('data-step')===step) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
  });
  $$('.aq-say p', panel).forEach(function(p){ p.classList.toggle('on', p.getAttribute('data-step')===step); });
  panel.__step=step;
  var btn=$('.aq-steps button[data-step="'+step+'"]', panel), list=btn && btn.closest('.aq-steps');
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
  $$('.aq-say').forEach(function(x){ x.setAttribute('aria-live','off'); });
  timer=setInterval(tick, 4600);
}
function stopPlay(){
  if(!playing) return;
  playing=false; clearInterval(timer);
  playBtn.setAttribute('aria-pressed','false');
  $$('.aq-say').forEach(function(x){ x.setAttribute('aria-live','polite'); });
}
if(playBtn) playBtn.addEventListener('click', function(){ if(playing) stopPlay(); else startPlay(); });
d.addEventListener('visibilitychange', function(){ if(d.hidden) stopPlay(); });
if(pondSec && 'IntersectionObserver' in window){
  new IntersectionObserver(function(es){
    var vis=es[0].isIntersecting;
    pondSec.classList.toggle('play', vis);
    if(!vis) stopPlay();
  }, {rootMargin:'60px 0px'}).observe(pondSec);
}
if(stepButtons.length) setStep(stepButtons[0].getAttribute('data-step'));

/* ------------------------------ the dashboard ------------------------------
   Tabs with the usual keyboard behaviour, and six switches that change only what is
   drawn on this page. No command leaves the browser, and the announcement says so. */
var tabs=$$('.aq-tabs [role="tab"]'), tabPanels=tabs.map(function(t){ return d.getElementById(t.getAttribute('aria-controls')); });
function showTab(i, focus){
  tabs.forEach(function(t, j){
    var on=j===i;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
    if(tabPanels[j]) tabPanels[j].classList.toggle('on', on);
  });
  if(focus && tabs[i]) tabs[i].focus();
}
tabs.forEach(function(t, i){
  t.addEventListener('click', function(){ showTab(i); });
  t.addEventListener('keydown', function(e){
    var j=null, last=tabs.length-1;
    if(e.key==='ArrowRight') j=i===last ? 0 : i+1;
    else if(e.key==='ArrowLeft') j=i===0 ? last : i-1;
    else if(e.key==='Home') j=0;
    else if(e.key==='End') j=last;
    if(j===null) return;
    e.preventDefault();
    showTab(j, true);
  });
});
if(tabs.length) showTab(0);

/* the switches: a preview of the product's manual-control page */
var SWITCH={
  en:{on:'{name} switched on in this preview. No command was sent to equipment.',
      off:'{name} switched off in this preview. No command was sent to equipment.',
      idle:'Preview mode. These switches do not operate real equipment.'},
  ms:{on:'{name} dihidupkan dalam pratonton ini. Tiada arahan dihantar kepada peralatan.',
      off:'{name} dimatikan dalam pratonton ini. Tiada arahan dihantar kepada peralatan.',
      idle:'Mod pratonton. Suis ini tidak mengendalikan peralatan sebenar.'}
};
var toggles=$$('.aq-toggle'), say=$('#sw-say'), lastSw=null;
function swName(b){
  var el=$('.aq-toggle-n', b);
  if(!el) return '';
  return (lang()==='ms' && el.getAttribute('data-ms')) ? el.getAttribute('data-ms') : (el.__en || el.textContent).trim();
}
function swSay(){
  if(!say) return;
  var t=SWITCH[lang()];
  if(!lastSw){ say.textContent=t.idle; return; }
  var on=lastSw.getAttribute('aria-pressed')==='true';
  say.textContent=(on ? t.on : t.off).replace('{name}', swName(lastSw));
}
toggles.forEach(function(b){
  var n=$('.aq-toggle-n', b);
  if(n) n.__en=n.textContent.trim();
  b.addEventListener('click', function(){
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed')==='true' ? 'false' : 'true');
    lastSw=b;
    swSay();
  });
});
swSay();

/* ------------------------------ enquiry ------------------------------
   No form backend exists, so nothing is submitted here: the answers become a
   WhatsApp message the visitor reads, and sends, themselves. */
var form=$('#enq-form'), waLink=$('#enq-wa'), bookLink=$('#enq-book');
var WA='https://wa.me/60102110447?text=';
var OPEN={
  en:{discuss:'Hi JP Global, I would like to plan an aquaculture monitoring system.',
      book:'Hi JP Global, I would like to book a site visit for an aquaculture monitoring system.'},
  ms:{discuss:'Hai JP Global, saya ingin merancang sistem pemantauan akuakultur.',
      book:'Hai JP Global, saya ingin menempah lawatan tapak untuk sistem pemantauan akuakultur.'}
};
function answers(){
  var out=[];
  if(!form) return out;
  $$('.aq-field', form).forEach(function(f){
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
var flt=$('#aq-float');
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
   .aq-hero-media to a short muted clip: it plays over the photograph, which stays as
   its poster and fallback, with a pause button, and only when motion is welcome. */
var media=$('.aq-hero-media'), vLabel=null;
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
  btn.type='button'; btn.className='aq-vbtn'; btn.setAttribute('aria-pressed','true');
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
   placeholders, labels, alt text, the WhatsApp message and the switch announcement. */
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
  swSay();
  relink();
}
var prevLang=window.onLangChange;
window.onLangChange=function(l){
  if(typeof prevLang==='function') prevLang(l);
  relang(l);
};
relang(lang());

})();
