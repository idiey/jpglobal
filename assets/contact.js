/* Contact page behaviour. Three small jobs and nothing else, because this is the
   page a visitor arrives at with a question already in mind.

   1. The floating WhatsApp line. It stays down while the hero's own buttons are
      still on screen, and stands down again over the closing band and the
      footer, where it would only be shouting over another copy of itself.
   2. The four step flow draws its own connecting line when the section arrives.
   3. The pre written WhatsApp messages follow the language switch, so a reader
      who has put the page into Malay does not send an English sentence.

   Plain vanilla JS, no build step. Loaded after site.js. */
(function(){
var d=document;

/* ------------------------------ the connecting line ------------------------------
   One class, once. Every dot and segment is a CSS transition with its own
   delay, so scrolling never drives an animation frame — the section simply
   asks to be drawn the first time it is seen, and is never asked again. */
(function(){
  var flow=d.querySelector('.cflow');
  if(!flow) return;
  /* .settled clears the staggered delays afterwards, so a later repaint or a
     hover does not make the line re-run its entrance */
  function draw(){
    flow.classList.add('drawn');
    setTimeout(function(){ flow.classList.add('settled'); }, 3200);
  }
  if(!('IntersectionObserver' in window) ||
     matchMedia('(prefers-reduced-motion: reduce)').matches){ draw(); return; }
  new IntersectionObserver(function(es,obs){
    if(!es[0].isIntersecting) return;
    obs.disconnect();
    draw();
  },{threshold:0.3, rootMargin:'0px 0px -6% 0px'}).observe(flow);
})();

/* ------------------------------ floating line ------------------------------ */
(function(){
  var btn=d.getElementById('wafloat');
  if(!btn) return;
  if(!('IntersectionObserver' in window)){ btn.classList.add('on'); return; }

  var hero=d.querySelector('.chero');
  var quiet=[];                      /* bands currently on screen that outrank it */
  var pastHero=!hero;

  function sync(){ btn.classList.toggle('on', pastHero && quiet.length===0); }

  if(hero){
    new IntersectionObserver(function(es){
      pastHero=!es[0].isIntersecting; sync();
    },{rootMargin:'-56px 0px 0px 0px'}).observe(hero);
  }

  var qio=new IntersectionObserver(function(es){
    for(var i=0;i<es.length;i++){
      var t=es[i].target, at=quiet.indexOf(t);
      if(es[i].isIntersecting){ if(at<0) quiet.push(t); }
      else if(at>-1){ quiet.splice(at,1); }
    }
    sync();
  },{threshold:0.12});
  [].slice.call(d.querySelectorAll('.closer, footer')).forEach(function(el){ qio.observe(el); });

  sync();
})();

/* ------------------------------ bilingual prefills ------------------------------
   Each link keeps its English message in the markup and its Malay one in
   data-wa-ms. site.js calls onLangChange after every switch; it is defined
   here rather than inside that file so nothing shared has to know about it. */
(function(){
  var links=[].slice.call(d.querySelectorAll('a[data-wa-ms]'));
  if(!links.length) return;

  function retext(l){
    for(var i=0;i<links.length;i++){
      var a=links[i];
      if(a.__href===undefined) a.__href=a.getAttribute('href');
      a.setAttribute('href', l==='ms'
        ? a.__href.split('?')[0]+'?text='+encodeURIComponent(a.getAttribute('data-wa-ms'))
        : a.__href);
    }
  }
  window.onLangChange=retext;
  /* site.js has already run its first applyLang by now, and this hook did not
     exist yet, so catch up once on load */
  retext(window.LANG||'en');
})();
/* ------------------------------ directions ------------------------------
   The link has never carried an origin, so Maps has always started from
   wherever the reader is. Left to itself it works that out from the network,
   which on a desktop can land a suburb or two from the truth. So at the moment
   of the click the device is asked for a real fix, and that is handed over as
   the origin instead.

   Everything here is optional. No permission is asked for until someone
   actually presses the button, a reader who has already refused is never asked
   again, and if the fix is declined, unavailable, or slow, the plain href goes
   through untouched and Maps does exactly what it did before. */
(function(){
  var links=[].slice.call(d.querySelectorAll('a[href*="/maps/dir"]'));
  if(!links.length || !navigator.geolocation || !window.isSecureContext) return;

  function locate(a){
    var href=a.getAttribute('href'), spent=false;
    a.classList.add('locating');
    function go(origin){
      if(spent) return;
      spent=true;
      a.classList.remove('locating');
      window.location.href = href + (origin ? '&origin='+origin : '');
    }
    /* a reader who simply ignores the browser's prompt still gets there */
    var bail=setTimeout(function(){ go(); }, 11000);
    navigator.geolocation.getCurrentPosition(
      function(pos){
        clearTimeout(bail);
        go(pos.coords.latitude.toFixed(6)+','+pos.coords.longitude.toFixed(6));
      },
      function(){ clearTimeout(bail); go(); },
      {enableHighAccuracy:true, timeout:8000, maximumAge:120000}
    );
  }

  links.forEach(function(a){
    a.addEventListener('click', function(e){
      /* leave open-in-new-tab, and any non primary click, completely alone */
      if(e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      var href=a.getAttribute('href');
      if(navigator.permissions && navigator.permissions.query){
        navigator.permissions.query({name:'geolocation'}).then(function(st){
          if(st.state==='denied') window.location.href=href; else locate(a);
        }).catch(function(){ locate(a); });
      } else {
        locate(a);
      }
    });
  });
})();
})();
