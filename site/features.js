(() => {
  const {featured,releases,cloudReleases,latest} = window.IGEL;
  const byId = new Map([...releases,...cloudReleases].map(r=>[r.id,r]));
  const newestGateway = cloudReleases.filter(r=>r.date).sort((a,b)=>b.date.localeCompare(a.date))[0];
  const tracks = new Map([[latest.os,'Stable'],[latest.osLts,'LTS'],[latest.ums,'UMS'],[newestGateway?.id,'Cloud Gateway']].filter(([id])=>byId.has(id)));
  const names = {all: 'All products', os: 'IGEL OS', ums: 'UMS', icg: 'IGEL Cloud Gateway'};
  const productIcons = {all:'🌐', os:'🖥️', ums:'🗂️', icg:'☁️'};
  const themes = [
    ['platform','Platform & compatibility','🧱',/supported environment|platform|installer|postgresql/i],
    ['resilience','Recovery & continuity','🛟',/emergency mode|bc&dr|disaster recovery/i],
    ['network','Networking & connectivity','📶',/network|wifi|bluetooth|app proxy/i],
    ['security','Security & identity','🔐',/security|smartcard|secure boot|login|certificat|cloud idp|permission|password|encrypt/i],
    ['desktop','Desktop & peripherals','🖥️',/audio|accessibility|desktop|power/i],
    ['apps','Apps & updates','📦',/app management|app portal|update on shutdown|containers|hypervisor/i],
    ['management','Management & automation','⚙️',/.*/]
  ];
  const themeOf = s => themes.find(t => t[3].test(`${s.area} ${s.title}`));
  function icon(symbol) {
    const span = document.createElement('span');
    span.setAttribute('aria-hidden', 'true');
    span.textContent = symbol;
    return span;
  }
  const params = new URLSearchParams(location.search);
  const product = ['os','ums','icg'].includes(params.get('product')) ? params.get('product') : 'all';
  const deckIds = new Set(featured.map(f=>f.id));
  const withoutDeck = [...byId.values()].filter(r=>!deckIds.has(r.id) && (tracks.has(r.id) || r.documentedFixCount)).map(r=>({...r,slides:[]}));
  const decks = [...featured,...withoutDeck].filter(f => product === 'all' || f.product === product)
    .sort((a,b) => b.date.localeCompare(a.date));
  const requested = new Set(params.getAll('release'));
  const selectedDecks = decks.filter(f => requested.has(f.id));
  const ids = selectedDecks.map(f => f.id);
  const visible = ids.length ? selectedDecks : decks.filter(f=>tracks.has(f.id));
  const highlightsFor = f => f.slides.length ? f.slides : (f.lesserHighlights || []).filter(h=>!h.documentedFix).map(h =>
    ({area:h.area, title:h.area, what:h.text, source:h.source}));
  const highlightTheme = s => themeOf(s.source ? {area:s.area, title:s.what} : s);
  const theme = themes.find(t => t[0] === params.get('theme'))?.[0] || '';
  const name = f => byId.get(f.id).name;
  document.getElementById('rundown').textContent = ids.length === 1 ? `${name(selectedDecks[0])} feature rundown` :
    ids.length > 1 ? 'Selected releases' :
    product === 'all' ? 'All features' : `${names[product]} 12 feature rundown`;
  function filterLink(parent, symbol, text, p, releaseIds, topic, selected) {
    const query = new URLSearchParams();
    if (p !== 'all') query.set('product', p);
    for (const id of releaseIds) query.append('release', id);
    if (topic) query.set('theme', topic);
    const a = document.createElement('a');
    a.href = 'features.html' + (query.size ? '?' + query : '');
    a.className = selected ? 'chip active' : 'chip';
    if (selected) a.setAttribute('aria-current', 'true');
    // Filter chips stay text-only; only a selected release keeps its check mark
    if (symbol === '✓') a.append(icon(symbol), ' ');
    a.append(text);
    parent.append(a);
    return a;
  }
  const products = document.getElementById('products'), versions = document.getElementById('versions'), topics = document.getElementById('themes');
  for (const [p,label] of Object.entries(names)) {
    const a = filterLink(products, productIcons[p], label, p, [], theme, p === product);
    if (p !== 'all') a.classList.add(`product-${p}`);
  }
  const older = [];
  for (const p of ['os','ums','icg']) {
    const available = decks.filter(f => f.product === p);
    if (!available.length) continue;
    const group = document.createElement('fieldset'), legend = document.createElement('legend'), row = document.createElement('div');
    group.className = `product-${p}`;
    legend.textContent = names[p];
    row.className = 'filters';
    row.id = `version-choices-${p}`;
    for (const f of available) {
      const selected = ids.includes(f.id);
      const label = byId.get(f.id).label || f.version;
      const a = filterLink(row, selected ? '✓' : '🏷️', tracks.get(f.id)==='Stable'?`${label} · Stable`:label, product, selected ? ids.filter(id => id !== f.id) : [...ids,f.id], theme, selected);
      if (!selected && !tracks.has(f.id)) older.push(a);
    }
    group.append(legend,row); versions.append(group);
  }
  const actions = document.createElement('div');
  actions.className = 'filters';
  filterLink(actions, '🗓️', 'Latest releases', product, [], theme, !ids.length);
  if (older.length) {
    const toggle = document.createElement('button');
    toggle.type = 'button'; toggle.className = 'chip';
    toggle.setAttribute('aria-controls', [...versions.querySelectorAll('.filters')].map(el => el.id).join(' '));
    function setExpanded(expanded) {
      for (const a of older) a.hidden = !expanded;
      for (const group of versions.querySelectorAll('fieldset')) group.hidden = !group.querySelector('a:not([hidden])');
      toggle.setAttribute('aria-expanded', expanded);
      toggle.textContent = expanded ? 'Hide older releases' : `Show older releases (${older.length})`;
    }
    toggle.onclick = () => setExpanded(toggle.getAttribute('aria-expanded') !== 'true');
    actions.append(toggle); setExpanded(false);
  }
  versions.append(actions);
  filterLink(topics, '✨', 'All themes', product, ids, '', !theme);
  for (const [key,label,symbol] of themes) {
    if (key === theme || visible.some(f => highlightsFor(f).some(s => highlightTheme(s)[0] === key)))
      filterLink(topics, symbol, label, product, ids, key, theme === key);
  }
  let count = 0, releaseCount = 0;
  const dialog = document.getElementById('featureDetail');
  function openFeature(f, s, i, label) {
    const meta = document.getElementById('featureRelease');
    meta.replaceChildren();
    function field(title, ...items) {
      const group = document.createElement('div'), key = document.createElement('dt'), value = document.createElement('dd');
      key.textContent = title; value.append(...items); group.append(key,value); meta.append(group);
    }
    const release = id => window.IGEL.releases.find(r => r.id === id) || window.IGEL.cloudReleases.find(r => r.id === id);
    const first = release(f.id);
    const changes = (s.history || []).map(h => ({...h, r:release(h.release)})).sort((a,b) => a.r.date.localeCompare(b.r.date));
    function versionBox(r, change) {
      const a = document.createElement('a');
      a.className = `build-badge product-${r.product}`; a.href = r.url;
      a.target = '_blank'; a.rel = 'noopener';
      a.textContent = `${change ? change + ': ' : ''}${name(r)}`;
      return a;
    }
    field('Documented versions', versionBox(first), ...changes.map(h => versionBox(h.r,h.change)));
    field('First seen in release notes', first.date);
    if (changes.length) field('Latest documented change', changes.at(-1).r.date);
    field('Theme', icon(highlightTheme(s)[2]), ` ${label}`);
    if (s.area.toLowerCase() !== label.toLowerCase()) field('Topic', s.area);
    document.getElementById('featureTitle').textContent = s.title;
    const body = document.getElementById('featureBody');
    body.replaceChildren();
    function section(title, text, tag = 'p') {
      const h = document.createElement('h3'), content = document.createElement(tag);
      h.textContent = title; content.textContent = text;
      body.append(h, content);
    }
    section('What changed', s.what);
    if (s.why) section('Why it matters', s.why);
    for (const e of s.enable || []) {
      const guide = window.IGELSnippets.menuGuide(e, f.product);
      if (guide) {
        const h = document.createElement('h3');
        h.textContent = window.IGELSnippets.tabLabel(e);
        body.append(h, guide);
      } else section(window.IGELSnippets.tabLabel(e), e.code, 'pre');
    }
    if (s.note) section('Release note caveat', s.note);
    function link(text, href) {
      const a = document.createElement('a'); a.textContent = text; a.href = href;
      if (a.origin !== location.origin) { a.target = '_blank'; a.rel = 'noopener'; }
      body.append(a);
    }
    for (const h of changes) {
      const r = h.r;
      section(`${h.change} in ${r.name}`, h.detail);
      link('Later release notes', r.url);
    }
    body.append(document.createElement('hr'));
    link('Official release notes', s.source || first.url);
    if (f.slides.length) {
      body.append(' · '); link('Full highlight →', `index.html#${f.id}/${i+1}`);
    }
    dialog.showModal();
  }
  dialog.addEventListener('click', e => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dialog.close();
  });
  for (const f of visible) {
    const section = document.createElement('section'), title = document.createElement('h2');
    section.className = `feature-release ${f.product}`;
    title.textContent = name(f);
    const list = document.createElement('div');
    list.className = 'feature-badges';
    const highlights = highlightsFor(f);
    for (const [i,s] of highlights.entries()) {
      const [key,label,symbol] = highlightTheme(s);
      if (theme && key !== theme) continue;
      count++;
      const badge = document.createElement('button'), heading = document.createElement('strong');
      badge.type = 'button';
      badge.setAttribute('aria-haspopup', 'dialog');
      badge.onclick = () => openFeature(f,s,i,label);
      heading.append(icon(symbol), ` ${s.title}`);
      const category = document.createElement('small');
      category.textContent = label;
      const summary = document.createElement('span');
      summary.textContent = s.what;
      badge.append(heading,category,summary); list.append(badge);
    }
    const fixes = window.IGELFixBadge(byId.get(f.id), 'Resolved issues');
    if (!highlights.length && !theme && !fixes) {
      const notes=document.createElement('div');
      notes.textContent='No highlights indexed for this build. ';
      const source=document.createElement('a'); source.href=f.url; source.target='_blank'; source.rel='noopener';
      source.textContent='Official release notes ↗'; notes.append(source); list.append(notes);
    }
    if (!list.childElementCount && (theme || !fixes)) continue;
    releaseCount++;
    section.append(title);
    if (fixes) section.append(fixes);
    section.append(list);
    document.getElementById('featureList').append(section);
  }
  document.getElementById('featureCount').textContent = releaseCount ?
    `${count} highlight${count === 1 ? '' : 's'} across ${releaseCount} release${releaseCount === 1 ? '' : 's'}` :
    'No highlights match this combination. Choose All themes or another version.';
})();
