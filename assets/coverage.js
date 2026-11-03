/* The coverage plate on jpiot.html.
   The map is the control. Everything the page has to say is already in the
   markup: the whole footprint is drawn and the record beside it opens on the
   full picture. This file only adds the choosing.

   Only states are chosen. Labuan is drawn but carries no data-state, and Kuala
   Lumpur and Putrajaya sit inside Selangor's outline.
   Pointer: a state, its label or its enlarged touch target picks it; picking it
   again goes back to the full footprint.
   Keyboard: the states form one radio group with a single tab stop. The arrow
   keys walk them north to south, then Borneo, Home and End jump, and Escape
   goes back to the full footprint.
   Requires site.js (LANG, onLangChange). */
(function(){
var d=document, sec=d.getElementById('coverage');
if(!sec) return;

var plate=sec.querySelector('.cv-plate'),
    panel=d.getElementById('cv-panel'),
    ov=d.getElementById('cv-ov'),
    sv=d.getElementById('cv-sv'),
    say=d.getElementById('cv-say');
if(!plate || !panel || !ov || !sv) return;

/* reading order for the arrow keys */
var ORDER=['perlis','kedah','pulau-pinang','perak','kelantan','terengganu','pahang','selangor',
  'negeri-sembilan','melaka','johor','sarawak','sabah'];

var T={
  en:{
    group:'States on the map',
    record:'Deployment record',
    pen:'Peninsular Malaysia', east:'East Malaysia',
    rec:'Deployment recorded', none:'No deployment shown in the supplied records',
    back:'Full footprint',
    recCopy:function(n){ return 'JP Global’s company profile records JPIoT deployment in '+n+'. Exact site locations, crops and project dates are not published here.'; },
    noneCopy:function(n){ return 'You can still ask about a site in '+n+'. Connectivity and installation suitability are assessed for each location.'; },
    go:function(n){ return 'Talk to us about a site in '+n; },
    all:'Full footprint: 12 of 13 states have a recorded deployment.'
  },
  ms:{
    group:'Negeri pada peta',
    record:'Rekod pemasangan',
    pen:'Semenanjung Malaysia', east:'Malaysia Timur',
    rec:'Pemasangan direkodkan', none:'Tiada pemasangan ditunjukkan dalam rekod yang dibekalkan',
    back:'Jejak penuh',
    recCopy:function(n){ return 'Profil syarikat JP Global merekodkan pemasangan JPIoT di '+n+'. Lokasi tapak yang tepat, tanaman dan tarikh projek tidak diterbitkan di sini.'; },
    noneCopy:function(n){ return 'Anda masih boleh bertanya tentang tapak di '+n+'. Sambungan rangkaian dan kesesuaian pemasangan dinilai bagi setiap lokasi.'; },
    go:function(n){ return 'Bincang dengan kami tentang tapak di '+n; },
    all:'Jejak penuh: 12 daripada 13 negeri mempunyai pemasangan yang direkodkan.'
  }
};
function t(){ return T[window.LANG==='ms'?'ms':'en']; }

var pathOf={}, byState={};
[].slice.call(plate.querySelectorAll('.cv-st[data-state]')).forEach(function(p){ pathOf[p.getAttribute('data-state')]=p; });
[].slice.call(plate.querySelectorAll('[data-state]')).forEach(function(el){
  var s=el.getAttribute('data-state'); (byState[s]=byState[s]||[]).push(el);
});
var order=ORDER.filter(function(s){ return pathOf[s]; });
if(!order.length) return;

function info(slug){
  var p=pathOf[slug];
  return {
    name:p.getAttribute('data-name'),
    rec:p.classList.contains('is-rec'),
    region:p.closest('.cv-frame--east') ? 'east' : 'pen'
  };
}
function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'); }

/* ------------------------------ the map as a radio group ------------------------------ */
plate.setAttribute('role','radiogroup');
order.forEach(function(s){
  var p=pathOf[s];
  p.setAttribute('role','radio');
  p.setAttribute('aria-checked','false');
  p.setAttribute('tabindex','-1');
});
function nameStates(){
  var L=t();
  plate.setAttribute('aria-label', L.group);
  order.forEach(function(s){
    var i=info(s);
    var status=i.rec?L.rec:L.none;
    pathOf[s].setAttribute('aria-label', i.name+', '+status.charAt(0).toLowerCase()+status.slice(1));
  });
}
function roving(slug){
  order.forEach(function(s){ pathOf[s].setAttribute('tabindex', s===slug?'0':'-1'); });
}
roving(order[0]);

/* outlines are separate paths at the end of each frame, so the chosen state is
   never redrawn under a neighbour and focus never has to move in the DOM */
function ring(kind, slug){
  [].slice.call(plate.querySelectorAll('.cv-ring--'+kind)).forEach(function(r){ r.setAttribute('d',''); });
  if(!slug) return;
  var p=pathOf[slug], svg=p.ownerSVGElement, r=svg.querySelector('.cv-ring--'+kind);
  if(r) r.setAttribute('d', p.getAttribute('d'));
}

/* ------------------------------ the record ------------------------------ */
var cur='';

function renderRecord(){
  var i=info(cur), L=t(), eyebrow=L[i.region];
  sv.innerHTML=
    '<div class="cv-sv-top">'+
      '<p class="cv-eyebrow">'+esc(eyebrow)+'</p>'+
      '<button type="button" class="cv-back"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'+esc(L.back)+'</button>'+
    '</div>'+
    '<h3 class="cv-name" tabindex="-1">'+esc(i.name)+'</h3>'+
    '<p class="cv-status"><span class="cv-sw '+(i.rec?'cv-sw--rec':'cv-sw--none')+'" aria-hidden="true"></span>'+esc(i.rec?L.rec:L.none)+'</p>'+
    '<p class="cv-copy">'+esc(i.rec?L.recCopy(i.name):L.noneCopy(i.name))+'</p>'+
    '<a class="cv-go" href="contact.html">'+esc(L.go(i.name))+'</a>';
  return i;
}

function select(slug, opts){
  opts=opts||{};
  var prev=cur; cur=slug||'';

  order.forEach(function(s){ pathOf[s].setAttribute('aria-checked', s===cur?'true':'false'); });
  if(prev && byState[prev]) byState[prev].forEach(function(el){ el.classList.remove('is-sel'); });
  if(cur && byState[cur]) byState[cur].forEach(function(el){ el.classList.add('is-sel'); });
  ring('sel', cur);
  roving(cur || order[0]);
  plate.classList.toggle('has-sel', !!cur);

  if(cur){
    var i=renderRecord();
    ov.hidden=true; sv.hidden=false;
    sv.classList.remove('is-new'); void sv.offsetWidth; sv.classList.add('is-new');
    if(say) say.textContent=i.name+': '+(i.rec?t().rec:t().none)+'.';
  } else {
    sv.hidden=true; sv.innerHTML=''; ov.hidden=false;
    if(say && prev) say.textContent=t().all;
  }

  /* on one column the record sits under the map; a choice made there should not
     leave it out of sight */
  if(opts.reveal && matchMedia('(max-width:1000px)').matches){
    var r=panel.getBoundingClientRect();
    if(r.top>innerHeight-120 || r.bottom<80){
      panel.scrollIntoView({block:'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    }
  }
}

/* ------------------------------ pointer ------------------------------ */
plate.addEventListener('click', function(e){
  var el=e.target.closest ? e.target.closest('[data-state]') : null;
  if(!el) return;
  var slug=el.getAttribute('data-state');
  select(slug===cur ? '' : slug, {reveal:true});
});

/* the shape and its label light together, whichever the pointer is over */
var hoverOn='';
function hover(slug){
  if(slug===hoverOn) return;
  if(hoverOn && byState[hoverOn]) byState[hoverOn].forEach(function(el){ el.classList.remove('is-hover'); });
  hoverOn=slug||'';
  if(hoverOn && byState[hoverOn]) byState[hoverOn].forEach(function(el){ el.classList.add('is-hover'); });
}
plate.addEventListener('pointerover', function(e){
  if(e.pointerType && e.pointerType!=='mouse') return;
  var el=e.target.closest ? e.target.closest('[data-state]') : null;
  hover(el ? el.getAttribute('data-state') : '');
});
plate.addEventListener('pointerleave', function(){ hover(''); });

/* ------------------------------ keyboard ------------------------------ */
plate.addEventListener('keydown', function(e){
  var p=e.target.closest ? e.target.closest('.cv-st[data-state]') : null;
  if(!p) return;
  var i=order.indexOf(p.getAttribute('data-state')), n=order.length, next=null;
  switch(e.key){
    case 'ArrowRight': case 'ArrowDown': next=order[(i+1)%n]; break;
    case 'ArrowLeft': case 'ArrowUp': next=order[(i-1+n)%n]; break;
    case 'Home': next=order[0]; break;
    case 'End': next=order[n-1]; break;
    case ' ': case 'Enter': e.preventDefault(); select(order[i]); return;
    case 'Escape': if(cur){ e.preventDefault(); select(''); roving(order[i]); pathOf[order[i]].focus({preventScroll:true}); } return;
    default: return;
  }
  e.preventDefault();
  select(next);
  pathOf[next].focus({preventScroll:true});
});
plate.addEventListener('focusin', function(e){
  var p=e.target.closest ? e.target.closest('.cv-st[data-state]') : null;
  if(!p) return;
  var visible=true;
  try{ visible=p.matches(':focus-visible'); }catch(err){}
  ring('halo', visible ? p.getAttribute('data-state') : '');
  ring('focus', visible ? p.getAttribute('data-state') : '');
});
plate.addEventListener('focusout', function(){ ring('halo',''); ring('focus',''); });

panel.addEventListener('click', function(e){
  if(!(e.target.closest && e.target.closest('.cv-back'))) return;
  var was=cur;
  select('');
  /* back to where the choice was made */
  if(was && pathOf[was]) pathOf[was].focus({preventScroll:true});
});

/* ------------------------------ touch targets ------------------------------
   Perlis, Pulau Pinang, Melaka and the federal territories are a few pixels
   across at phone size, so each carries an invisible circle sized in screen
   pixels rather than in map units. */
var hits=[].slice.call(plate.querySelectorAll('.cv-hit'));
var coarse=matchMedia('(pointer: coarse)');
function sizeHits(){
  hits.forEach(function(c){
    var svg=c.ownerSVGElement, w=svg.getBoundingClientRect().width, vb=svg.viewBox.baseVal;
    if(!w || !vb || !vb.width) return;
    var px=+c.getAttribute('data-px')||10;
    /* a finger is not a cursor: on a touch screen the circle is never smaller
       than 32 across, which clears the 24 minimum without reaching so far that
       it starts taking taps meant for the state next door */
    if(coarse.matches) px=Math.max(px,16);
    c.setAttribute('r', (px*vb.width/w).toFixed(1));
  });
}
if(hits.length){
  sizeHits();
  if(window.ResizeObserver) new ResizeObserver(sizeHits).observe(plate);
  else addEventListener('resize', sizeHits);
}

/* ------------------------------ language ------------------------------ */
var waLinks=[].slice.call(d.querySelectorAll('.cvf a[data-wa-ms]'));
function retext(l){
  panel.setAttribute('aria-label', T[l==='ms'?'ms':'en'].record);
  nameStates();
  waLinks.forEach(function(a){
    if(a.__href===undefined) a.__href=a.getAttribute('href');
    a.setAttribute('href', l==='ms'
      ? a.__href.split('?')[0]+'?text='+encodeURIComponent(a.getAttribute('data-wa-ms'))
      : a.__href);
  });
  if(cur) renderRecord();
}
var prevLang=window.onLangChange;
window.onLangChange=function(l){ if(prevLang) prevLang(l); retext(l); };
retext(window.LANG||'en');
})();
