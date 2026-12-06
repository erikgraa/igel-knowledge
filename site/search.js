/* IGEL Knowledge search: / or Ctrl/Cmd+K opens, ↑/↓ move, Enter opens, Esc closes. */
(function () {
  if (!window.IGEL) return;
  const {releases, featured, support} = window.IGEL;
  const STATUS = {current: 'Current', lts: 'LTS', maintained: 'Maintained', superseded: 'Superseded', supported: 'Supported', ending: 'Ending', ended: 'Ended'};
  const fmt = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
  const NAME = {os: 'IGEL OS', ums: 'IGEL UMS', icg: 'IGEL Cloud Gateway'};
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const NOT_KEYS = /\.(com|net|org|dev|io|json|xml|html|txt|sh|exe|msi|ps1|zip|tar|gz|deb|conf|cfg|log|pem|crt)$/i;
  // Dotted registry keys such as userinterface.sound.default_output.rules%.priority
  const keysOf = code => [...new Set((code.match(/\b[a-z][\w-]*(?:\.[\w%-]+){2,}/g) || [])
    .filter(k => !NOT_KEYS.test(k) && !/^\d/.test(k)))];

  const items = [];
  for (const r of releases) {
    for (const h of r.lesserHighlights || []) {
      items.push({type: 'highlight', title: h.text, sub: `${r.name} · ${h.area}`,
        security: /security (?:fix|issue)|\bCVE-\d{4}-/i.test(`${h.area} ${h.text}`),
        href: `timeline.html#${r.id}`, hay: `${r.name} ${h.area} ${h.text}`.toLowerCase(), w: 1});
    }
    items.push({type: r.product, title: r.name,
      badge: r.latest ? 'LATEST' : r.latestLts ? 'LATEST LTS' : '', status: r.support && r.support.status,
      sub: [r.date, r.kind === 'major' ? 'feature release' : r.kind, r.lts && 'LTS', r.featured && '✨ slideshow'].filter(Boolean).join(' · '),
      href: r.featured ? `index.html#${r.id}` : `timeline.html#${r.id}`,
      hay: `${r.name} ${r.label} ${r.version} ${r.date} ${r.product === 'ums' ? 'ums' : 'os'} ${r.lts ? 'lts' : ''} ${r.latest || r.latestLts ? 'latest newest current' : ''} ${r.support ? r.support.status + ' support' : ''}`.toLowerCase(), w: 1});
  }
  if (support) {
    for (const L of support.lines) {
      const name = `${NAME[L.product]} ${L.line} line`;
      items.push({type: 'support', title: name, status: L.status,
        sub: `latest ${L.latestBuild} · ${fmt(L.last)}${L.eos ? ' · est. end ' + fmt(L.eos) : ''}`,
        href: `support.html#${L.id}`,
        hay: `${name} ${L.line} ${L.product === 'ums' ? 'ums' : 'os'} ${L.status} support lifecycle eos end ${L.lts ? 'lts' : ''}`.toLowerCase(), w: 1});
    }
    for (const g of support.generations) {
      items.push({type: 'support', title: g.name, status: g.status,
        sub: g.end ? `end of maintenance ${fmt(g.end)}` : g.detail,
        href: `support.html#${g.product}`,
        hay: `${g.name} ${g.status} support lifecycle eol eom end of maintenance life generation`.toLowerCase(), w: 1});
    }
  }
  for (const f of featured) {
    f.slides.forEach((s, i) => {
      const href = `index.html#${f.id}/${i + 1}`, where = `${NAME[f.product]} ${f.version}`;
      items.push({type: 'slide', title: s.title, sub: `${where} · ${s.area}`, href,
        hay: `${s.title} ${s.area} ${where}`.toLowerCase(), w: 2});
      for (const k of keysOf(s.enable.map(e => e.code).join('\n'))) {
        items.push({type: 'key', title: k, sub: `${where} · ${s.title}`, href, hay: k.toLowerCase(), w: 0, mono: true});
      }
    });
  }

  const box = document.createElement('div');
  box.className = 'search';
  box.hidden = true;
  box.innerHTML = `<div class="search-panel" role="dialog" aria-modal="true" aria-label="Search IGEL Knowledge">
    <div class="search-in"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" autocomplete="off" spellcheck="false"
      placeholder="Search issues, releases, features, registry keys…" aria-controls="qres" aria-autocomplete="list"><kbd>Esc</kbd></div>
    <div class="search-help"><button class="chip" id="qsecurity" aria-pressed="false">Include security fixes</button></div>
    <ul id="qres" class="search-res" role="listbox"></ul>
    <div class="search-preview" hidden></div>
    <div class="search-help"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span><span><kbd>/</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd><kbd>K</kbd> search</span></div>
  </div>`;
  document.body.appendChild(box);
  const q = box.querySelector('#q'), res = box.querySelector('#qres');
  let hits = [], sel = 0;
  let loadingIssues;
  function indexIssues() {
    if (loadingIssues) return;
    loadingIssues = fetch('api/issues.json').then(async response => {
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const {issues, cloudReleases = []} = await response.json();
      const names = new Map([...releases, ...cloudReleases].map(r => [r.id, r.name]));
      for (const i of issues) {
        const title = i.enrichment?.headline || i.text;
        items.push({type: i.securityFix ? 'security' : i.limitation ? 'limitation' : i.kind, title, sub: `${names.get(i.releases[0])} · ${i.area || 'Release notes'}`,
          hay: [i.kind, i.limitation ? 'known limitation' : '', i.area, i.text, ...(i.enrichment?.terms || []), ...i.releases.map(id => names.get(id))].join(' ').toLowerCase(),
          href: `issues.html?entry=${encodeURIComponent(i.id)}`, w: 0});
      }
      if (!box.hidden) render();
    }).catch(error => {
      loadingIssues = null;
      box.querySelector('.search-help:last-child').textContent = `Issue index unavailable: ${error.message}. Release search still works.`;
    });
  }

  // Results are grouped by kind; groups are ordered by their best-ranked hit
  const GROUP = {os: 'Releases', ums: 'Releases', slide: 'Features', key: 'Registry keys', highlight: 'Release notes',
    issues: 'Issues', known: 'Issues', limitation: 'Issues', fixed: 'Issues', security: 'Issues', support: 'Support'};
  const RECENT = 'igel-recent-search';
  const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]'); } catch (e) { return []; } };
  function remember(h) {
    const keep = ({type, title, sub, href, mono, status, badge}) => ({type, title, sub, href, mono, status, badge});
    try { localStorage.setItem(RECENT, JSON.stringify([keep(h), ...recent().filter(x => x.href !== h.href)].slice(0, 5))); } catch (e) {}
  }
  function grouped(list) {
    const order = [];
    for (const h of list) { const g = h.group || GROUP[h.type] || 'Other'; if (!order.includes(g)) order.push(g); }
    return order.flatMap(g => list.filter(h => (h.group || GROUP[h.type] || 'Other') === g).map(h => ({...h, group: g})));
  }
  function search(text) {
    const s = text.trim().toLowerCase();
    if (!s) return [...recent().map(h => ({...h, group: 'Recent'})),
      ...items.filter(i => i.type === 'slide').slice(0, 6).map(h => ({...h, group: 'Feature highlights'}))];
    const words = s.split(/\s+/);
    const security = box.querySelector('#qsecurity').getAttribute('aria-pressed') === 'true';
    const matches = items.filter(i => (security || !(i.type === 'security' || i.security)) && words.every(w => i.hay.includes(w)))
      .map(i => {
        const t = i.title.toLowerCase();
        return [i, (t === s ? 6 : t.startsWith(s) ? 4 : t.includes(s) ? 2 : 0) + i.w];
      })
      .sort((a, b) => b[1] - a[1]).slice(0, 40).map(x => x[0]);
    matches.splice(1, 0, {type: 'issues', title: `Search issue notes for “${text.trim()}”`,
      sub: 'Documented known issues and fixes', href: `issues.html?query=${encodeURIComponent(text.trim())}${security ? '&security=1' : ''}`});
    return grouped(matches);
  }
  const LABEL = {os: 'OS', ums: 'UMS', slide: 'FEATURE', highlight: 'HIGHLIGHT', key: 'KEY', support: 'SUPPORT', issues: 'ISSUES', known: 'KNOWN', limitation: 'LIMITATION', fixed: 'FIX', security: 'SECURITY'};
  function render() {
    hits = search(q.value); sel = Math.min(sel, Math.max(hits.length - 1, 0));
    res.innerHTML = hits.length ? hits.map((h, i) => `${i === 0 || hits[i - 1].group !== h.group ? `<li class="grp" role="presentation">${esc(h.group || '')}</li>` : ''}<li role="option" id="qr${i}" aria-selected="${i === sel}" data-i="${i}" class="${i === sel ? 'on' : ''}">
      <span class="qt ${h.type}">${LABEL[h.type]}</span><span class="qm"><b class="${h.mono ? 'mono' : ''}">${esc(h.title)}${h.badge ? `<span class="badge latest">${h.badge}</span>` : ''}${h.status ? `<span class="pill ${h.status}">${STATUS[h.status]}</span>` : ''}</b><small>${esc(h.sub)}</small></span></li>`).join('')
      : '<li class="none">No matches</li>';
    q.setAttribute('aria-activedescendant', hits.length ? 'qr' + sel : '');
    preview();
  }
  // The selected result in full, since list rows are cut to one line
  function preview() {
    const h = hits[sel], pv = box.querySelector('.search-preview');
    pv.hidden = !h;
    if (h) pv.innerHTML = `<b class="${h.mono ? 'mono' : ''}">${esc(h.title)}</b><span>${esc(h.sub || '')}</span>`;
  }
  function move(d) {
    if (!hits.length) return;
    sel = (sel + d + hits.length) % hits.length;
    res.querySelectorAll('li[data-i]').forEach(li => { const on = +li.dataset.i === sel; li.classList.toggle('on', on); li.setAttribute('aria-selected', on); });
    q.setAttribute('aria-activedescendant', 'qr' + sel);
    res.querySelector('li.on').scrollIntoView({block: 'nearest'});
    preview();
  }
  function go(h) { if (!h) return; remember(h); close(); location.href = h.href; }
  let last = null;
  function open() { if (!box.hidden) return; last = document.activeElement; box.hidden = false; document.body.classList.add('searching'); q.value = ''; sel = 0; render(); q.focus(); indexIssues(); }
  function close() { box.hidden = true; document.body.classList.remove('searching'); if (last && last.focus) last.focus(); }

  q.addEventListener('input', () => { sel = 0; render(); });
  box.querySelector('#qsecurity').addEventListener('click', e => {
    const b = e.currentTarget;
    b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
    sel = 0; render(); q.focus();
  });
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); go(hits[sel]); }
  });
  res.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) go(hits[+li.dataset.i]); });
  res.addEventListener('mousemove', e => { const li = e.target.closest('li[data-i]'); if (li && +li.dataset.i !== sel) move(+li.dataset.i - sel); });
  box.addEventListener('mousedown', e => { if (e.target === box) close(); });
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); box.hidden ? open() : close(); }
    else if (e.key === '/' && !typing && box.hidden) { e.preventDefault(); open(); }
    else if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); close(); }
  });
  // Scripts load at the end of <body>, so the header button already exists
  document.querySelectorAll('#searchBtn, [data-open-search]').forEach(b => b.addEventListener('click', open));
})();
