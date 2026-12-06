// Sub-tabs in the page hero. A tab group can span pages (Upgrades + Support), so only links to this page
// select a ?view=; links to other pages are plain links.
(() => {
  const nav = document.querySelector('.subpages');
  if (!nav) return;
  const fileOf = url => url.pathname.split('/').pop() || 'index.html';
  const viewOf = url => url.searchParams.get('view') || '';
  const current = new URL(location.href);
  const page = fileOf(current);
  const links = [...nav.querySelectorAll('a')].filter(a => fileOf(new URL(a.href)) === page);
  if (!links.length) return;
  // Older links used #anchors; map them to the view that now holds that content
  const legacyView = hash => {
    if (page === 'index.html') {
      if (hash === 'latest') return '';
      if (window.IGEL?.featured.some(f => f.id === hash.split('/')[0])) return 'featured';
    } else if (page === 'support.html') {
      if (hash === 'environments') return 'environments';
      if (['release-lines','compatibility'].includes(hash) || /^(os|ums)-/.test(hash)) return 'lines';
    } else if (page === 'upgrades.html') {
      if (hash === 'update-comparison') return '';
      if (/^(os|ums)-/.test(hash)) return 'notes';
    } else if (page === 'timeline.html') {
      if (hash === 'cve-chart') return 'cves';
      if (/^(os|ums)-/.test(hash)) return '';
    }
    return null;
  };
  const fromHash = () => legacyView(location.hash.slice(1));
  const view = fromHash() ?? viewOf(current);
  const active = links.find(a => viewOf(new URL(a.href)) === view) || links[0];
  const selected = viewOf(new URL(active.href));
  if (selected !== viewOf(current)) {
    if (selected) current.searchParams.set('view', selected); else current.searchParams.delete('view');
    history.replaceState(null, '', current);
  }
  active.setAttribute('aria-current', 'page');
  document.title = `${active.textContent} · IGEL Knowledge`;
  document.querySelectorAll('[data-views]').forEach(section => {
    if (!section.dataset.views.split(' ').includes(selected || 'default')) section.classList.add('inactive-view');
  });
  window.addEventListener('hashchange', () => {
    if (fromHash() !== null && fromHash() !== selected) location.reload();
  });
})();
