// Releases: every build in one filterable table. Selecting a build opens the shared release view
// beside the table on wide screens, or as a drawer over it on narrow ones.
(async () => {
  const B = window.IGELBuilds, {el} = B;
  const $ = id => document.getElementById(id);
  const day = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', timeZone:'UTC'}) : '';
  const month = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {month:'long', year:'numeric', timeZone:'UTC'}) : 'Undated';
  const kindOf = r => r.kind || (r.product === 'icg' ? (/\.100$/.test(r.version) ? 'major' : 'patch') : '');
  const typeShort = r => window.IGELReleaseView.typeOf(r).replace(/ (release|build)$/, '');
  const narrow = matchMedia('(max-width: 1100px)');

  const params = new URLSearchParams(location.search);
  const f = {product:$('fProduct'), kind:$('fKind'), year:$('fYear'), mine:$('fMine'), q:$('fQuery')};
  for (const t of B.TRACKS) if (B.onTrack(t).length) f.product.append(new Option(B.NAME[t], t));
  for (const y of [...new Set(B.all.map(r => (r.date || '').slice(0, 4)).filter(Boolean))].sort().reverse()) f.year.append(new Option(y, y));
  f.product.value = params.get('product') || ''; f.kind.value = params.get('kind') || ''; f.year.value = params.get('year') || '';
  f.mine.checked = params.get('mine') === '1'; f.q.value = params.get('q') || '';
  // The "products I track" filter only appears once builds are tracked.
  const mineWrap = f.mine.closest('label');
  let selected = B.byId.get(params.get('id')) || null;
  let tab = params.get('tab') || 'overview';
  let fixes = null, known = null;
  const open = new Map();

  function rows() {
    const mine = new Set(B.tracked().map(B.trackOf));
    const q = f.q.value.trim().toLowerCase();
    return B.all.filter(r => (!f.product.value || B.trackOf(r) === f.product.value) && (!f.kind.value || kindOf(r) === f.kind.value) &&
      (!f.year.value || (r.date || '').startsWith(f.year.value)) && (!f.mine.checked || !mine.size || mine.has(B.trackOf(r))) &&
      (!q || `${B.NAME[B.trackOf(r)]} ${B.label(r)} ${r.version} ${r.id}`.toLowerCase().includes(q)));
  }

  function noticeCell(r) {
    if (!fixes) return el('span', '…', 'muted');
    const s = open.get(r.id);
    if (!s) { const d = el('span', '–', 'muted'); d.title = B.STATUS.none.help; return d; }
    if (s.open) return el('span', `${s.open} open`, 'st st-open');
    if (s.unnamed) return el('span', `${s.unnamed} no fix yet`, 'st st-unnamed');
    return el('span', 'none open', 'st st-fixed');
  }

  function syncUrl() {
    const url = new URL(location.href);
    for (const [k, v] of [['product', f.product.value], ['kind', f.kind.value], ['year', f.year.value], ['mine', f.mine.checked ? '1' : ''],
      ['q', f.q.value.trim()], ['id', selected?.id || ''], ['tab', selected && tab !== 'overview' ? tab : '']])
      v ? url.searchParams.set(k, v) : url.searchParams.delete(k);
    history.replaceState(null, '', url);
  }

  function render() {
    mineWrap.hidden = !B.tracked().length;
    const list = rows();
    $('relCount').textContent = `${list.length} of ${B.all.length} builds`;
    const tb = $('relTable').tBodies[0]; tb.replaceChildren();
    let last = '';
    for (const r of list) {
      const m = month(r.date);
      if (m !== last) { const tr = el('tr', '', 'month'), td = el('td', m); td.colSpan = 6; tr.append(td); tb.append(tr); last = m; }
      const t = B.trackOf(r), tr = el('tr', '', 'click' + (r === selected ? ' sel' : ''));
      tr.tabIndex = 0; tr.dataset.id = r.id;
      const c1 = el('td', '', 'build'), ico = B.tileIcon(t);
      ico.title = B.NAME[t];
      c1.append(ico, el('b', B.label(r)));
      if (B.latestOn(t) === r) c1.append(el('span', 'latest', 'flag'));
      if (B.tracked().includes(r)) c1.append(el('span', 'tracked', 'flag mine'));
      const c5 = el('td'); c5.append(noticeCell(r));
      tr.append(c1, el('td', typeShort(r)), el('td', fixes ? String(fixes.get(r.id) || '–') : '…', 'num'),
        el('td', known ? String(known.get(r.id) || '–') : '…', 'num'), c5, el('td', day(r.date), 'muted nowrap'));
      tb.append(tr);
    }
    if (!list.length) { const tr = el('tr'), td = el('td', 'No builds match these filters.', 'empty'); td.colSpan = 6; tr.append(td); tb.append(tr); }
    if (!narrow.matches && (!selected || !list.includes(selected))) selected = list[0] || null;
    tb.querySelector(`tr[data-id="${CSS.escape(selected?.id || '')}"]`)?.classList.add('sel');
    syncUrl();
    showPanel();
  }

  let shown = null;
  function showPanel(force) {
    const panel = $('relPanel');
    if (!selected) { panel.replaceChildren(el('p', 'Select a build to see its fixes, known issues and security status.', 'empty')); shown = null; return; }
    if (shown === selected && !force) return;
    shown = selected;
    window.IGELReleaseView.render(panel, selected, {compact:true, tab,
      onTab: k => { tab = k; syncUrl(); },
      onClose: () => document.body.classList.remove('drawer-open')});
  }

  const tbody = $('relTable').tBodies[0];
  const pick = tr => {
    selected = B.byId.get(tr.dataset.id);
    for (const x of tbody.querySelectorAll('tr.sel')) x.classList.remove('sel');
    tr.classList.add('sel');
    syncUrl(); showPanel();
    if (narrow.matches) document.body.classList.add('drawer-open');
  };
  tbody.addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) pick(tr); });
  tbody.addEventListener('keydown', e => { const tr = e.target.closest('tr[data-id]'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(tr); } });
  addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('drawer-open'); });
  for (const x of [f.product, f.kind, f.year, f.mine]) x.addEventListener('change', render);
  f.q.addEventListener('input', render);
  addEventListener('igel-tracked', () => { render(); showPanel(true); });
  render();
  if (selected) {
    document.querySelector('tr.sel')?.scrollIntoView({block:'nearest'});
    if (narrow.matches && params.get('id')) document.body.classList.add('drawer-open');
  }

  try {
    const [idx, adv] = await Promise.all([B.load('issues'), B.load('advisories')]);
    fixes = new Map(); known = new Map();
    for (const i of idx.issues) for (const id of i.releases) { const m = i.kind === 'fixed' ? fixes : known; m.set(id, (m.get(id) || 0) + 1); }
    for (const r of B.all) {
      const st = B.statusFor(r, adv);
      if (st.length) open.set(r.id, {open:st.filter(x => x.status === 'open').length, unnamed:st.filter(x => x.status === 'unnamed').length});
    }
    render();
  } catch (e) { $('relCount').textContent += ` · counts unavailable: ${e.message}`; }
})();
