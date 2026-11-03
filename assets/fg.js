/* fg.js: the Fertigation System page (sol-fertigation.html) only.
   The configuration tabs and flow steps (with Play/Pause for the schematic), the
   page menu, the WhatsApp enquiry, the phone enquiry button, the optional hero
   clip and the language hooks. Plain vanilla JS, no build step. Loaded after
   site.js and farm-pulse.js. Nothing here fetches data or controls equipment. */
(function(){
'use strict';
var d=document, body=d.body;
if(!body || !body.classList.contains('fg')) return;
function $(s,c){ return (c||d).querySelector(s); }
function $$(s,c){ return [].slice.call((c||d).querySelectorAll(s)); }
var reduce=matchMedia('(prefers-reduced-motion: reduce)');
function lang(){ return window.LANG==='ms' ? 'ms' : 'en'; }
function smooth(){ return reduce.matches ? 'auto' : 'smooth'; }

/* ------------------------------ configurations and steps ------------------------------
   Two tab panels, one per configuration. Each panel has a list of steps; choosing a
   step sets data-step on its schematic, and the stylesheet brings the parts of that
   step forward and fades the rest. */
var how=$('#how'), tabBox=$('#how-tabs'), tabs=tabBox ? $$('[role="tab"]', tabBox) : [],
    panels=$$('.fg-panel'), playBtn=$('#how-play'), current=null;
function panelFor(sys){ return panels.filter(function(p){ return p.getAttribute('data-sys')===sys; })[0]; }
function stepsOf(p){ return $$('.fg-steps button', p).map(function(b){ return b.getAttribute('data-step'); }); }
function setStep(panel, step){
  var fig=$('.fg-flow', panel);
  if(fig) fig.setAttribute('data-step', step);
  $$('.fg-steps button', panel).forEach(function(b){
    if(b.getAttribute('data-step')===step) b.setAttribute('aria-current','step'); else b.removeAttribute('aria-current');
  });
  $$('.fg-say p', panel).forEach(function(p){ p.classList.toggle('on', p.getAttribute('data-step')===step); });
  panel.__step=step;
  /* where the steps scroll sideways, keep the chosen one in view */
  var btn=$('.fg-steps button[data-step="'+step+'"]', panel), list=btn && btn.closest('.fg-steps');
  if(list && list.scrollWidth > list.clientWidth + 1){
    var li=btn.parentNode, l=li.offsetLeft - list.offsetLeft, r=l + li.offsetWidth;
    if(l < list.scrollLeft || r > list.scrollLeft + list.clientWidth) list.scrollTo({left:Math.max(0, l - 16), behavior:smooth()});
  }
}
function setSystem(sys, focus){
  if(!panelFor(sys)) return;
  current=sys;
  tabs.forEach(function(t){
    var on=t.getAttribute('data-sys')===sys;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.tabIndex = on ? 0 : -1;
    if(on && focus) t.focus();
  });
  panels.forEach(function(p){ p.hidden = p.getAttribute('data-sys')!==sys; });
  var p=panelFor(sys);
  if(!p.__step) setStep(p, stepsOf(p)[0]);
}
tabs.forEach(function(tab, i){
  tab.addEventListener('click', function(){ stopPlay(); setSystem(tab.getAttribute('data-sys')); });
  tab.addEventListener('keydown', function(e){
    var n=tabs.length, j=null;
    if(e.key==='ArrowRight') j=(i+1)%n;
    else if(e.key==='ArrowLeft') j=(i-1+n)%n;
    else if(e.key==='Home') j=0;
    else if(e.key==='End') j=n-1;
    if(j===null) return;
    e.preventDefault(); stopPlay();
    setSystem(tabs[j].getAttribute('data-sys'), true);
  });
});
panels.forEach(function(p){
  var buttons=$$('.fg-steps button', p);
  buttons.forEach(function(b, i){
    b.addEventListener('click', function(){ stopPlay(); setStep(p, b.getAttribute('data-step')); });
    /* left and right arrows step along the list as well */
    b.addEventListener('keydown', function(e){
      var j=null;
      if(e.key==='ArrowRight') j=Math.min(i+1, buttons.length-1);
      else if(e.key==='ArrowLeft') j=Math.max(i-1, 0);
      if(j===null || j===i) return;
      e.preventDefault(); stopPlay();
      buttons[j].focus();
      setStep(p, buttons[j].getAttribute('data-step'));
    });
  });
});

/* Play steps through the schematic on its own. It explains; it controls nothing. */
var timer=0, playing=false;
function tick(){
  var p=panelFor(current); if(!p) return;
  var s=stepsOf(p), i=s.indexOf(p.__step);
  setStep(p, s[(i+1) % s.length]);
}
function startPlay(){
  if(playing || !playBtn) return;
  playing=true;
  playBtn.setAttribute('aria-pressed','true');
  $$('.fg-say').forEach(function(x){ x.setAttribute('aria-live','off'); });   /* no announcement every few seconds */
  timer=setInterval(tick, 4200);
}
function stopPlay(){
  if(!playing) return;
  playing=false; clearInterval(timer);
  playBtn.setAttribute('aria-pressed','false');
  $$('.fg-say').forEach(function(x){ x.setAttribute('aria-live','polite'); });
}
if(playBtn) playBtn.addEventListener('click', function(){ if(playing) stopPlay(); else startPlay(); });
d.addEventListener('visibilitychange', function(){ if(d.hidden) stopPlay(); });

/* the flow dots and the swirl only move while the section is on screen */
if(how && 'IntersectionObserver' in window){
  new IntersectionObserver(function(es){
    var vis=es[0].isIntersecting;
    how.classList.toggle('play', vis);
    if(!vis) stopPlay();
  }, {rootMargin:'60px 0px'}).observe(how);
}

/* links that name a configuration open its tab first, then bring the section up */
function openFromHash(){
  var h=location.hash;
  if(h==='#flow-mixing' || h==='#flow-injector'){ stopPlay(); setSystem(h.slice(6)); return true; }
  return false;
}
$$('a[data-sys]').forEach(function(a){
  a.addEventListener('click', function(e){
    var sys=a.getAttribute('data-sys');
    if(!panelFor(sys) || !how) return;
    e.preventDefault(); stopPlay(); setSystem(sys);
    if(history.replaceState) history.replaceState(null, '', '#flow-' + sys);
    how.scrollIntoView({behavior:smooth(), block:'start'});
  });
});
addEventListener('hashchange', openFromHash);
if(!openFromHash()) setSystem('mixing');

/* ------------------------------ enquiry ------------------------------
   No form backend exists, so nothing is submitted here: the answers become a
   WhatsApp message the visitor reads, and sends, themselves. */
var form=$('#enq-form'), waLink=$('#enq-wa'), bookLink=$('#enq-book');
var WA='https://wa.me/60102110447?text=';
var OPEN={
  en:{discuss:'Hi JP Global, I would like to discuss the Fertigation System for my farm.',
      book:'Hi JP Global, I would like to book a site assessment for the Fertigation System.'},
  ms:{discuss:'Hai JP Global, saya ingin berbincang tentang Sistem Fertigasi untuk ladang saya.',
      book:'Hai JP Global, saya ingin menempah penilaian tapak untuk Sistem Fertigasi.'}
};
function answers(){
  var out=[];
  if(!form) return out;
  $$('.fg-field', form).forEach(function(f){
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

/* ------------------------------ phone enquiry button ------------------------------
   Shown only on phones, only while the reader is heading back up the page (it steps
   aside again three seconds after the scrolling stops), and never over the hero, the
   Telegram demo, the enquiry form or the footer. */
var flt=$('#fg-float');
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
   .fg-hero-media to a short muted clip: it plays over the photograph, which stays as
   its poster and fallback, with a pause button, and only when motion is welcome and
   data is not being saved. */
var media=$('.fg-hero-media'), vLabel=null;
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
  btn.type='button'; btn.className='fg-vbtn'; btn.setAttribute('aria-pressed','true');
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
   placeholders, labels, alt text and the WhatsApp message. */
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

/* ------------------------------ print ------------------------------
   Paper has no buttons: every answer is opened for the printout and closed again
   afterwards. The stylesheet prints both flows and every step. */
var opened=[];
addEventListener('beforeprint', function(){
  $$('details:not([open])').forEach(function(x){ x.open=true; opened.push(x); });
});
addEventListener('afterprint', function(){
  opened.forEach(function(x){ x.open=false; });
  opened=[];
});
})();
