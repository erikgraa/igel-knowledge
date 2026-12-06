// One release view. The Releases side panel ("compact") and release.html ("page") both render this.
(() => {
  const B = window.IGELBuilds, {el} = B;
  const fmt = d => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}) : 'date not indexed';
  const TYPE = {major:'Feature release', patch:'Maintenance release', hotfix:'Hotfix build'};
  const APPS = new Set(['imh', 'imc', 'dualboot']);
  const typeOf = r => APPS.has(r.product) ? 'App release' : TYPE[r.kind] || (r.product === 'icg' ? (/\.100$/.test(r.version) ? 'Feature release' : 'Maintenance release') : 'Release');
  const link = (text, href, external) => { const a = el('a', text); a.href = href; if (external) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
  const relHref = x => `release.html?id=${encodeURIComponent(x.id)}`;

  function filterList(items, empty, label) {
    const wrap = el('div', '', 'rv-list');
    if (!items.length) { wrap.append(el('p', empty, 'empty')); return wrap; }
    const bar = el('div', '', 'rv-filter');
    const q = el('input'); q.type = 'search'; q.placeholder = label; q.setAttribute('aria-label', label);
    const count = el('span', '', 'muted');
    bar.append(q, count);
    const ul = el('ul');
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      const hits = items.filter(i => !t || `${i.area} ${i.text}`.toLowerCase().includes(t));
      count.textContent = t ? `${hits.length} of ${items.length}` : `${items.length} entries`;
      ul.replaceChildren(...hits.map(i => {
        const li = el('li');
        if (i.securityFix) li.append(el('span', 'Security', 'tag-sec'));
        if (i.kind === 'limitation') li.append(el('span', 'Limitation', 'tag-lim'));
        if (i.area) li.append(el('span', i.area, 'area'));
        li.append(el('span', i.text, 'txt'));
        return li;
      }));
      if (!hits.length) ul.append(el('li', 'Nothing matches.', 'muted'));
    };
    q.oninput = draw; draw();
    wrap.append(bar, ul);
    return wrap;
  }

  function noticeRow(x, detail) {
    const li = el('li'), n = x.notice;
    const top = el('div', '', 'rv-n');
    top.append(B.statusTag(x), B.severity(n), link(`${n.id}: ${n.title}`, n.url, true));
    li.append(top);
    if (detail) li.append(el('span', detail, 'muted'));
    return li;
  }

  function highlight(s) {
    const card = el('details', '', 'rv-hl');
    const sum = el('summary');
    sum.append(el('span', s.area, 'area'), el('strong', s.title), el('span', s.what, 'muted'));
    card.append(sum);
    if (s.why) { const p = el('p'); p.append(el('b', 'Why it matters: '), s.why); card.append(p); }
    for (const h of s.history || []) {
      const later = B.byId.get(h.release), p = el('p', '', 'muted');
      p.append(`${h.change} in `, later ? link(B.label(later), relHref(later)) : h.release, `: ${h.detail}`);
      card.append(p);
    }
    for (const e of s.enable || []) {
      const block = el('div', '', 'hl-enable');
      const head = el('div', '', 'hl-enable-head');
      const copy = el('button', 'Copy', 'btn sm'); copy.type = 'button';
      copy.onclick = () => window.IGELSnippets?.copy(copy, e.code);
      head.append(el('span', e.label === 'Warning' ? 'Warning' : `How to enable: ${e.label}`), copy);
      block.append(head, window.IGELSnippets?.menuGuide(e) || el('pre', e.code));
      card.append(block);
    }
    if (s.note) card.append(el('p', s.note, 'muted'));
    return card;
  }

  // opts: {compact, tab, onTab(key), onClose}
  async function render(box, r, opts = {}) {
    const compact = !!opts.compact;
    const t = B.trackOf(r);
    const featured = window.IGEL.featured.find(f => f.id === r.id);
    const siblings = B.onTrack(t).slice().sort(B.cmp);
    const at = siblings.indexOf(r), prev = siblings[at - 1], next = siblings[at + 1];
    const isLatest = B.latestOn(t) === r;
    box.replaceChildren();
    box.classList.add('rv', compact ? 'rv-compact' : 'rv-page');

    // ---------- header ----------
    const head = el('header', '', 'rv-head');
    if (opts.onClose) { const x = el('button', 'Close', 'btn sm rv-close'); x.type = 'button'; x.onclick = opts.onClose; head.append(x); }
    const prod = el('p', '', 'rv-prod'); prod.append(B.tileIcon(t), B.NAME[t]);
    const h = el(compact ? 'h2' : 'h1', B.label(r), 'rv-title');
    const meta = el('p', '', 'rv-meta');
    const bits = [fmt(r.date), typeOf(r)];
    if (isLatest) bits.push(`latest ${B.NAME[t]} build`);
    if (r.support) bits.push(`${r.support.line}: ${(B.LINE_STATUS[r.support.status] || r.support.status).toLowerCase()}${r.support.eos ? `, estimated end ${fmt(r.support.eos)}` : ''}`);
    meta.textContent = bits.join(' · ');
    const acts = el('div', '', 'rv-acts');
    const tracked = B.tracked().includes(r);
    const trackBtn = el('button', tracked ? 'Tracked' : 'Track this build', tracked ? 'btn' : 'btn primary'); trackBtn.type = 'button';
    trackBtn.disabled = tracked;
    trackBtn.onclick = () => { B.track(r); trackBtn.textContent = 'Tracked'; trackBtn.className = 'btn'; trackBtn.disabled = true; };
    acts.append(trackBtn);
    if (r.url) acts.append(Object.assign(link('IGEL release notes', r.url, true), {className:'btn'}));
    if (compact) acts.append(Object.assign(link('Open as page', relHref(r)), {className:'btn ghost'}));
    head.append(prod, h, meta, acts);
    if (!compact && (prev || next)) {
      const nav = el('p', '', 'rv-nav');
      if (prev) nav.append('Previous: ', link(B.label(prev), relHref(prev)));
      if (prev && next) nav.append('  ·  ');
      if (next) nav.append('Next: ', link(B.label(next), relHref(next)));
      head.append(nav);
    }
    box.append(head);

    const mineLine = el('p', '', 'rv-mine'); mineLine.hidden = true;
    box.append(mineLine);
    const tabsBar = el('div', '', 'rv-tabs'); tabsBar.setAttribute('role', 'tablist'); tabsBar.setAttribute('aria-label', 'Release details');
    const body = el('div', '', 'rv-body'); body.setAttribute('role', 'tabpanel');
    box.append(tabsBar, body);
    body.append(el('p', 'Loading…', 'empty'));

    let idx, notices;
    try { [idx, notices] = await Promise.all([B.load('issues'), B.load('advisories')]); }
    catch (e) { body.replaceChildren(el('p', `Could not load release data: ${e.message}. Reload to retry.`, 'empty bad')); return; }
    if (!box.isConnected) return;

    const issues = idx.issues.filter(i => i.releases.includes(r.id));
    const fixes = issues.filter(i => i.kind === 'fixed'), known = issues.filter(i => i.kind !== 'fixed');
    const st = B.statusFor(r, notices);
    const open = st.filter(x => x.status === 'open'), unn = st.filter(x => x.status === 'unnamed'), here = st.filter(x => x.here);
    const earlier = st.filter(x => x.status === 'fixed' && !x.here);
    const secFixes = fixes.filter(i => i.securityFix).length;
    const notes = featured?.upgradeNotes || [];

    // Against the user's own builds on this track
    const mine = B.tracked().filter(b => B.trackOf(b) === t && b !== r);
    if (mine.length) {
      mineLine.hidden = false;
      for (const b of mine) {
        if (B.cmp(r, b) > 0) {
          const closes = B.statusFor(b, notices).filter(x => x.status === 'open' && B.noticeStatus(r, x.notice)?.status === 'fixed').length;
          const between = siblings.filter(x => B.cmp(x, b) > 0 && B.cmp(x, r) <= 0).length;
          mineLine.append('You run ', el('b', B.label(b)), `. This build is ${between} newer${closes ? ` and closes ${closes} open notice${closes === 1 ? '' : 's'} on it` : ' and closes no open notice on it'}. `);
        } else mineLine.append('You run ', el('b', B.label(b)), b === r ? '.' : ', which is newer than this build. ');
      }
    }

    const TABS = [
      ['overview', 'Overview', ''],
      ['fixes', 'Fixes', fixes.length],
      ['known', 'Known issues', known.length],
      ['security', 'Security', open.length + unn.length ? `${open.length + unn.length} open` : here.length ? `${here.length} fixed` : ''],
      ['upgrade', 'Upgrade notes', notes.length || ''],
    ];
    let tab = TABS.some(x => x[0] === opts.tab) ? opts.tab : 'overview';
    const buttons = new Map();
    for (const [key, text, n] of TABS) {
      const b = el('button', text); b.type = 'button'; b.setAttribute('role', 'tab');
      if (n !== '') b.append(el('span', String(n), `n${key === 'security' && open.length ? ' bad' : ''}`));
      b.onclick = () => { tab = key; show(); opts.onTab?.(key); };
      buttons.set(key, b); tabsBar.append(b);
    }

    const views = {
      overview() {
        const out = el('div', '', 'rv-over');
        const dl = el('dl', '', 'rv-facts');
        const row = (k, v) => { if (v == null || v === '') return; dl.append(el('dt', k)); const dd = el('dd'); dd.append(v); dl.append(dd); };
        row('Fixes documented', `${fixes.length}${secFixes ? ` (${secFixes} security)` : ''}`);
        if (r.security?.cves.length) row('CVEs listed as fixed', `${r.security.cves.length}, from the release notes`);
        row('Known issues', String(known.length));
        row('Security notices', `${open.length} open · ${unn.length} no fix yet · ${here.length} fixed here`);
        if (r.urgency) row('Update rating', window.IGELUrgencyBadge ? window.IGELUrgencyBadge(r.urgency.level) : r.urgency.level);
        out.append(dl);
        if (r.urgency?.reasons?.length) {
          const why = el('div', '', 'rv-why');
          why.append(el('h3', 'Why update'));
          const ul = el('ul'); for (const x of r.urgency.reasons) ul.append(el('li', x));
          why.append(ul, el('p', 'Derived from the release notes, not IGEL guidance.', 'muted small'));
          out.append(why);
        }
        const hl = featured ? featured.slides : null;
        out.append(el('h3', featured ? 'Highlights' : 'From the changelog'));
        if (hl) { const list = el('div', '', 'rv-hls'); for (const s of hl) list.append(highlight(s)); out.append(list); }
        else if (r.lesserHighlights?.length) {
          const ul = el('ul', '', 'rv-plain');
          for (const x of r.lesserHighlights.slice(0, compact ? 6 : 12)) { const li = el('li'); if (x.area) li.append(el('span', x.area, 'area')); li.append(x.text); ul.append(li); }
          out.append(ul);
        } else out.append(el('p', 'No highlights are indexed for this build. The Fixes tab and IGEL\'s notes have the details.', 'muted'));
        if (!compact) {
          out.append(el('h3', `Other ${B.NAME[t]} builds`));
          const ul = el('ul', '', 'rv-plain rv-near');
          for (const x of siblings.slice(Math.max(0, at - 3), at + 4).reverse()) {
            const li = el('li');
            li.append(x === r ? el('b', `${B.label(x)} (this build)`) : link(B.label(x), relHref(x)), el('span', ` ${fmt(x.date)}`, 'muted'));
            ul.append(li);
          }
          out.append(ul);
        }
        return out;
      },
      fixes() {
        const out = el('div');
        out.append(filterList(fixes, 'No documented fixes are indexed for this build.', 'Filter fixes, e.g. printer, Wi-Fi, CVE'),
          el('p', '', 'rv-more'));
        out.lastChild.append(link('Open these fixes in Issues', `issues.html?release=${encodeURIComponent(r.id)}&kind=fixed&security=1`));
        return out;
      },
      known() {
        const out = el('div');
        out.append(filterList(known, 'No known issues or limitations are indexed for this build.', 'Filter known issues'), el('p', '', 'rv-more'));
        out.lastChild.append(link('Open these in Issues', `issues.html?release=${encodeURIComponent(r.id)}&kind=known`));
        return out;
      },
      security() {
        const out = el('div');
        const group = (title, rows, detail) => {
          if (!rows.length) return;
          out.append(el('h3', `${title} (${rows.length})`));
          const ul = el('ul', '', 'rv-notices'); for (const x of rows) ul.append(noticeRow(x, detail(x))); out.append(ul);
        };
        group('Open on this build', open, x => `Fixed in ${x.fix.label}${x.fix.announced ? ', announced by IGEL but not released yet' : ''}.`);
        group('No fix yet', unn, x => `${x.note}.`);
        group('Fixed in this build', here, () => '');
        if (earlier.length) {
          const d = el('details', '', 'rv-earlier');
          d.append(el('summary', `Fixed in an earlier build (${earlier.length})`));
          const ul = el('ul', '', 'rv-notices'); for (const x of earlier) ul.append(noticeRow(x, '')); d.append(ul);
          out.append(d);
        }
        if (!st.length) out.append(el('p', `No IGEL security notice since 2026 covers ${B.NAME[t]}.`, 'muted'));
        const p = el('p', '', 'rv-more');
        p.append('Statuses come from the fix builds IGEL names in each notice. ', link('All notices', `advisories.html?product=${r.product}`));
        out.append(p);
        return out;
      },
      upgrade() {
        const out = el('div');
        if (notes.length) { const ul = el('ul', '', 'rv-plain'); for (const n of notes) ul.append(el('li', n)); out.append(ul); }
        else out.append(el('p', 'IGEL\'s notes for this build call out no upgrade precaution that is indexed here. Check the release notes before upgrading.', 'muted'));
        // Precautions between each tracked build and this one
        for (const b of mine.filter(b => B.cmp(r, b) > 0)) {
          const range = siblings.filter(x => B.cmp(x, b) > 0 && B.cmp(x, r) <= 0 && x !== r);
          const between = range.flatMap(x => (window.IGEL.featured.find(f => f.id === x.id)?.upgradeNotes || []).map(text => ({x, text})));
          if (!between.length) continue;
          out.append(el('h3', `Also between your ${B.label(b)} and this build`));
          const ul = el('ul', '', 'rv-plain');
          for (const {x, text} of between) { const li = el('li'); li.append(link(B.label(x), relHref(x)), `: ${text}`); ul.append(li); }
          out.append(ul);
        }
        if (r.product === 'ums') out.append(el('p', 'Before any UMS update, back up the database and the certificates with their private keys, and check that you can restore them.', 'muted'));
        if (['os', 'ums'].includes(r.product)) { const p = el('p', '', 'rv-more'); p.append(link('Compare any two builds in Upgrade notes', 'upgrades.html')); out.append(p); }
        return out;
      },
    };
    function show() {
      for (const [k, b] of buttons) b.setAttribute('aria-selected', String(k === tab));
      body.replaceChildren(views[tab]());
      if (compact) body.scrollTop = 0;
    }
    show();
  }

  window.IGELReleaseView = {render, typeOf};
})();
