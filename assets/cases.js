/* Case studies (case-studies.html): two sets of tabs.
   The example day: five moments, each a tab; the chart follows the one chosen.
   The four weeks: two ways to decide when to spray; the table and the summary
   follow. Everything the tabs reveal is already on the page, so without the
   script the five moments read as a list and the table shows both ways at once.
   It also swaps the Malay alt text and tab-list labels with the language switch,
   as the product pages do; site.js swaps the rest. */
(function () {
  var d = document, w = window;

  function tablist(list, onPick) {
    var tabs = [].slice.call(list.querySelectorAll('[role="tab"]'));
    function pick(i, focus) {
      tabs.forEach(function (t, j) {
        var on = j === i;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
      onPick(i, tabs[i]);
      if (focus) tabs[i].focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { pick(i, false); });
      t.addEventListener('keydown', function (e) {
        var n = tabs.length, j = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % n;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + n) % n;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = n - 1;
        if (j > -1) { e.preventDefault(); pick(j, true); }
      });
    });
    return pick;
  }

  /* the example day */
  var day = d.querySelector('.cs-w');
  if (day) {
    var panels = [].slice.call(day.querySelectorAll('.cs-w-panel'));
    var pickDay = tablist(day.querySelector('.cs-w-tabs'), function (i) {
      day.setAttribute('data-step', i);
      panels.forEach(function (p, j) { p.hidden = j !== i; });
    });
    pickDay(0, false);
    day.classList.add('ready');
  }

  /* the four weeks */
  var weeks = d.querySelector('.cs-p');
  if (weeks) {
    var panel = weeks.querySelector('.cs-p-panel');
    tablist(weeks.querySelector('.cs-p-tabs'), function (i, tab) {
      weeks.setAttribute('data-mode', tab.getAttribute('data-mode'));
      panel.setAttribute('aria-labelledby', tab.id);
    });
  }

  /* Malay for what site.js's text swap cannot reach */
  function swap(l) {
    [].forEach.call(d.querySelectorAll('[data-ms-alt]'), function (el) {
      if (el.__alt === undefined) el.__alt = el.getAttribute('alt');
      el.setAttribute('alt', l === 'ms' ? el.getAttribute('data-ms-alt') : el.__alt);
    });
    [].forEach.call(d.querySelectorAll('[data-ms-label]'), function (el) {
      if (el.__lb === undefined) el.__lb = el.getAttribute('aria-label');
      el.setAttribute('aria-label', l === 'ms' ? el.getAttribute('data-ms-label') : el.__lb);
    });
  }
  var prev = w.onLangChange;
  w.onLangChange = function (l) { if (prev) prev(l); swap(l); };
  if (w.LANG === 'ms') swap('ms');
})();
