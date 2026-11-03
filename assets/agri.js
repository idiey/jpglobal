/* ==========================================================================
   product-agriculture.html only.

   One job: the map film's stage is sticky and a full screen tall. Once its
   closing wipe has faded the stage to the page's own cream, the stage is still
   released over exactly its own height, so the reader scrolls a screen and a
   half of nothing before the next section arrives.

   assets/agri.css pulls that next section up underneath the stage by the height
   of the release. That alone is not enough, because the film has to stay on top
   while it is still playing or the cards cover its closing shot, and it has to
   go behind once it is done or it covers the section pulled up under it. A
   static z-index cannot be both, so the film is marked once the release has
   begun and the stylesheet swaps the two over.

   Nothing here animates or measures on every frame: one rAF-throttled read of a
   bounding box, and the attribute is only written when it actually changes.
   ========================================================================== */
(function () {
  'use strict';
  var film = document.getElementById('proof');
  if (!film || !document.documentElement.classList.contains('js')) return;

  /* with reduced motion the stage is not pinned at all, so there is no release
     to hand over and agri.css leaves the pull off */
  var still = matchMedia('(prefers-reduced-motion: reduce)');
  var queued = false, past = null;

  function read() {
    queued = false;
    if (still.matches) { if (past !== false) { film.removeAttribute('data-past'); past = false; } return; }
    /* The release has begun once the film's foot is within one screen of the top
       of the viewport: from there the stage only scrolls away, it draws nothing.
       LEAD hands over a little before that, because the closing wipe finishes a
       few dozen pixels earlier - without it there is one blank frame between the
       wipe ending and the release starting. By then the stage is cream, the same
       ground the section underneath sits on, so the swap cannot be seen. */
    var LEAD = 80;
    var b = film.getBoundingClientRect();
    var now = b.bottom <= window.innerHeight + LEAD;
    if (now === past) return;
    past = now;
    if (now) film.setAttribute('data-past', ''); else film.removeAttribute('data-past');
  }
  function tick() { if (!queued) { queued = true; requestAnimationFrame(read); } }

  addEventListener('scroll', tick, { passive: true });
  addEventListener('resize', tick);
  still.addEventListener ? still.addEventListener('change', tick) : still.addListener(tick);
  read();
})();
