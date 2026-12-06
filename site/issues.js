(async function () {
  const $ = id => document.getElementById(id);
  const byId = new Map(window.IGEL.releases.map(r => [r.id, r]));
  const params = new URLSearchParams(location.search);
  const label = {known: 'Known issue', limitation: 'Known limitation', fixed: 'Documented fix'};
  const productName = {os: 'IGEL OS', ums: 'IGEL UMS', icg: 'IGEL Cloud Gateway'};
  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  try {
    const response = await fetch('api/issues.json');
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    const {issues, sources, cloudReleases = [], noteHistory = {}} = await response.json();
    for (const r of cloudReleases) byId.set(r.id, r);
    $('query').value = params.get('query') || '';
    const sort = $('issueSort');
    if ([...sort.options].some(o => o.value === params.get('sort'))) sort.value = params.get('sort');
    const state = {kind: '', product: ''};
    for (const key of ['kind', 'product']) {
      if ([...$(key).children].some(b => b.value === params.get(key))) state[key] = params.get(key);
    }
    const selected = new Set(params.getAll('release').filter(id => byId.has(id) && (!state.product || byId.get(id).product === state.product)));
    function releaseButtons() {
      const term = $('releaseQuery').value.trim().toLowerCase();
      const choices = [...byId.values()].filter(r => (!state.product || state.product === r.product) && r.name.toLowerCase().includes(term));
      $('noReleases').hidden = choices.length !== 0;
      $('release').replaceChildren(...[null, ...choices].map(r => {
        const b = node('button', '', 'chip');
        const icon = node('span', !r ? '🏷️' : {os: '🖥️', ums: '🗄️', icg: '☁️'}[r.product]);
        icon.setAttribute('aria-hidden', 'true');
        b.append(icon, ` ${r ? r.name : 'All releases'}`);
        b.value = r ? r.id : '';
        b.setAttribute('aria-pressed', r ? selected.has(r.id) : !selected.size);
        return b;
      }));
    }
    function toggleReleases(open) {
      $('releasePanel').hidden = !open;
      $('releaseToggle').setAttribute('aria-expanded', open);
      if (open) {
        $('releaseQuery').value = ''; releaseButtons(); $('releaseQuery').focus();
      } else $('releaseToggle').focus();
    }
    $('releaseToggle').onclick = () => toggleReleases($('releasePanel').hidden);
    $('releaseDone').onclick = () => toggleReleases(false);
    $('releaseQuery').oninput = releaseButtons;
    $('releasePanel').onkeydown = e => { if (e.key === 'Escape') toggleReleases(false); };
    const entries = issues.map(issue => ({...issue, hay: [
      issue.text, issue.area, label[issue.kind], issue.kind, issue.limitation ? 'known limitation' : '', ...(issue.enrichment?.terms || []),
      ...(issue.enrichment?.identifiers || []),
      ...issue.releases.map(id => byId.get(id).name)
    ].join(' ').toLowerCase()}));
    let limit = 25;
    let entry = params.get('entry');
    let security = params.get('security') === '1' || issues.some(i => i.id === entry && i.securityFix);
    const badge = i => i.securityFix ? 'Security fix' : i.limitation ? label.limitation : label[i.kind];
    const supportLabels = {lts: 'LTS', maintained: 'Maintained', superseded: 'Superseded', current: 'Current'};
    const supportBadge = status => node('span', supportLabels[status], `pill ${status}`);
    const badgeIcon = i => i.securityFix ? '🛡️' : i.limitation || i.kind === 'limitation' ? '⚠️' : i.kind === 'known' ? '🐛' : '🔧';
    const icon = value => {
      const span = node('span', value);
      span.setAttribute('aria-hidden', 'true');
      return span;
    };
    const buildPreview = 5;
    function versionBadge(i, ids) {
      const observed = ids.map(id => byId.get(id));
      const groups = new Map();
      for (const r of observed) {
        const line = r.version.split('.').slice(0, 2).join('.');
        if (!groups.has(line)) groups.set(line, []);
        groups.get(line).push(r);
      }
      const labels = [...groups].flatMap(([line, rows]) => new Set(rows.map(r => r.version)).size > 1
        ? [`${line}.x`] : rows.map(r => r.label || r.version));
      const visible = labels.slice(0, i.kind === 'fixed' ? 2 : buildPreview);
      const badge = node('span', '', `build-badge product-${i.product}`);
      badge.append(`${productName[i.product]} ${visible.join(' · ')}${visible.length < labels.length ? ' …' : ''}`);
      if (observed.length > 1) {
        badge.append(node('small', `${observed.length} documented builds`));
      }
      return badge;
    }
    const title = i => i.enrichment?.headline || i.text.replace(/^(?:fixed|resolved|corrected):\s*/i, '').split(/(?<=[.!?])\s/, 1)[0] || i.text;
    const enrichmentLabel = i => i.enrichment ? 'Enriched from notes' : 'Source only';
    function showDetail(i, rid) {
      const dialog = $('issueDetail');
      const boxes = $('detailBoxes');
      boxes.replaceChildren();
      function box(symbol, heading, ...contents) {
        const section = node('section', '', 'panel');
        const h = node('h3');
        h.append(icon(symbol), ' ', heading);
        section.append(h, ...contents);
        boxes.append(section);
      }
      $('detailBadge').replaceChildren(icon(badgeIcon(i)), ` ${badge(i)} · ${enrichmentLabel(i)}`);
      $('detailBadge').className = `tag ${i.kind === 'known' ? 'known' : 'os'}`;
      const headline = title(i);
      $('detailTitle').textContent = headline;
      const symptoms = i.enrichment?.symptoms?.trim();
      const normalize = text => text.trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '').toLowerCase();
      if (!symptoms || normalize(symptoms) !== normalize(headline)) box('🔎', 'Documented symptoms', symptoms || 'N/A');
      if (i.enrichment?.remedy) box('🛠️', `From IGEL: ${i.enrichment.remedy.label}`, i.enrichment.remedy.text);
      if (!i.enrichment && i.text.replace(/^(?:fixed|resolved|corrected):\s*/i, '') !== title(i)) {
        box('📄', 'What IGEL documented', i.text);
      }
      if (i.enrichment?.identifiers.length) box('🏷️', 'Identifiers', i.enrichment.identifiers.join(' · '));
      if (i.securityFix) {
        const links = [...new Set(i.text.toUpperCase().match(/\bCVE-\d{4}-\d{4,}\b/g) || [])].map(id => {
          const a = node('a', id); a.href = `https://nvd.nist.gov/vuln/detail/${id}`;
          a.target = '_blank'; a.rel = 'noopener'; return a;
        });
        if (links.length) box('🛡️', 'CVE records · NVD', ...links.flatMap((a,j) => j ? [' · ', a] : [a]));
      }
      const list = node('ul'), overflow = node('ul');
      const collapseBuilds = i.kind !== 'fixed' && i.releases.length > buildPreview;
      for (const id of [rid, ...i.releases.filter(id => id !== rid)]) {
        const r = byId.get(id);
        const a = node('a', r.name, `build-badge product-${r.product}`);
        const archived = i.archivedSources?.[id];
        a.href = archived || (i.product === 'os' ? r.url : sources[id][i.kind]);
        a.target = '_blank'; a.rel = 'noopener';
        const li = node('li');
        li.append(a);
        if (r.support?.status in supportLabels) li.append(' ', supportBadge(r.support.status));
        if (r.date) li.append(' · ', node('time', r.date));
        const updated = noteHistory[id]?.[i.kind]?.updated;
        if (!archived && updated) li.append(` · Release notes updated (observed ${updated})`);
        if (archived) li.append(' · Saved observation; no longer found in the current notes.');
        (collapseBuilds && list.childElementCount >= buildPreview ? overflow : list).append(li);
      }
      if (i.area) box('🧩', 'Component', i.area);
      if (i.firstSeen) box('🗓️', 'First seen by this index', i.firstSeen);
      if (collapseBuilds) {
        const more = node('details', '', 'affected-builds');
        more.append(node('summary', `Show all affected builds (${i.releases.length})`), overflow);
        more.ontoggle = () => {
          more.firstElementChild.textContent = more.open ? `Show fewer builds` : `Show all affected builds (${i.releases.length})`;
        };
        box('📚', 'Reported in · official release notes', list, more);
      } else box('📚', i.kind === 'fixed' ? 'Fix documented in · official release notes' : 'Reported in · official release notes', list);
      dialog.showModal();
    }
    $('issueDetail').onclick = e => {
      if (e.target !== $('issueDetail')) return;
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    };
    function render() {
      const {kind, product} = state;
      const single = selected.size === 1 ? byId.get([...selected][0]) : null;
      for (const key of ['kind', 'product']) {
        for (const b of $(key).children) b.setAttribute('aria-pressed', b.value === state[key]);
      }
      $('releaseName').textContent = single?.name || (selected.size ? `${selected.size} releases selected` : 'All releases');
      $('security').setAttribute('aria-pressed', security);
      const words = $('query').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hits = entries.filter(i => (!entry || i.id === entry) && (!kind || i.kind === kind || kind === 'limitation' && i.limitation) && (!product || i.product === product)
        && (!i.securityFix || security)
        && (!selected.size || i.releases.some(id => selected.has(id))) && words.every(w => i.hay.includes(w)))
        .map(i => {
          const ids = i.releases.filter(id => !selected.size || selected.has(id));
          const rid = ids.reduce((a,b) => (byId.get(b).date || '') > (byId.get(a).date || '') ? b : a);
          return {i, ids, rid, date: byId.get(rid).date || ''};
        });
      hits.sort((a,b) => {
        if (sort.value === 'title') return title(a.i).localeCompare(title(b.i), 'en');
        if (!a.date || !b.date) return Number(!a.date) - Number(!b.date);
        return sort.value === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
      });
      if (hits.length) {
        window.IGELResultCount($('count'),hits.length,limit);
      } else $('count').textContent = selected.size && [...selected].every(id => !sources[id])
        ? 'No issue notes are indexed for the selected releases.'
        : 'No matching entries. Try another symptom, clear a filter, or include security fixes.';
      if (entry) {
        const all = node('a', 'Browse all entries');
        all.href = 'issues.html';
        $('count').append(' · ', all);
      }
      if (single?.product === 'icg') {
        const notes = node('a', 'Official Gateway release notes');
        notes.href = single.url;
        notes.target = '_blank'; notes.rel = 'noopener';
        $('count').append(' · ', notes);
      }
      $('more').hidden = hits.length <= limit;
      $('results').replaceChildren(...hits.slice(0, limit).map(({i,ids,rid}) => {
        const card = node('button', '', 'ep issue-card');
        card.setAttribute('aria-haspopup', 'dialog');
        const r = byId.get(rid);
        const head = node('span', '', 'ep-head');
        // Card shows the answer first: title, then one quiet meta line. Provenance stays in the detail dialog.
        head.append(node('span', badge(i), `tag kind-${i.kind}`), versionBadge(i, ids),
          node('span', i.area || productName[i.product], 'issue-area'), node('small', r.date || 'Date not listed', 'mime'));
        const statuses = new Set(ids.map(id => byId.get(id).support?.status));
        if (statuses.size === 1 && r.support?.status in supportLabels) head.append(supportBadge(r.support.status));
        if (i.archivedSources?.[rid]) head.append(node('small', 'Saved observation'));
        const heading = node('strong', '', 'issue-title');
        heading.append(title(i));
        const updated = !i.archivedSources?.[rid] && noteHistory[rid]?.[i.kind]?.updated;
        card.append(heading, head, node('span', [i.firstSeen && `First seen ${i.firstSeen}`, updated && `Notes updated ${updated}`].filter(Boolean).join(' · '), 'issue-cta'));
        card.onclick = () => showDetail(i, rid);
        return card;
      }));
    }
    function changed() {
      const url = new URL(location.href);
      entry = null; url.searchParams.delete('entry');
      if (security) url.searchParams.set('security', '1');
      else url.searchParams.delete('security');
      url.searchParams.delete('release');
      for (const id of selected) url.searchParams.append('release', id);
      for (const [key, value] of Object.entries({...state, query: $('query').value, sort: sort.value === 'newest' ? '' : sort.value})) {
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      history.replaceState(null, '', url);
      limit = 25; render();
    }
    for (const key of Object.keys(state)) $(key).onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      state[key] = b.value;
      if (key === 'product') {
        if (state.product) for (const id of selected) {
          if (byId.get(id).product !== state.product) selected.delete(id);
        }
        if (!$('releasePanel').hidden) releaseButtons();
      }
      changed();
    };
    $('release').onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      if (!button.value) selected.clear();
      else if (selected.has(button.value)) selected.delete(button.value);
      else selected.add(button.value);
      for (const b of $('release').children) b.setAttribute('aria-pressed', b.value ? selected.has(b.value) : !selected.size);
      changed();
    };
    $('query').oninput = changed;
    sort.onchange = changed;
    $('security').onclick = () => { security = !security; changed(); };
    $('more').addEventListener('click', () => { limit += 25; render(); });
    document.addEventListener('keydown', e => {
      if (e.defaultPrevented || e.isComposing || $('issueDetail').open || e.altKey) return;
      const editing = e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' || !editing && !e.ctrlKey && !e.metaKey && e.key === '/') {
        e.preventDefault(); $('query').focus(); $('query').select(); return;
      }
      if (e.ctrlKey || e.metaKey || e.shiftKey || !$('releasePanel').hidden) return;
      if (e.key === 'Escape' && e.target === $('query')) { $('query').blur(); return; }
      if (editing && e.target !== $('query') || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      const cards = [...$('results').children];
      if (!cards.length || !(e.target === $('query') || e.target === document.body || cards.includes(e.target))) return;
      e.preventDefault();
      const pos = cards.indexOf(e.target);
      cards[pos < 0 ? 0 : Math.max(0, Math.min(cards.length - 1, pos + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
    });
    render();
    if (entry && $('results').firstElementChild) $('results').firstElementChild.click();
  } catch (error) {
    $('count').textContent = `Could not load the issue index: ${error.message}.`;
  }
})();
