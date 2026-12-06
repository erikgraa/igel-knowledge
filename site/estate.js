// My estate (index.html): tracked builds, what is open on them, and what changed since the last visit.
(async () => {
  const B = window.IGELBuilds, {el} = B;
  const {support, latest} = window.IGEL;
  const $ = id => document.getElementById(id);
  const fmt = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}) : '';
  const short = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', timeZone:'UTC'}) : '';
  const rel = x => `release.html?id=${encodeURIComponent(x.id)}`;
  const SEV = {Critical:4, High:3, Medium:2, Low:1};
  // Build chip with a product prefix where versions collide (UMS and ICG share numbers)
  const chip = (x, track) => {
    const c = B.buildChip(x, track); c.classList.add(`product-${track}`);
    if (!['os', 'lts'].includes(track)) c.textContent = `${B.SHORT[track]} ${c.textContent}`;
    return c;
  };

  // Old slideshow links (index.html#<release-id>[/<slide>]) open the release page.
  const legacy = decodeURIComponent(location.hash.slice(1)).split('/')[0];
  if (B.byId.get(legacy)) { location.replace(rel(B.byId.get(legacy))); return; }

  // ?build=<id> (from "Track this build" links) adds the build and selects it.
  const params = new URLSearchParams(location.search);
  let selected = B.byId.get(params.get('build')) || null;
  if (selected) {
    B.track(selected);
    params.delete('build');
    history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
  }

  // Last visit: remembered per day, so reloading today keeps showing the same window.
  const today = new Date().toISOString().slice(0, 10);
  let since = null;
  try {
    const v = JSON.parse(localStorage.getItem('igel-knowledge.visit') || 'null');
    if (v && v.cur === today) since = v.prev;
    else if (v) { since = v.cur; localStorage.setItem('igel-knowledge.visit', JSON.stringify({prev:v.cur, cur:today})); }
    else localStorage.setItem('igel-knowledge.visit', JSON.stringify({prev:null, cur:today}));
  } catch {}

  // End-of-maintenance alerts and latest releases (unchanged data, new look)
  const dd = d => Math.round((Date.parse(d) - Date.parse(support.asOf)) / 864e5);
  $('eosAlerts').innerHTML = '';
  for (const g of support.generations.filter(g => g.end && dd(g.end) >= 0 && dd(g.end) < 365 && g.status !== 'ended')) {
    const a = el('a', '', 'eos-alert ending'); a.href = `support.html#${g.product}`;
    a.append(el('b', g.name), ` maintenance ends ${fmt(g.end)} (in ${dd(g.end)} days) `, el('span', 'Support dates →'));
    $('eosAlerts').append(a);
  }
  for (const [k, t] of [['os', 'os'], ['osLts', 'lts'], ['ums', 'ums'], [null, 'icg']]) {
    const r = k ? B.byId.get(latest[k]) : B.onTrack(t)[0]; if (!r) continue;
    const a = el('a', '', `lcard product-${t}`); a.href = rel(r);
    a.append(el('small', `${k === 'osLts' ? 'Latest LTS' : 'Latest'} · ${B.NAME[t]}`), el('b', B.label(r)), el('span', `${fmt(r.date)} · ${(B.KIND[r.kind] || 'Release').toLowerCase()}`, 'meta'));
    $('latest').append(a);
  }

  let notices = [];
  try { notices = await B.load('advisories'); }
  catch (e) { $('openBox').replaceChildren(el('p', `Could not load security notices: ${e.message}. Reload to retry.`, 'empty')); }

  function render() {
    const list = B.tracked();
    if (selected && !list.includes(selected)) selected = null;
    if (!selected && list.length) selected = list[0];
    const sums = list.map(b => B.summary(b, notices));
    renderHero(sums); renderTiles(sums); renderOpen(sums); renderFeed(sums); renderDetail();
  }

  function renderHero(sums) {
    const acts = $('estActs'); acts.replaceChildren();
    const btn = (text, cls, fn) => { const b = el('button', text, `btn ${cls}`); b.type = 'button'; b.onclick = fn; acts.append(b); };
    if (!sums.length) {
      $('estTitle').textContent = 'See what is open on the IGEL builds you run';
      $('estLead').textContent = 'Tell the site which OS, UMS, Cloud Gateway and app builds you have. For each one it shows the security notices still open, what an upgrade would close, and what changed since your last visit.';
      btn('Set up my estate', 'primary lg', () => window.IGELSetup.open(0));
      const a = el('a', 'Browse all releases', 'btn lg'); a.href = 'releases.html'; acts.append(a);
      return;
    }
    const open = sums.reduce((n, s) => n + s.open.length, 0), unnamed = sums.reduce((n, s) => n + s.unnamed.length, 0);
    const closes = sums.reduce((n, s) => n + s.closed.length, 0);
    const nb = sums.length === 1 ? 'your IGEL build' : `your ${sums.length} IGEL builds`;
    $('estTitle').textContent = open ? `${open} open security notice${open === 1 ? '' : 's'} on ${nb}` :
      unnamed ? `Nothing open with a named fix on ${nb}` : `Nothing open on ${nb}`;
    const ups = sums.filter(s => s.closed.length);
    const parts = [];
    if (ups.length) parts.push(`Upgrading ${ups.map(s => `${B.fullLabel(s.build)} to ${B.label(s.target)}`).join(', ')} closes ${closes} of them.`);
    if (open > closes) parts.push(`${open - closes} need${open - closes === 1 ? 's' : ''} a build IGEL has announced but not released yet.`);
    if (unnamed) parts.push(`${unnamed} newer notice${unnamed === 1 ? ' has' : 's have'} no fix yet for your product${unnamed === 1 ? '' : 's'}.`);
    $('estLead').textContent = parts.join(' ') || 'Every build you track is the latest on its line, or no notice names a newer fix.';
    btn('Change my builds', '', () => window.IGELSetup.open(1));
  }

  function renderTiles(sums) {
    const box = $('estateTiles'); box.replaceChildren();
    for (const s of sums) {
      const b = s.build, t = el('div', '', `etile product-${s.track}`);
      t.tabIndex = 0; t.setAttribute('role', 'button'); t.setAttribute('aria-pressed', String(b === selected));
      t.setAttribute('aria-label', `${B.NAME[s.track]} ${B.label(b)}: show detail`);
      const top = el('div', '', 'top'), name = el('span', '', 'prod');
      name.append(B.tileIcon(s.track), B.NAME[s.track]);
      top.append(name, s.open.length ? el('span', `${s.open.length} open`, 'count bad') : s.unnamed.length ? el('span', `${s.unnamed.length} no fix yet`, 'count warn') : el('span', 'none open', 'count ok'));
      const line = el('div', '', 'line');
      line.append(el('span', `${fmt(b.date)}${s.track === 'lts' ? ' · LTS' : ''}`), el('span', s.behind ? `${s.behind} behind` : 'latest'));
      const next = el('div', '', 'next');
      if (!s.upToDate) {
        const chip = B.buildChip(s.target, s.track); chip.classList.add(`product-${s.track}`);
        next.append('Upgrade to ', chip, el('span', s.open.length ? `closes ${s.closed.length} of ${s.open.length}` : 'no notice names a fix in between', 'sub'));
      } else if (s.unnamed.length) {
        next.append(el('b', `${s.unnamed.length} newer notice${s.unnamed.length === 1 ? '' : 's'}`), ' have no fix yet for this product',
          el('span', s.unnamed.slice(0, 2).map(u => `${u.notice.id} ${u.notice.severity || ''}`.trim()).join(' · '), 'sub'));
      } else next.append('Latest build on this track', el('span', s.open.length ? 'fix announced, not yet shipped' : 'nothing open', 'sub'));
      const rm = el('button', 'remove', 'rm'); rm.type = 'button'; rm.title = `Stop tracking ${B.fullLabel(b)}`;
      rm.onclick = e => { e.stopPropagation(); B.untrack(b); };
      t.append(top, el('span', B.label(b), 'v'), line, next, rm);
      const pick = () => { selected = b; render(); $('check').scrollIntoView({behavior:'smooth', block:'start'}); };
      t.onclick = pick; t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
      box.append(t);
    }
    box.append(addTile(sums.map(s => s.build)));
  }

  function addTile(have) {
    const t = el('button', '', 'add-tile'); t.type = 'button';
    t.append(el('b', have.length ? 'Add or change builds' : 'Add your first build'), el('span', 'Opens the setup', 'muted'));
    t.onclick = () => window.IGELSetup.open(have.length ? 1 : 0);
    return t;
  }

  function renderOpen(sums) {
    const box = $('openBox');
    if (!sums.length) { box.replaceChildren(el('p', 'Track a build to see which security notices are still open on it.', 'empty')); return; }
    const rows = new Map();
    for (const s of sums) for (const st of [...s.open, ...s.unnamed]) {
      const r = rows.get(st.notice.id) || {notice:st.notice, hits:[]};
      r.hits.push({s, st}); rows.set(st.notice.id, r);
    }
    if (!rows.size) { box.replaceChildren(el('p', 'Nothing open on your tracked builds.', 'empty')); return; }
    const table = el('table', '', 'dtable'), head = el('tr');
    for (const h of ['Notice', 'Severity', 'Affects', 'Fix']) head.append(el('th', h));
    const thead = el('thead'); thead.append(head); table.append(thead);
    const tb = el('tbody');
    const sorted = [...rows.values()].sort((a, b) => (SEV[b.notice.severity] || 0) - (SEV[a.notice.severity] || 0) || (b.notice.score || 0) - (a.notice.score || 0));
    for (const {notice:n, hits} of sorted) {
      const tr = el('tr'), c1 = el('td'), c3 = el('td'), c4 = el('td');
      const a = el('a', n.title); a.href = n.url; a.target = '_blank'; a.rel = 'noopener';
      c1.append(el('span', n.id.replace('ISN ', ''), 'id'), a);
      const c2 = el('td'); c2.append(B.severity(n));
      for (const {s} of hits) c3.append(chip(s.build, s.track), ' ');
      const fixes = new Map();
      for (const {s, st} of hits) if (st.fix) fixes.set(st.fix.build || st.fix.label, [st.fix, s.track]);
      for (const [f, tr2] of fixes.values()) c4.append(chip(f, tr2), ' ');
      const unnamed = hits.filter(h => h.st.status === 'unnamed');
      if (unnamed.length) c4.append(el('span', `No fix yet: ${unnamed.map(h => h.st.note).filter((x, i, a) => a.indexOf(x) === i).join(' · ')}`, 'sub'));
      tr.append(c1, c2, c3, c4); tb.append(tr);
    }
    table.append(tb); box.replaceChildren(table);
  }

  function renderFeed(sums) {
    const from = since || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const items = [];
    for (const r of B.all) if ((r.date || '') > from) items.push({date:r.date, kind:'release', r});
    for (const n of notices) { const d = n.updated || n.published || ''; if (d > from) items.push({date:d, kind:'notice', n}); }
    let list = items.sort((a, b) => b.date.localeCompare(a.date));
    let label = since ? `${short(since)} → ${short(today)}` : 'last 30 days';
    if (!list.length) {
      list = [...B.all.slice(0, 4).map(r => ({date:r.date, kind:'release', r})), ...notices.slice(0, 4).map(n => ({date:n.updated || n.published, kind:'notice', n}))]
        .sort((a, b) => b.date.localeCompare(a.date));
      label = 'nothing new · most recent';
    }
    $('feedTitle').textContent = since ? 'Since your last visit' : 'Recent changes';
    $('feedRange').textContent = label;
    const ul = $('feed'); ul.replaceChildren();
    for (const it of list.slice(0, 8)) {
      const li = el('li'), mid = el('span');
      if (it.kind === 'release') {
        const t = B.trackOf(it.r), a = el('a', `${B.NAME[t]} ${B.label(it.r)}`); a.href = rel(it.r);
        const mine = sums.filter(s => s.track === t && B.cmp(it.r, s.build) > 0);
        const closes = mine.reduce((n, s) => n + s.open.filter(o => B.noticeStatus(it.r, o.notice)?.status === 'fixed').length, 0);
        mid.append(a, el('span', `${(B.KIND[it.r.kind] || 'release').toLowerCase()}${mine.length ? ` · newer than your ${mine.map(s => B.label(s.build)).join(', ')}` : ''}${closes ? ` · closes ${closes} open notice${closes === 1 ? '' : 's'}` : ''}`, 'sub'));
        li.append(B.tileIcon(t), mid);
      } else {
        const n = it.n, a = el('a', `${n.id} ${n.title}`); a.href = n.url; a.target = '_blank'; a.rel = 'noopener';
        const hit = sums.filter(s => s.statuses.some(x => x.notice === n && x.status !== 'fixed'));
        mid.append(a, el('span', `${n.updated && n.updated !== n.published ? 'updated' : 'new notice'}${hit.length ? ` · affects your ${hit.map(s => B.label(s.build)).join(', ')}` : ''}`, 'sub'));
        li.append(B.severity(n), mid);
      }
      li.append(el('span', short(it.date), 'faint mono'));
      ul.append(li);
    }
  }

  let token = 0;
  async function renderDetail() {
    const box = $('check');
    if (!selected) { box.hidden = true; return; }
    box.hidden = false;
    $('detailTitle').textContent = `${B.NAME[B.trackOf(selected)]} ${B.label(selected)} in detail`;
    const mine = ++token;
    $('checkAnswer').replaceChildren(el('p', 'Checking…', 'callout'));
    try {
      const node = await window.IGELCheck.render(selected);
      if (mine === token) $('checkAnswer').replaceChildren(node);
    } catch (e) {
      if (mine === token) $('checkAnswer').replaceChildren(el('p', `Could not load data: ${e.message}. Reload to retry.`, 'callout bad'));
    }
  }

  addEventListener('igel-tracked', render);
  render();
  if (location.hash === '#check' && selected) $('check').scrollIntoView();
})();
