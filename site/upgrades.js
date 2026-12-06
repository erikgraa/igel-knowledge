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
  let selectedBuild = '', selectedProduct = 'os';
  const matchesTrack = (r,picker) => r.product!=='os' || pressed($(picker).querySelector(`[value="${r.lts?'lts':'stable'}"]`));
  function setTrack(picker,value) {
    $(picker).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.value===value)));
  }
  function bindTrack(picker,refresh) {
    for (const b of $(picker).querySelectorAll('button')) b.onclick = () => {
      if (!pressed(b)) { setTrack(picker,b.value); refresh(); }
    };
  }
  const matchesPicker = r => r.product===selectedProduct && matchesTrack(r,'compareTrackPicker');
  const compareVersion = (a,b) => a.label.localeCompare(b.label,'en',{numeric:true});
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
  function buildPair(from, to) {
    const pair = element('span','','build-pair');
    pair.append(element('b',`From: ${from.label}`,'build-from'), ' → ', element('b',`To: ${to.label}`,'build-to'));
    return pair;
  }
  function targetCard(r, from) {
    const card = element(from?'button':'div','');
    card.className = `compare-target ${r.product}`;
    const track = r.lts ? 'IGEL OS 12 LTS' : r.product==='os' ? 'IGEL OS 12' : 'UMS 12';
    const title = !from ? 'Latest on track' : compareVersion(r,from)<0 ? 'Review track' :
      from.id===r.id ? 'No newer build indexed' : {
        critical:'Prioritize this update',recommended:'Update recommended',optional:'Plan a routine update',skip:'Review newer build'
      }[r.urgency.level];
    const upgrade = from && compareVersion(r,from)>0;
    card.append(element('small',`${title} · ${track}`), from ? buildPair(from,r) : element('strong',r.name));
    if (from) {
      if (upgrade) {
        card.dataset.rating = r.urgency.level;
        card.prepend(window.IGELUrgencyBadge(r.urgency.level));
        if (r.product==='ums') {
          const feature = builds.filter(b => b.product==='ums' && b.kind==='major' && b.highlights?.length &&
            compareVersion(b,from)>0 && compareVersion(b,r)<=0).sort(compareVersion).pop();
          if (feature) card.append(element('span',`Introduced in ${feature.label}: ${feature.highlights[0]}`));
          else if (r.kind==='patch') card.append(element('span','Maintenance update on the target line'));
        }
        card.append(securityFacts(r));
      }
      card.type='button'; card.setAttribute('aria-haspopup','dialog'); card.setAttribute('aria-controls','compareDialog');
      card.append(element('span',`Released: ${r.date}`),element('span','View assessment and sources →','compare-action'));
      card.onclick=()=>{
        $('compareRating').replaceChildren('Update recommendation');
        if (upgrade) $('compareRating').append(' · ',window.IGELUrgencyBadge(r.urgency.level));
        $('compareDetailTitle').replaceChildren(`IGEL ${r.product.toUpperCase()} `,buildPair(from,r));
        $('compareDialog').showModal(); compare(true);
      };
    }
    return card;
  }
  function selectBuild(id) {
    selectedBuild = id;
    for (const button of $('buildChoices').querySelectorAll('button')) {
      button.setAttribute('aria-pressed',String(button.value===id));
    }
    installed.value = [...installed.options].some(o => o.value===id) ? id : '';
    compare();
  }
  function showProduct(product) {
    selectedProduct = product;
    $('compareTrackPicker').hidden = product!=='os';
    const available = builds.filter(matchesPicker);
    for (const tab of $('compareProducts').querySelectorAll('button')) {
      tab.setAttribute('aria-pressed', String(tab.value===product));
    }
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
  let fixIndex;
  function announcements(target) {
    const section = document.createDocumentFragment();
    const track = target.lts?'lts':target.product;
    for (const item of window.IGEL.announcedFixes.filter(a => a.track===track)) {
      const box = element('aside','','notice-statement');
      box.append(element('strong','Announced security fix in '),
        element('em',`${target.product.toUpperCase()} ${item.label}`,`build-badge announced-build product-${target.product}`),
        element('p','Not yet in the release catalog. Download availability is unverified.'));
      for (const [id,url] of Object.entries(item.notices)) {
        const link = element('a',id); link.href=url; link.target='_blank'; link.rel='noopener';
        box.append(link,' ');
      }
      section.append(box);
    }
    return section;
  }
  async function compare(showDetails=false) {
    const from = builds.find(r => r.id===selectedBuild);
    result.replaceChildren();
    const target = builds.find(r => matchesPicker(r) && latestIds.has(r.id));
    $('compareAnnouncements').replaceChildren(announcements(target));
    if (!from) {
      $('compareTargets').replaceChildren(...builds.filter(r => matchesPicker(r) && latestIds.has(r.id)).map(r => targetCard(r)));
      return;
    }
    if (!showDetails) {
      $('compareTargets').replaceChildren(targetCard(target,from));
      return;
    }
    const notices = element('a','Security advisories for this track');
    notices.href='advisories.html?track='+(from.lts?'lts':from.product);
    if (compareVersion(target,from)>0) result.append(element('h3','Fixes in the target build'),securityFacts(target));
    result.append(notices);
    result.append(announcements(target));
    if (from.id===target.id) {
      result.append(element('p','No newer build is indexed on this track. That does not mean all security advisories are resolved.'));
      return;
    }
    result.append(element('h3','Why this rating?'));
    for (const reason of target.urgency.reasons) result.append(element('p',reason));
    if (from.support.status==='superseded' || from.support.eos) {
      const support = element('a',`Installed line: ${from.support.status}${from.support.eos?' · estimated end '+from.support.eos:''}`);
      support.href=`support.html#${from.product}-${from.support.line}`;
      result.append(support);
    }
    const track = builds.filter(r => r.product===from.product && r.lts===from.lts);
    const range = track.filter(r => compareVersion(r,from)>0 && compareVersion(r,target)<=0 &&
      (r.support.line===target.support.line || r.kind==='major')).sort(compareVersion);
    if (!range.some(r => r.id===target.id)) {
      result.append(element('p','The most recently dated build is not a higher version. No forward update comparison is available.'));
      return;
    }
    result.append(element('p','Includes intervening feature releases and builds on the destination line. Fixes are attributed to the build that documents them, not assumed to carry forward.'));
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
      const retry = element('button','Retry'); retry.onclick = () => compare(true); waiting.append(retry);
      return;
    }
    if (!waiting.isConnected) return;
    waiting.remove();
    for (const r of range.reverse()) {
      const group = document.createElement('details');
      const rows = fixes.filter(i => i.releases.includes(r.id) && !i.archivedSources?.[r.id]);
      group.append(element('summary',`${r.id===target.id?'Upgrade target: ':''}${r.name} · ${rows.length} indexed fixes`));
      if (r.highlights?.length) group.append(element('p','Highlights: '+r.highlights.join('; ')));
      const samples = new Set(rows.map(fix => fix.text));
      for (const item of (r.lesserHighlights || []).filter(item => !samples.has(item.text)).slice(0,2)) {
        const ref = element('a',`${item.area}: ${item.text}`);
        ref.href = item.source; ref.target = '_blank'; ref.rel = 'noopener';
        const para = document.createElement('p'); para.append(ref); group.append(para);
      }
      for (const fix of rows.slice(0,2)) group.append(element('p', fix.text));
      const fixLink = element('a','Browse fixes'); fixLink.href=`issues.html?release=${encodeURIComponent(r.id)}&kind=fixed&security=1`;
      const source = element('a','Official release notes'); source.href=r.url; source.target='_blank'; source.rel='noopener';
      group.append(fixLink,' · ',source);
      for (const tip of notes.get(r.id) || []) group.append(element('p',tip));
      result.append(group);
    }
  }
  installed.onchange = () => selectBuild(installed.value);
  bindTrack('compareTrackPicker',() => showProduct('os'));
  for (const button of $('compareProducts').querySelectorAll('button')) {
    button.onclick = () => { if (!pressed(button)) showProduct(button.value); };
  }
  showProduct('os');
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
