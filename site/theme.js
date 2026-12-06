(function () {
  var KEY = 'igel-theme', root = document.documentElement;
  var saved = localStorage.getItem(KEY);
  var theme = saved || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  root.dataset.theme = theme;
  function label(btn) { var light = root.dataset.theme === 'light'; btn.textContent = light ? 'Dark' : 'Light'; btn.title = light ? 'Switch to dark theme' : 'Switch to light theme'; }
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('themeBtn');
    if (!btn) return;
    label(btn);
    btn.addEventListener('click', function () {
      root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      localStorage.setItem(KEY, root.dataset.theme);
      label(btn);
    });
  });
})();
