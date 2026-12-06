// Security: one table of IGEL Security Notices. With tracked builds, each build gets a status column.
(async () => {
  const B = window.IGELBuilds, {el} = B;
  const $ = id => document.getElementById(id);
  const SEV = {Critical:4, High:3, Medium:2, Low:1};
  const day = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}) : '–';
  const PRODUCTS = ['os', 'ums', 'icg', 'imh', 'imc', 'dualboot', 'bcdr'];
  const params = new URLSearchParams(location.search);
  const f = {product:$('nProduct'), sev:$('nSev'), mine:$('nMine'), q:$('nQuery'), sort:$('nSort')};
  for (const p of PRODUCTS) f.product.append(new Option(B.NAME[p] || p, p));
  const legacyTrack = params.get('track');
  f.product.value = PRODUCTS.includes(params.get('product')) ? params.get('product') : legacyTrack === 'ums' ? 'ums' : legacyTrack ? 'os' : '';
  f.q.value = params.get('q') || '';
  if ([...f.sort.options].some(o => o.value === params.get('sort'))) f.sort.value = params.get('sort');
  const version = params.get('version') || '';
  const expanded = new Set(params.get('isn') ? [params.get('isn')] : []);

  let notices = [];
  try { notices = await B.load('advisories'); }
  catch (e) { $('nBox').replaceChildren(el('p', `Could not load security notices: ${e.message}. Reload to retry.`, 'empty bad')); return; }

  const glossary = $('nGlossary');
  for (const k of ['open', 'unnamed', 'fixed', 'none']) {
    const d = el('div'); d.append(B.statusTag(k === 'none' ? null : {status:k}), el('span', B.STATUS[k].help)); glossary.append(d);
  }

  function chip(x, track) {
    const c = B.buildChip(x, track); c.classList.add(`product-${track}`);
    if (!['os', 'lts'].includes(track)) c.textContent = `${B.SHORT[track]} ${c.textContent}`;
    return c;
  }

  function render() {
    const builds = B.tracked();
    f.mine.closest('label').hidden = !builds.length;
    $('nIntro').textContent = builds.length
      ? `Each notice is checked against the ${builds.length} build${builds.length === 1 ? '' : 's'} you track.`
      : 'Track your builds on My estate to see each notice checked against them.';
    const min = SEV[f.sev.value] || 0, q = f.q.value.trim().toLowerCase(), product = f.product.value;
    let rows = notices.map(n => ({n, st:builds.map(b => B.noticeStatus(b, n))}))
      .filter(({n, st}) => (!product || (n.products || n.tracks).includes(product)) && (SEV[n.severity] || 0) >= min &&
        (!version || n.targets.some(t => t.build === version)) &&
        (!f.mine.checked || !builds.length || st.some(s => s && s.status !== 'fixed')) &&
        (!q || `${n.id} ${n.title} ${(n.cves || []).join(' ')} ${n.summaryExcerpt || ''}`.toLowerCase().includes(q)));
    const by = {
      severity: (a, b) => (SEV[b.n.severity] || 0) - (SEV[a.n.severity] || 0) || (b.n.score || 0) - (a.n.score || 0),
      updated: (a, b) => (b.n.updated || b.n.published || '').localeCompare(a.n.updated || a.n.published || ''),
      published: (a, b) => (b.n.published || '').localeCompare(a.n.published || ''),
    }[f.sort.value];
    rows.sort((a, b) => by(a, b) || b.n.id.localeCompare(a.n.id, 'en', {numeric:true}));
    $('nCount').textContent = `${rows.length} of ${notices.length} notices${version ? ` naming ${B.byId.get(version) ? B.fullLabel(B.byId.get(version)) : version} as a fix` : ''}`;

    const url = new URL(location.href);
    for (const [k, v] of [['product', product], ['q', f.q.value.trim()], ['sort', f.sort.value === 'severity' ? '' : f.sort.value], ['version', version], ['track', '']])
      v ? url.searchParams.set(k, v) : url.searchParams.delete(k);
    history.replaceState(null, '', url);

    const cols = 5 + builds.length;
    const table = el('table', '', 'dtable notices'), head = el('tr');
    for (const h of ['Notice', 'Severity', 'Products', 'Fix named by IGEL']) head.append(el('th', h));
    for (const b of builds) { const th = el('th', B.fullLabel(b), 'b'); th.title = `${B.NAME[B.trackOf(b)]} ${B.label(b)}`; head.append(th); }
    head.append(el('th', 'Updated'));
    const thead = el('thead'); thead.append(head); table.append(thead);
    const tb = el('tbody');
    for (const {n, st} of rows) {
      const isOpen = expanded.has(n.id);
      const tr = el('tr', '', 'click'); tr.tabIndex = 0; tr.setAttribute('aria-expanded', String(isOpen));
      const c1 = el('td', '', 'ntitle'); c1.append(el('span', n.id, 'nid'), el('span', n.title));
      const c2 = el('td'); c2.append(B.severity(n));
      const c3 = el('td', '', 'prods'); for (const p of n.products || n.tracks) { const i = B.tileIcon(p); i.title = B.NAME[p] || p; c3.append(i); }
      const c4 = el('td');
      for (const t of n.targets) c4.append(chip(t, t.track), ' ');
      if (!n.targets.length) c4.append(el('span', n.components?.length ? `App update: ${n.components.join(', ')}` : 'None named', 'muted'));
      tr.append(c1, c2, c3, c4);
      for (const s of st) { const td = el('td'); td.append(B.statusTag(s)); tr.append(td); }
      tr.append(el('td', day(n.updated || n.published), 'muted nowrap'));
      const toggle = () => { isOpen ? expanded.delete(n.id) : expanded.add(n.id); render(); };
      tr.onclick = e => { if (!e.target.closest('a')) toggle(); };
      tr.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
      tb.append(tr);
      if (isOpen) {
        const more = el('tr', '', 'more'), td = el('td'); td.colSpan = cols;
        if (n.summaryExcerpt) td.append(el('p', n.summaryExcerpt));
        const dl = el('dl', '', 'rv-facts');
        const row = (k, v) => { if (!v) return; dl.append(el('dt', k), el('dd', v)); };
        row('First published', day(n.published));
        row('Last updated', day(n.updated));
        row('CVEs', (n.cves || []).join(', '));
        row('Remote code execution', (n.rceCves || []).join(', '));
        row('Affected', (n.affectedGroups || []).join(' · '));
        row('IGEL statements', (n.fixStatements || []).map(x => `${x.status === 'noFix' ? 'No fix available' : 'Not applicable'}: ${x.statement}`).join(' · '));
        row('Mitigation', n.mitigation ? 'IGEL describes a mitigation in the notice' : '');
        td.append(dl);
        const unn = st.filter(s => s?.status === 'unnamed');
        if (unn.length) td.append(el('p', [...new Set(unn.map(s => s.note))].join(' · '), 'muted'));
        const p = el('p'), a = el('a', `Read ${n.id} at IGEL`); a.href = n.url; a.target = '_blank'; a.rel = 'noopener';
        p.append(a); td.append(p);
        more.append(td); tb.append(more);
      }
    }
    if (!rows.length) { const tr = el('tr'), td = el('td', 'No notice matches these filters.', 'empty'); td.colSpan = cols; tr.append(td); tb.append(tr); }
    table.append(tb);
    $('nBox').replaceChildren(table);
  }
  for (const x of [f.product, f.sev, f.mine, f.sort]) x.addEventListener('change', render);
  f.q.addEventListener('input', render);
  addEventListener('igel-tracked', render);
  render();
})();
