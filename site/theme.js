(function () {
  var KEY = 'igel-theme', root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  root.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  var SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
  function label(btn) {
    var light = root.dataset.theme === 'light';
    btn.innerHTML = light ? MOON : SUN;
    btn.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
    btn.title = btn.getAttribute('aria-label');
  }
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('themeBtn');
    if (btn) {
      label(btn);
      btn.addEventListener('click', function () {
        root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
        try { localStorage.setItem(KEY, root.dataset.theme); } catch (e) {}
        label(btn);
      });
    }
    // Phones: filter rows fold behind one "Filters" button (CSS shows it below 640px only)
    document.querySelectorAll('.kb-controls').forEach(function (bar) {
      if (!bar.querySelector('fieldset')) return;
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'chip filters-toggle'; btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filters';
      btn.addEventListener('click', function () {
        var open = bar.classList.toggle('filters-open');
        btn.setAttribute('aria-expanded', String(open));
      });
      var search = bar.querySelector('.big-search');
      if (search) search.after(btn); else bar.prepend(btn);
    });
    // Pages with their own search box (issue search) focus it instead of opening the global search
    document.querySelectorAll('[data-focus]').forEach(function (b) {
      b.addEventListener('click', function () {
        var field = document.getElementById(b.dataset.focus);
        if (field) { field.focus(); field.scrollIntoView({block: 'center'}); }
      });
    });
  });
})();
