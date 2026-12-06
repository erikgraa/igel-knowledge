(() => {
  const {featured, releases, latest} = window.IGEL;
  const builds = [...releases].sort((a,b) => b.date.localeCompare(a.date));
  const notes = new Map(featured.filter(f => f.upgradeNotes).map(f => [f.id, f.upgradeNotes]));
  const latestIds = new Set([latest.os, latest.osLts, latest.ums]);
  const $ = id => document.getElementById(id);
  const products = [...$('upgradeProducts').querySelectorAll('button')], version = $('upgradeVersion'), notesOnly = $('upgradeNotesOnly');
  const pressed = button => button.getAttribute('aria-pressed') === 'true';
  const list = $('upgradeList'), more = $('moreUpgrades');
  let expanded = false;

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
  const matchesTrack = (r,picker) => r.product!=='os' || pressed($(picker).querySelector(`[value="${r.lts?'lts':'stable'}"]`));
  function setTrack(picker,value) {
    $(picker).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.value===value)));
  }
  function bindTrack(picker,refresh) {
    for (const b of $(picker).querySelectorAll('button')) b.onclick = () => {
      if (!pressed(b)) { setTrack(picker,b.value); refresh(); }
    };
  }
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
  function badge(r) {
    const card = document.createElement('details'), head = document.createElement('summary');
    card.className = `upgrade-stop ${r.product}`;
    card.name = 'upgrade-build'; card.id = r.id;
    const tips = notes.get(r.id) || [];
    const state = r.support?.status;
    const label = element('span', state === 'lts' ? 'LTS line' : state ? `${state} line` : 'Support not assessed');
    label.className = `pill ${state || ''}`;
    head.append(label, element('strong', r.name), element('small',
      tips.length ? `${tips.length} upgrade note${tips.length===1?'':'s'}` : 'Release notes only'));
    card.append(head);
    if (tips.length) {
      const ul = document.createElement('ul');
      tips.forEach(t => ul.append(element('li', t)));
      card.append(ul);
    } else card.append(element('p', 'No upgrade precaution is indexed for this build. Check the official notes before upgrading.'));
    const source = element('a', 'Official release notes →');
    source.href = r.url; source.target = '_blank'; source.rel = 'noopener'; card.append(source);
    return card;
  }
  let eligible = [], noteBuild = '';
  function chooseNoteBuild(id) {
    noteBuild = id;
    version.value = [...version.options].some(o => o.value===id) ? id : '';
    $('notesBuildChoices').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.value===id)));
    expanded = false;
    render();
  }
  function refreshNotes() {
    const product = products.find(pressed).value;
    $('umsBackup').hidden = product!=='ums';
    $('notesTrackPicker').hidden = product!=='os';
    eligible = builds.filter(r => r.product===product && matchesTrack(r,'notesTrackPicker') &&
      (!pressed(notesOnly) || notes.has(r.id)));
    fillBuildChoices(version,eligible,chooseNoteBuild);
    chooseNoteBuild(eligible.some(r => r.id===noteBuild) ? noteBuild : '');
  }
  function render() {
    const matches = noteBuild ? eligible.filter(r => r.id===noteBuild) : eligible;
    let recent = matches;
    if (!noteBuild) {
      if (pressed(notesOnly)) {
        recent = [matches.find(r => r.product === 'os' && !r.lts), matches.find(r => r.lts),
          matches.find(r => r.product === 'ums')].filter(Boolean);
      } else recent = matches.filter(r => latestIds.has(r.id));
    }
    const hidden = matches.length - recent.length;
    const visible = expanded ? matches : recent;
    const lts = visible.find(r => r.lts && notes.has(r.id)) || visible.find(r => r.lts);
    if (lts && visible.indexOf(lts) > 1) {
      visible.splice(visible.indexOf(lts), 1);
      visible.splice(1, 0, lts);
    }
    more.hidden = !hidden;
    more.textContent = expanded ? 'Show fewer' : `Show more (${hidden} older builds)`;
    more.setAttribute('aria-expanded', String(expanded));
    $('upgradeCount').textContent = visible.length ? `${visible.length} of ${matches.length} matching builds` :
      hidden ? 'No latest build matches these filters. Show more to see other matches.' : 'No builds match these filters.';
    list.replaceChildren(...visible.map(badge));
    if (noteBuild) list.firstElementChild.open = true;
  }
  function openLinkedBuild() {
    const target = builds.find(r => '#'+r.id === location.hash);
    if (!target) return;
    products.forEach(p => p.setAttribute('aria-pressed',String(p.value===target.product)));
    if (target.product==='os') setTrack('notesTrackPicker',target.lts?'lts':'stable');
    notesOnly.setAttribute('aria-pressed', String(notes.has(target.id)));
    noteBuild = target.id; refreshNotes(); $(target.id).scrollIntoView();
  }
  more.onclick = () => { expanded = !expanded; render(); };
  for (const button of products) button.onclick = () => {
    products.forEach(p => p.setAttribute('aria-pressed',String(p===button)));
    refreshNotes();
  };
  notesOnly.onclick = () => { notesOnly.setAttribute('aria-pressed',String(!pressed(notesOnly))); refreshNotes(); };
  bindTrack('notesTrackPicker',refreshNotes);
  $('allNoteBuilds').onclick = () => chooseNoteBuild('');
  version.onchange = () => chooseNoteBuild(version.value);
  window.addEventListener('hashchange', openLinkedBuild);
  refreshNotes(); openLinkedBuild();
})();
