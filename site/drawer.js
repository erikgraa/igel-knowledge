// Detail dialogs marked class="drawer" slide in from the right on wide screens (a bottom sheet on phones).
// While one is open, ↑/↓ (or k/j) and the header arrows step to the previous/next result in the list it was
// opened from, so results can be browsed without closing the panel.
(() => {
  const ITEMS = '[data-drawer-item], .issue-card, .notice-card, .trow';
  let current = null;
  document.addEventListener('click', e => {
    const item = e.target.closest(ITEMS);
    if (item) current = item;
  }, true);

  const visibleItems = () => [...document.querySelectorAll(ITEMS)].filter(el => el.offsetParent !== null);
  function step(dialog, delta) {
    const items = visibleItems();
    const i = items.indexOf(current);
    const next = items[i + delta];
    if (i < 0 || !next) return;
    dialog.close();
    current = next;
    next.scrollIntoView({block: 'nearest'});
    next.click();
  }

  function enhance(dialog) {
    const top = dialog.querySelector('.detail-top');
    if (top && !top.querySelector('.drawer-nav')) {
      const nav = document.createElement('span');
      nav.className = 'drawer-nav';
      nav.innerHTML = '<button type="button" data-step="-1" aria-label="Previous result" title="Previous (↑)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button><button type="button" data-step="1" aria-label="Next result" title="Next (↓)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>';
      nav.addEventListener('click', e => { const b = e.target.closest('button'); if (b) step(dialog, +b.dataset.step); });
      top.insertBefore(nav, top.lastElementChild);
    }
    // A click on the backdrop (the dialog box itself, outside its content) closes it
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('keydown', e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); step(dialog, 1); }
      else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); step(dialog, -1); }
    });
    new MutationObserver(() => {
      const nav = dialog.querySelector('.drawer-nav');
      if (!nav || !dialog.open) return;
      const items = visibleItems(), i = items.indexOf(current);
      nav.hidden = i < 0;
      nav.querySelector('[data-step="-1"]').disabled = i <= 0;
      nav.querySelector('[data-step="1"]').disabled = i < 0 || i >= items.length - 1;
    }).observe(dialog, {attributes: true, attributeFilter: ['open']});
  }
  document.querySelectorAll('dialog.drawer').forEach(enhance);
})();
