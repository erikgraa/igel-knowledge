// Build detail: what is open on one build, what upgrading closes, and what to read first.
// Used by My estate (index.html) for the selected tracked build.
(() => {
  const B = window.IGELBuilds, {el} = B;
  const releaseLink = (x, text) => {
    const a = el('a', text || B.label(x)); a.href = `release.html?id=${encodeURIComponent(x.id)}`; return a;
  };

  function noticeRows(build, rows, target) {
    const wrap = el('div', '', 'box matrix-wrap');
    const table = el('table', '', 'dtable');
    const tr = el('tr');
    for (const h of ['Notice', 'Severity', 'Fix named', target ? `In ${B.label(target)}` : '']) if (h) tr.append(el('th', h));
    const thead = el('thead'); thead.append(tr); table.append(thead);
    const tb = el('tbody');
    for (const s of rows) {
      const row = el('tr'), n = s.notice;
      const c1 = el('td'); const a = el('a', n.title); a.href = n.url; a.target = '_blank'; a.rel = 'noopener';
      c1.append(el('span', n.id.replace('ISN ', ''), 'id'), a);
      const c2 = el('td'); c2.append(B.severity(n));
      const c3 = el('td'); c3.append(s.fix ? B.buildChip(s.fix, build.product) : el('span', s.note, 'muted'));
      row.append(c1, c2, c3);
      if (target) {
        const t = B.noticeStatus(target, n);
        const c4 = el('td');
        c4.append(B.statusTag(t));
        row.append(c4);
      }
      tb.append(row);
    }
    table.append(tb); wrap.append(table);
    return wrap;
  }

  function stat(n, text, cls) {
    const s = el('div', '', cls || '');
    s.append(el('b', String(n)), el('span', text));
    return s;
  }

  async function render(build) {
    const [idx, notices] = await Promise.all([B.load('issues'), B.load('advisories')]);
    const S = B.summary(build, notices), {track, target, upToDate, open, unnamed, closed} = S;
    const range = B.onTrack(track).filter(x => B.cmp(x, build) > 0 && B.cmp(x, target) <= 0).sort(B.cmp);
    const rangeIds = new Set(range.map(x => x.id));
    const fixesSince = new Set(idx.issues.filter(i => i.kind === 'fixed' && i.releases.some(id => rangeIds.has(id))).map(i => i.id)).size;
    const notes = range.flatMap(x => (window.IGEL.featured.find(f => f.id === x.id)?.upgradeNotes || []).map(text => ({x, text})));
    const knownInTarget = idx.issues.filter(i => i.kind !== 'fixed' && i.releases.includes(target.id)).length;

    const out = el('div', '', 'check-answer');
    const verdict = el('div', '', `verdict ${open.length ? 'bad' : unnamed.length ? 'warn' : 'ok'}`);
    const strong = el('strong');
    if (upToDate) {
      strong.textContent = `${B.label(build)} is the latest ${B.NAME[track]} build in the catalog.`;
      verdict.append(strong);
      if (open.length) verdict.append(` ${open.length} notice${open.length === 1 ? ' names a fix' : 's name fixes'} not yet in the catalog.`);
      if (unnamed.length) verdict.append(` ${unnamed.length} newer notice${unnamed.length === 1 ? ' has' : 's have'} no fix yet for this product.`);
    } else {
      strong.textContent = open.length ? `${open.length} security notice${open.length === 1 ? ' is' : 's are'} not fixed in ${B.label(build)}.` :
        `No security notice names a fix newer than ${B.label(build)}.`;
      verdict.append(strong, ' Latest on this track: ', releaseLink(target), ` (${range.length} newer build${range.length === 1 ? '' : 's'}).`);
      if (open.length) verdict.append(` Upgrading closes ${closed.length} of ${open.length}.`);
    }
    out.append(verdict);

    const kpis = el('div', '', 'kpis');
    kpis.append(stat(open.length, 'open on this build', open.length ? 'bad' : ''),
      stat(upToDate ? '–' : fixesSince, 'documented fixes since'),
      stat(upToDate ? '–' : notes.length, 'upgrade precautions'),
      stat(knownInTarget, `known issues in ${B.label(target)}`));
    out.append(kpis);

    if (open.length) out.append(el('h3', 'Open on this build', 'sect'), noticeRows(build, open, upToDate ? null : target));
    if (unnamed.length) {
      const d = el('details', '', 'earlier');
      d.open = !open.length;
      d.append(el('summary', `No fix yet (${unnamed.length})`), noticeRows(build, unnamed));
      out.append(d);
    }
    if (notes.length) {
      out.append(el('h3', 'Read before upgrading', 'sect'));
      const ul = el('ul', '', 'panel notes');
      for (const {x, text} of notes) { const li = el('li'); li.append(releaseLink(x), ': ', text); ul.append(li); }
      out.append(ul);
    }
    const actions = el('div', '', 'ractions');
    if (!upToDate) { const a = releaseLink(target, `Open ${B.label(target)}`); a.className = 'btn primary'; actions.append(a); }
    const own = releaseLink(build, `Open ${B.label(build)}`); own.className = 'btn'; actions.append(own);
    
    out.append(actions);
    out.append(el('p', 'Based on the fix builds IGEL names in its security notices and the indexed release notes. Not a device assessment.', 'callout'));
    return out;
  }

  window.IGELCheck = {render};
})();
