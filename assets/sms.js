/* sms.js: the Smart Monitoring System page (sol-monitoring.html) only.
   The weight demo's tabs, the station hotspots, the enquiry message, the
   language hooks and print.
   Plain vanilla JS, no build step. Loaded after site.js and farm-pulse.js.
   Nothing here fetches data: every figure on the page is written in the HTML. */
(function(){
'use strict';
var d=document, body=d.body;
if(!body || !body.classList.contains('sms')) return;
function $(s,c){ return (c||d).querySelector(s); }
function $$(s,c){ return [].slice.call((c||d).querySelectorAll(s)); }
var reduce=matchMedia('(prefers-reduced-motion: reduce)');
function lang(){ return window.LANG==='ms' ? 'ms' : 'en'; }

/* ------------------------------ tabs ------------------------------
   The weight demo's moments: arrows move and select, Home and End jump,
   only the selected tab is in the tab order. */
function tablist(list, onSelect){
  if(!list) return;
  var tabs=$$('[role="tab"]', list);
  function select(tab, focus, first){
    tabs.forEach(function(t){
      var on=t===tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    if(focus) tab.focus();
    onSelect(tab, !!first);
  }
  tabs.forEach(function(tab, i){
    tab.addEventListener('click', function(){ select(tab, false); });
    tab.addEventListener('keydown', function(e){
      var n=tabs.length, j=null;
      if(e.key==='ArrowRight') j=(i+1)%n;
      else if(e.key==='ArrowLeft') j=(i-1+n)%n;
      else if(e.key==='Home') j=0;
      else if(e.key==='End') j=n-1;
      if(j===null) return;
      e.preventDefault();
      select(tabs[j], true);
    });
  });
  var start=tabs.filter(function(t){ return t.getAttribute('aria-selected')==='true'; })[0] || tabs[0];
  if(start) select(start, false, true);
}

/* ------------------------------ weight demo ------------------------------
   The client's example day. The drawing, the chart and the words all follow
   the selected moment; the readout shows the same example figures. */
var W={
  before:{v:'4.28 kg', t:'08:00'},
  after: {v:'4.68 kg', t:'08:30', d:{en:'+0.40 kg with irrigation', ms:'+0.40 kg dengan pengairan'}},
  later: {v:'4.36 kg', t:'18:00', d:{en:'\u22120.20 kg since 09:00', ms:'\u22120.20 kg sejak 09:00'}}
};
var wVis=$('#w-vis'), wChart=$('#w-chart'), wPanel=$('#w-panel'),
    wRead=$('#w-read'), wV=$('#w-read-v'), wT=$('#w-read-t'), wState='before', wTimer=0;
function paintRead(){
  if(!wV || !wT) return;
  var s=W[wState];
  wV.textContent=s.v;
  wT.textContent=s.t + (s.d ? ' \u00b7 ' + s.d[lang()] : '');
}
function setWeight(state, first){
  if(!W[state]) return;
  wState=state;
  if(wVis) wVis.setAttribute('data-state', state);
  if(wChart) wChart.setAttribute('data-state', state);
  if(wPanel) $$('.sms-w-state', wPanel).forEach(function(x){ x.hidden = x.getAttribute('data-state')!==state; });
  if(first || reduce.matches || !wRead){ paintRead(); return; }
  wRead.classList.add('swap');
  clearTimeout(wTimer);
  wTimer=setTimeout(function(){ paintRead(); wRead.classList.remove('swap'); }, 230);
}
tablist($('#w-tabs'), function(tab, first){
  setWeight(tab.getAttribute('data-state'), first);
  if(wPanel) wPanel.setAttribute('aria-labelledby', tab.id);
});

/* ------------------------------ station hotspots ------------------------------ */
var fig=$('#inc-fig'), incPanel=$('#inc-panel');
if(fig && incPanel){
  var spots=$$('.sms-hs', fig), items=$$('.sms-inc-item', incPanel);
  var setPart=function(part, fromClick){
    fig.setAttribute('data-active', part);
    spots.forEach(function(b){ b.setAttribute('aria-pressed', b.getAttribute('data-part')===part ? 'true' : 'false'); });
    items.forEach(function(it){ it.hidden = it.getAttribute('data-part')!==part; });
    /* on a phone the detail sits under the drawing: bring it up if it is out of sight */
    if(fromClick && matchMedia('(max-width: 980px)').matches){
      var r=incPanel.getBoundingClientRect();
      if(r.top > innerHeight - 90) incPanel.scrollIntoView({behavior: reduce.matches ? 'auto' : 'smooth', block: 'nearest'});
    }
  };
  spots.forEach(function(b){ b.addEventListener('click', function(){ setPart(b.getAttribute('data-part'), true); }); });
  setPart(fig.getAttribute('data-active') || 'solar', false);
}

/* ------------------------------ motion only while on screen ------------------------------ */
if('IntersectionObserver' in window){
  var playIO=new IntersectionObserver(function(es){
    es.forEach(function(e){ e.target.classList.toggle('play', e.isIntersecting); });
  }, {rootMargin:'80px 0px'});
  ['#weight', '#connect', '#included'].forEach(function(s){ var el=$(s); if(el) playIO.observe(el); });
}

/* ------------------------------ enquiry ------------------------------
   No form backend exists, so nothing is submitted here: the answers become a
   WhatsApp message the visitor reads, and sends, themselves. */
var form=$('#enq-form'), waLink=$('#enq-wa'), bookLink=$('#enq-book');
var WA='https://wa.me/60102110447?text=';
var OPEN={
  en:{discuss:'Hi JP Global, I would like to discuss the Smart Monitoring System for my farm.',
      book:'Hi JP Global, I would like to book a site assessment for the Smart Monitoring System.'},
  ms:{discuss:'Hai JP Global, saya ingin berbincang tentang Sistem Pemantauan Pintar untuk ladang saya.',
      book:'Hai JP Global, saya ingin menempah penilaian tapak untuk Sistem Pemantauan Pintar.'}
};
function answers(){
  var out=[];
  if(!form) return out;
  $$('.sms-field', form).forEach(function(f){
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

/* ------------------------------ language ------------------------------
   site.js swaps every [data-ms] element's text. This covers what it cannot:
   placeholders, labels, alt text, the readout and the WhatsApp message.
   site.js calls onLangChange after each switch; chain onto whatever is there. */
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
  paintRead();
  relink();   /* the WhatsApp message follows the language, opening line and labels alike */
}
var prevLang=window.onLangChange;
window.onLangChange=function(l){
  if(typeof prevLang==='function') prevLang(l);
  relang(l);
};
relang(lang());

/* ------------------------------ print ------------------------------
   Paper has no buttons: every answer is opened for the printout and closed
   again afterwards. The stylesheet shows every tab and every part. */
var opened=[];
addEventListener('beforeprint', function(){
  $$('details:not([open])').forEach(function(x){ x.open=true; opened.push(x); });
});
addEventListener('afterprint', function(){
  opened.forEach(function(x){ x.open=false; });
  opened=[];
});
})();
