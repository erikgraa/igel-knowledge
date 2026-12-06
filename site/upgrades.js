(() => {
  const {featured, releases, latest} = window.IGEL;
  const builds = [...releases].sort((a,b) => b.date.localeCompare(a.date));
  const notes = new Map(featured.filter(f => f.upgradeNotes).map(f => [f.id, f.upgradeNotes]));
  const latestIds = new Set([latest.os, latest.osLts, latest.ums]);
  const $ = id => document.getElementById(id);

  function element(tag, text, cls) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  const installed = $('installedBuild'), result = $('compareResult');
  const KEY = 'igel-installed';
  let selectedBuild = '', track = 'os';
  const trackOf = r => r.product === 'ums' ? 'ums' : r.lts ? 'lts' : 'os';
  const TRACK = {os: 'IGEL OS', lts: 'IGEL OS LTS', ums: 'UMS'};
  const matchesPicker = r => trackOf(r) === track;
  const compareVersion = (a,b) => a.label.localeCompare(b.label,'en',{numeric:true});
  const fmt = d => new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function securityFacts({security}) {
    const facts = element('span','','security-facts');
    const total = security.cves.length;
    facts.append(element('b', total ? `${total} named CVE${total===1?'':'s'} fixed` : 'No CVEs named in fix notes'));
    for (const [key,label] of Object.entries({critical:'Critical',high:'High',belowHigh:'below High',notIndexed:'without indexed severity'})) {
      const count = security.severityCounts[key];
      if (count) facts.append(element('span',`${count} ${label}`,`severity-${key}`));
    }
    return facts;
  }
  // Builds between the installed one and the target: feature releases on the way plus builds on the target's line
  const pathTo = (from, target) => builds.filter(r => r.product===from.product && r.lts===from.lts &&
    compareVersion(r,from)>0 && compareVersion(r,target)<=0 && (r.support.line===target.support.line || r.kind==='major')).sort(compareVersion);

  function selectBuild(id) {
    selectedBuild = id;
    for (const button of $('buildChoices').querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.value===id));
    installed.value = [...installed.options].some(o => o.value===id) ? id : '';
    try { if (id) localStorage.setItem(KEY, JSON.stringify({track, id})); } catch (e) {}
    verdict();
  }
  function showTrack(value) {
    track = value;
    $('trackPick').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.value===value));
    const available = builds.filter(matchesPicker);
    fillBuildChoices(installed,available,selectBuild);
    selectBuild(available.some(r => r.id===selectedBuild) ? selectedBuild : '');
  }
  function fillBuildChoices(select, available, choose) {
    select.parentElement.querySelectorAll('button[value]').forEach(b => b.remove());
    select.replaceChildren(new Option('Older builds…',''));
    for (const r of available.slice(0,5)) {
      const button = element('button',r.label);
      button.type = 'button'; button.className = `chip product-${r.product}`; button.value = r.id;
      button.onclick = () => choose(r.id);
      select.before(button);
    }
    available.slice(5).forEach(r => select.add(new Option(r.label,r.id)));
    select.hidden = available.length<=5;
  }
  function announcementHTML(target) {
    const key = target.lts ? 'lts' : target.product;
    return window.IGEL.announcedFixes.filter(a => a.track===key).map(item =>
      `<aside class="announced"><b>Security fix announced for ${esc(target.product.toUpperCase())} ${esc(item.label)}</b> — not in the release catalog yet, so download availability is unverified. ${
        Object.entries(item.notices).map(([id,url]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(id)} ↗</a>`).join(' ')}</aside>`).join('');
  }

  // The answer, first: one verdict, why, and what the update brings
  const VERDICT = {critical:'Update now', recommended:'Update recommended', optional:'Routine update available', skip:'Update available'};
  function verdict() {
    const target = builds.find(r => matchesPicker(r) && latestIds.has(r.id));
    const from = builds.find(r => r.id===selectedBuild);
    const box = $('verdict');
    if (!target) { box.innerHTML = '<p>No build indexed for this track.</p>'; return; }
    if (!from) {
      box.className = 'verdict idle';
      box.innerHTML = `<p class="v-kicker">Latest on ${TRACK[track]}</p><h2>${esc(target.name)}</h2>
        <p class="v-why">Released ${fmt(target.date)}. Pick your installed build above to see whether to update and what you would get.</p>${announcementHTML(target)}`;
      return;
    }
    if (from.id===target.id || compareVersion(target,from)<=0) {
      box.className = 'verdict ok';
      box.innerHTML = `<p class="v-kicker">${esc(from.name)}</p><h2>You’re on the latest build</h2>
        <p class="v-why">No newer ${TRACK[track]} build is indexed. That does not mean every security advisory is resolved — <a href="advisories.html?track=${track}">check advisories</a>.</p>${announcementHTML(target)}`;
      return;
    }
    const path = pathTo(from, target);
    const fixes = path.reduce((n, r) => n + (r.documentedFixCount || 0), 0);
    const cves = new Set(path.flatMap(r => r.security.cves)).size;
    const days = Math.round((Date.parse(target.date) - Date.parse(from.date)) / 864e5);
    const level = target.urgency.level === 'skip' ? 'optional' : target.urgency.level;
    const line = from.support;
    const lineNote = line.status === 'superseded' ? `Your ${esc(line.line)} line is superseded.` :
      line.eos ? `Your ${esc(line.line)} line is estimated to end ${fmt(line.eos)}.` : '';
    box.className = `verdict ${level}`;
    box.innerHTML = `<p class="v-kicker">${esc(from.label)} → ${esc(target.label)} · ${TRACK[track]}</p>
      <h2>${VERDICT[level]}<span>to ${esc(target.label)}</span></h2>
      <p class="v-why">${esc(target.urgency.reasons[0])}${lineNote ? ' ' + lineNote : ''}</p>
      <div class="v-facts">
        <div><b>${path.length}</b><span>newer build${path.length===1?'':'s'} on the way</span></div>
        <div><b>${fixes}</b><span>documented fixes</span></div>
        <div><b>${cves}</b><span>CVE IDs named</span></div>
        <div><b>${days}</b><span>days behind</span></div>
      </div>
      <ol class="v-path">${path.map(r => `<li><span class="d">${fmt(r.date)}</span><b>${esc(r.label)}</b><span>${r.kind==='major'?'Feature release':r.kind==='hotfix'?'Hotfix':'Maintenance'}${r.documentedFixCount?` · ${r.documentedFixCount} fixes`:''}${r.security.cves.length?` · ${r.security.cves.length} CVEs`:''}</span>${notes.has(r.id)?`<a href="upgrades.html?view=notes#${esc(r.id)}">Upgrade notes</a>`:''}</li>`).join('')}</ol>
      ${announcementHTML(target)}
      <div class="rd-links"><button type="button" class="btn primary" id="whyBtn">Why this rating, and fixes by build</button>
        <a class="btn" href="issues.html?release=${encodeURIComponent(target.id)}&kind=fixed&security=1">Fixes in ${esc(target.label)}</a>
        <a class="btn" href="${esc(target.url)}" target="_blank" rel="noopener">Release notes ↗</a></div>`;
    $('whyBtn').onclick = () => {
      $('compareRating').replaceChildren('Update recommendation · ', window.IGELUrgencyBadge(target.urgency.level));
      $('compareDetailTitle').textContent = `${from.label} → ${target.label}`;
      $('compareDialog').showModal(); compare(true);
    };
  }
  let fixIndex;
  async function compare() {
    const from = builds.find(r => r.id===selectedBuild);
    const target = builds.find(r => matchesPicker(r) && latestIds.has(r.id));
    result.replaceChildren();
    if (!from || !target) return;
    result.append(element('h3','Why this rating?'));
    const why = element('ul'); for (const reason of target.urgency.reasons) why.append(element('li',reason)); result.append(why);
    result.append(element('h3','Fixes in the target build'),securityFacts(target));
    const range = pathTo(from, target);
    if (!range.some(r => r.id===target.id)) {
      result.append(element('p','The most recently dated build is not a higher version. No forward update comparison is available.'));
      return;
    }
    result.append(element('h3','Builds on the way'), element('p','Fixes are attributed to the build that documents them, not assumed to carry forward.'));
    const waiting = element('p','Loading documented fixes…'); result.append(waiting);
    let fixes;
    try {
      fixIndex ??= fetch('api/issues.json').then(response => {
        if (!response.ok) throw Error(`HTTP ${response.status}`);
        return response.json();
      }).then(data => data.issues.filter(i => i.kind==='fixed'));
      fixes = await fixIndex;
    } catch (error) {
      fixIndex = undefined;
      waiting.textContent = `Could not load documented fixes: ${error.message}. `;
      const retry = element('button','Retry'); retry.onclick = () => compare(); waiting.append(retry);
      return;
    }
    if (!waiting.isConnected) return;
    waiting.remove();
    for (const r of range.reverse()) {
      const group = document.createElement('details');
      const rows = fixes.filter(i => i.releases.includes(r.id) && !i.archivedSources?.[r.id]);
      group.append(element('summary',`${r.id===target.id?'Upgrade target: ':''}${r.name} · ${rows.length} indexed fixes`));
      if (r.highlights?.length) group.append(element('p','Highlights: '+r.highlights.join('; ')));
      for (const fix of rows.slice(0,3)) group.append(element('p', fix.text));
      const fixLink = element('a','Browse fixes'); fixLink.href=`issues.html?release=${encodeURIComponent(r.id)}&kind=fixed&security=1`;
      const source = element('a','Official release notes ↗'); source.href=r.url; source.target='_blank'; source.rel='noopener';
      group.append(fixLink,' · ',source);
      for (const tip of notes.get(r.id) || []) group.append(element('p',tip));
      result.append(group);
    }
  }
  installed.onchange = () => selectBuild(installed.value);
  $('trackPick').onclick = e => { const b = e.target.closest('button'); if (b && b.value!==track) { selectedBuild = ''; showTrack(b.value); } };
  // Start from the remembered build (this browser only), else the plain latest-on-track answer
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (saved && builds.some(r => r.id===saved.id && trackOf(r)===saved.track)) { selectedBuild = saved.id; showTrack(saved.track); }
  else showTrack('os');
  /* ---------- upgrade notes: one checklist ---------- */
  // A note's kind is inferred from its wording, so each can be tagged at a glance
  const KINDS = [
    ['rollback', 'Rollback', /downgrad|roll(?:ing)? ?back/i],
    ['backup', 'Back up first', /back ?up/i],
    ['after', 'After updating', /\b(?:restart|after updating|after installation)\b/i],
    ['compat', 'Check compatibility', /\bsupport|\brequires?\b|must be/i],
  ];
  const kindsOf = text => { const k = KINDS.filter(([, , re]) => re.test(text)); return k.length ? k : [['before', 'Before updating']]; };
  const CHECKS = 'igel-note-checks';
  const checks = (() => { try { return JSON.parse(localStorage.getItem(CHECKS) || '{}'); } catch (e) { return {}; } })();
  const saveChecks = () => { try { localStorage.setItem(CHECKS, JSON.stringify(checks)); } catch (e) {} };
  // General advice that applies to every UMS update, not to one build
  const GENERAL = {product: 'ums', text: 'Back up the UMS database and certificates, including their private keys, and verify that you can restore them. If UMS runs in a virtual machine, a snapshot allows quick rollback, but it does not replace the backups or capture a database hosted on another server.'};
  const allNotes = builds.filter(r => notes.has(r.id)).flatMap(r => notes.get(r.id).map((text, i) => ({r, text, key: `${r.id}#${i}`})));
  let notesProduct = '';

  for (const [key, label] of Object.entries(TRACK)) {
    const group = document.createElement('optgroup'); group.label = label;
    builds.filter(r => trackOf(r)===key).forEach(r => group.append(new Option(r.label, r.id)));
    $('notesFrom').append(group);
  }
  // Notes on builds after the installed one, up to the latest on its track, apply to this upgrade
  const applies = (n, from) => {
    if (!from || trackOf(n.r)!==trackOf(from)) return false;
    const target = builds.find(r => trackOf(r)===trackOf(from) && latestIds.has(r.id));
    return compareVersion(n.r, from) > 0 && (!target || compareVersion(n.r, target) <= 0);
  };
  function noteItem(n, on) {
    const tags = kindsOf(n.text).map(([kind, label]) => `<span class="ntag ${kind}">${label}</span>`).join('');
    const r = n.r;
    return `<li class="note-item${on ? ' applies' : ''}" data-build="${r ? esc(r.id) : ''}" id="${r ? esc(r.id) : 'general'}-note">
      <input type="checkbox" data-key="${esc(n.key)}"${checks[n.key] ? ' checked' : ''} aria-label="Done">
      <div><div class="note-meta">${tags}${r ? `<b>${esc(r.name)}</b><span>${fmt(r.date)}</span>` : '<b>Every UMS update</b>'}</div>
      <p>${esc(n.text)}</p>
      ${r ? `<div class="note-links"><a href="${esc(r.url)}" target="_blank" rel="noopener">Release notes ↗</a>${r.product!=='icg' ? `<a href="timeline.html#${esc(r.id)}">On the timeline →</a>` : ''}</div>` : ''}</div></li>`;
  }
  function renderNotes() {
    const from = builds.find(r => r.id===$('notesFrom').value);
    const product = from ? from.product : notesProduct;
    $('notesProduct').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.value===product));
    const shown = allNotes.filter(n => !product || n.r.product===product);
    const general = (!product || product==='ums') ? [{...GENERAL, key: 'general-ums'}] : [];
    if (!from) {
      $('notesSummary').textContent = `${shown.length + general.length} notes across ${new Set(shown.map(n => n.r.id)).size} builds, newest first.`;
      $('notesList').innerHTML = [...general, ...shown].map(n => noteItem(n, false)).join('');
      $('notesOther').innerHTML = '';
    } else {
      const mine = shown.filter(n => applies(n, from)), rest = shown.filter(n => !applies(n, from));
      const gen = from.product==='ums' ? general : [];
      $('notesSummary').innerHTML = mine.length + gen.length
        ? `<b>${mine.length + gen.length} note${mine.length + gen.length === 1 ? '' : 's'}</b> on your path from ${esc(from.label)} to the latest ${TRACK[trackOf(from)]} build.`
        : `<b>No build-specific notes</b> on your path from ${esc(from.label)}. Still read the release notes of the target build.`;
      $('notesList').innerHTML = [...gen, ...mine].map(n => noteItem(n, true)).join('');
      $('notesOther').innerHTML = rest.length ? `<details class="notes-rest"><summary>Other notes (${rest.length})</summary><ol class="notes-list">${rest.map(n => noteItem(n, false)).join('')}</ol></details>` : '';
    }
    const hash = location.hash.slice(1);
    const target = hash && document.querySelector(`.note-item[data-build="${CSS.escape(hash)}"]`);
    if (target) { target.closest('details')?.setAttribute('open', ''); target.classList.add('flash'); target.scrollIntoView({block: 'center'}); }
  }
  $('notesProduct').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    notesProduct = b.value;
    const from = builds.find(r => r.id===$('notesFrom').value);
    if (from && b.value && from.product!==b.value) $('notesFrom').value = '';
    if (b.value==='' ) $('notesFrom').value = '';
    renderNotes();
  };
  $('notesFrom').onchange = renderNotes;
  document.querySelector('.upgrade-notes').addEventListener('change', e => {
    const box = e.target.closest('input[data-key]'); if (!box) return;
    if (box.checked) checks[box.dataset.key] = true; else delete checks[box.dataset.key];
    saveChecks();
  });
  // Plain-text checklist for a change ticket: the notes on the path, or all visible notes
  $('copyChecklist').onclick = async () => {
    const items = [...document.querySelectorAll('#notesList .note-item')];
    const from = builds.find(r => r.id===$('notesFrom').value);
    const head = from ? `Upgrade checklist: ${from.name} → latest ${TRACK[trackOf(from)]}` : 'IGEL upgrade notes';
    const lines = items.map(li => `${li.querySelector('input').checked ? '[x]' : '[ ]'} ${li.querySelector('.note-meta b').textContent}: ${li.querySelector('p').textContent}`);
    const button = $('copyChecklist');
    try { await navigator.clipboard.writeText([head, '', ...lines, '', 'Source: IGEL Knowledge (unofficial)'].join('\n')); button.textContent = 'Copied ✓'; }
    catch (e) { button.textContent = 'Copy failed'; }
    setTimeout(() => button.textContent = 'Copy checklist', 1800);
  };
  // Start from a linked build (#id), else the build remembered on "My build → latest"
  function followLink() {
    const linked = builds.find(r => '#'+r.id === location.hash);
    if (!linked) return false;
    // A linked note must be visible: drop an "upgrading from" build of another track
    const from = builds.find(r => r.id===$('notesFrom').value);
    if (from && trackOf(from)!==trackOf(linked)) $('notesFrom').value = '';
    notesProduct = linked.product;
    return true;
  }
  if (!followLink() && saved && builds.some(r => r.id===saved.id)) $('notesFrom').value = saved.id;
  renderNotes();
  window.addEventListener('hashchange', () => { followLink(); renderNotes(); });
})();
