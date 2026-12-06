// release.html: the full-page form of the shared release view.
(() => {
  const B = window.IGELBuilds, {el} = B;
  const box = document.getElementById('releaseView');
  const r = B.byId.get(new URLSearchParams(location.search).get('id'));
  const fmt = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}) : '';

  if (!r) {
    // No build named: the latest build on each product.
    document.title = 'Releases · IGEL Knowledge';
    box.append(el('h1', 'Latest build of each product', 'rv-title'));
    const grid = el('div', '', 'latest-grid');
    for (const t of B.TRACKS) {
      const x = B.latestOn(t); if (!x) continue;
      const a = el('a', '', `latest-card product-${t}`); a.href = `release.html?id=${encodeURIComponent(x.id)}`;
      const p = el('span', '', 'rv-prod'); p.append(B.tileIcon(t), B.NAME[t]);
      a.append(p, el('b', B.label(x)), el('span', fmt(x.date), 'muted'));
      grid.append(a);
    }
    const all = el('a', 'All builds'); all.href = 'releases.html';
    box.append(grid, el('p', '', 'rv-more')); box.lastChild.append(all);
    return;
  }

  const t = B.trackOf(r);
  document.title = `${B.NAME[t]} ${B.label(r)} · IGEL Knowledge`;
  const crumb = document.getElementById('crumb');
  const a = el('a', B.NAME[t]); a.href = `releases.html?product=${t}`;
  crumb.append(' / ', a, ' / ', el('span', B.label(r)));
  const tab = location.hash.slice(1);
  window.IGELReleaseView.render(box, r, {tab: {fixed:'fixes', summary:'overview'}[tab] || tab,
    onTab: key => history.replaceState(null, '', key === 'overview' ? location.pathname + location.search : '#' + key)});
})();
