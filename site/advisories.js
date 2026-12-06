(async () => {
  const $ = id => document.getElementById(id);
  const builds = new Map(window.IGEL.releases.map(r => [r.id,r]));
  const params = new URLSearchParams(location.search);
  const track = $('noticeTrack'), query = $('noticeQuery'), list = $('noticeList'), more = $('moreNotices');
  const labels = {os:'Stable OS',lts:'OS LTS',ums:'UMS'};
  let selected = Object.hasOwn(labels,params.get('track')) ? params.get('track') : '';
  let product = selected ? (selected==='ums'?'ums':'os') : (['os','ums'].includes(params.get('product')) ? params.get('product') : '');
  let version = params.get('version') || '', expanded = false;
  query.value = params.get('q') || '';
  const sort=$('noticeSort');
  if ([...sort.options].some(o=>o.value===params.get('sort'))) sort.value=params.get('sort');
  let limit = 12;
  function el(tag,text,cls) {
    const n = document.createElement(tag); n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function source(label,url) {
    const a = el('a',label); a.href=url; a.target='_blank'; a.rel='noopener'; return a;
  }
  function metadata(row) {
    const meta = el('span','','notice-meta');
    meta.append(el('strong',row.id),el('span',row.severity ? `${row.severity} · ${row.score.toFixed(1)}` : 'Severity not indexed',
      'notice-severity '+(row.severity || '').toLowerCase()));
    return meta;
  }
  function dateRow(row,first) {
    const line=el('span','','notice-meta'), date=first?row.published:row.updated;
    line.append(el('strong',first?'First seen:':'Updated:'));
    if (date) {
      const time=el('time',date); time.dateTime=date; line.append(time);
    } else line.append('Not specified');
    if (first) line.title='First published by IGEL';
    return line;
  }
  function fixStatement(entry) {
    const line=el('span','','notice-statement');
    line.append(el('strong',entry.status==='noFix'?'No fix available':'Not applicable'),' · ',entry.statement);
    return line;
  }
  function productBadges(row) {
    const scope=el('span','','notice-meta');
    for (const key of row.products || row.tracks) {
      const badge=el('span','',`build-badge product-${key}`);
      badge.append(key==='os'?'IGEL OS':'UMS'); scope.append(badge);
    }
    if (!scope.childElementCount) scope.textContent='Product not specified';
    return scope;
  }
  function card(row) {
    const button=el('button','','panel notice-card');
    button.type='button'; button.setAttribute('aria-haspopup','dialog'); button.setAttribute('aria-controls','noticeDialog');
    const first=sort.value.startsWith('first-') || row.updated===row.published || (sort.value==='title' && row.published);
    button.append(metadata(row),el('strong',row.title,'notice-title'),dateRow(row,first));
    if (sort.value==='rating') button.append(productBadges(row));
    button.onclick=()=>{ $('noticeDetail').replaceChildren(detail(row)); $('noticeDialog').showModal(); };
    return button;
  }
  function detail(row) {
    const article = el('article','');
    const heading=el('h3',row.title); heading.id='noticeDetailTitle';
    const scope=productBadges(row);
    scope.prepend(el('strong','Affects:'));
    const header=el('div','','notice-detail-header');
    header.append(heading,scope,metadata(row),dateRow(row,true));
    if (!row.published || row.updated>row.published) header.append(dateRow(row,false));
    article.append(header);
    if (row.summaryExcerpt) {
      article.append(el('h4','Summary'),el('p',row.summaryExcerpt));
    }
    const targets = el('ul','','notice-targets');
    for (const group of row.affectedGroups || []) {
      const li=el('li','','notice-version-row');
      li.append(el('strong',`Affected · ${group.scope}:`));
      for (const version of group.versions) li.append(el('span',version,'affected-version'));
      targets.append(li);
    }
    for (const key of Object.keys(labels)) {
      if (!row.tracks.includes(key==='lts'?'os':key)) continue;
      const named = row.targets.filter(t => t.track===key);
      if (named.length) {
        const groups=new Map();
        for (const t of named) {
          const status=builds.has(t.build)?'Fixed in':t.announced?'Announced (not yet in catalog)':'Named by IGEL (not in catalog)';
          if (!groups.has(status)) {
            const li=el('li','','notice-version-row'); li.append(el('strong',`${labels[key]} · ${status}:`));
            targets.append(li); groups.set(status,li);
          }
          const li=groups.get(status);
          if (builds.has(t.build)) {
            const a=el('a',t.label,'build-badge product-'+(key==='ums'?'ums':'os')); a.href=`timeline.html#${encodeURIComponent(t.build)}`; li.append(a);
          } else if (t.announced) {
            li.append(el('em',t.label,`build-badge announced-build product-${key==='ums'?'ums':'os'}`));
          } else li.append(el('span',t.label));
        }
      } else {
        // Same shape as the other track rows, so "nothing named" reads as an answer for this track
        const li=el('li','','notice-version-row');
        li.append(el('strong',`${labels[key]} · No fix named:`),
          el('span',key==='lts'?'IGEL does not name an LTS base-system build for this notice.':'IGEL does not name a base build for this notice.','notice-none'));
        targets.append(li);
      }
    }
    if (row.components.length) {
      const li=el('li','','notice-version-row');
      li.append(el('strong','App update:'),el('span',`${row.components.join(', ')}. See IGEL’s instructions for the app version.`));
      targets.append(li);
    }
    if (!targets.children.length) targets.append(el('li','No OS 12 or UMS 12 target indexed.'));
    article.append(targets);
    if (row.fixStatements?.length) {
      article.append(el('h4','Exceptions and fix availability'));
      for (const entry of row.fixStatements) article.append(fixStatement(entry));
    }
    if (row.rceCves?.length) {
      article.append(el('h4','Potential remote code execution (RCE)'),
        el('p',`IGEL describes this impact for ${row.rceCves.join(', ')}.`));
    }
    if (row.cves.length) {
      const details=el('details',''); details.append(el('summary',`CVE references (${row.cves.length})`));
      row.cves.forEach((id,i)=>{ if (i) details.append(' · '); details.append(source(id,`https://nvd.nist.gov/vuln/detail/${id}`)); if (row.rceCves?.includes(id)) details.append(' (RCE)'); });
      article.append(details);
    }
    const links = el('p','','notice-links'); links.append(source('Read IGEL notice ↗',row.url));
    if (row.mitigation) links.append(' · ',source('Vendor mitigation ↗',row.url+'#Mitigation'));
    article.append(links); return article;
  }
  try {
    const response = await fetch('api/advisories.json',{cache:'no-cache'});
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    const rows = await response.json();
    function versionPicker() {
      const versions = new Map();
      for (const row of rows) for (const t of row.targets) {
        if ((!product || (t.track==='lts'?'os':t.track)===product) && (!selected || selected===t.track) && !versions.has(t.build))
          versions.set(t.build,{...t,updated:row.updated});
      }
      const ordered = [...versions].sort((a,b)=>(product?0:b[1].updated.localeCompare(a[1].updated)) ||
        b[1].label.localeCompare(a[1].label,'en',{numeric:true}));
      if (!versions.has(version)) version='';
      const box=$('noticeVersions'); box.replaceChildren(); $('noticeVersionField').hidden=!ordered.length;
      function button(label,value,family) {
        const b=el('button',label,family?`chip product-${family}`:'chip'); b.type='button';
        b.setAttribute('aria-pressed',String(value===version)); b.onclick=()=>{version=value;change();}; box.append(b);
      }
      button('Any version','',product);
      ordered.forEach(([id,t],i)=>{
        const family=t.track==='ums'?'ums':'os';
        if (expanded || i<5 || id===version) button(product?t.label:`${family.toUpperCase()} ${t.label}`,id,family);
      });
      if (ordered.length>5) {
        const b=el('button',expanded?'Show fewer versions':'Show more versions','chip'); b.type='button';
        b.setAttribute('aria-expanded',String(expanded)); b.onclick=()=>{expanded=!expanded;versionPicker();box.lastElementChild.focus();}; box.append(b);
      }
    }
    function render() {
      const term = query.value.trim().toLowerCase().replace(/^isn-/,'isn ');
      track.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.value===selected)));
      $('noticeProduct').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.value===product)));
      $('noticeTrackField').hidden=product!=='os';
      const hits = rows.filter(r => (!product || (selected?r.tracks:(r.products || r.tracks)).includes(product)) && (!version || r.targets.some(t=>t.build===version)) &&
        [r.id,r.title,...r.cves,...r.components,r.rceCves?.length?'remote code execution (RCE)':'',...r.targets.flatMap(t=>[t.label,t.build])].join(' ').toLowerCase().includes(term));
      const field=sort.value==='title'?'title':sort.value.startsWith('first-')?'published':'updated';
      const direction=field==='title' || sort.value.endsWith('oldest')?1:-1;
      const byRating=sort.value==='rating';
      hits.sort((a,b)=>(byRating ? (b.score ?? -1)-(a.score ?? -1) : 0) || Number(!a[field])-Number(!b[field]) ||
        direction*(a[field] || '').localeCompare(b[field] || '') || a.id.localeCompare(b.id,'en',{numeric:true}));
      list.replaceChildren();
      list.classList.toggle('notice-grid',byRating);
      const grids=new Map();
      for (const row of hits.slice(0,limit)) {
        if (byRating) { list.append(card(row)); continue; }
        const key=[...(row.products || row.tracks)].sort().join(',');
        if (!grids.has(key)) {
          const section=el('section',''), heading=el('h3',''), grid=el('div','','notice-grid');
          heading.append(productBadges(row));
          section.append(heading,grid); list.append(section); grids.set(key,grid);
        }
        grids.get(key).append(card(row));
      }
      if (hits.length) window.IGELResultCount($('noticeCount'),hits.length,limit);
      else $('noticeCount').textContent='No matching notices.';
      more.hidden=hits.length<=limit;
    }
    function change(rebuild=true) {
      if (rebuild) versionPicker();
      const url=new URL(location.href);
      for (const [key,val] of [['track',selected],['product',selected?'':product],['version',version],['q',query.value.trim()],['sort',sort.value==='newest'?'':sort.value]]) {
        if (val) url.searchParams.set(key,val); else url.searchParams.delete(key);
      }
      history.replaceState(null,'',url); limit=12; render();
    }
    track.querySelectorAll('button').forEach(b => { b.onclick=()=>{selected=b.value;expanded=false;change();}; });
    $('noticeProduct').querySelectorAll('button').forEach(b => { b.onclick=()=>{product=b.value;selected='';expanded=false;change();}; });
    sort.onchange=()=>change(false); query.oninput=()=>change(false); more.onclick=()=>{limit+=12;render();}; versionPicker(); render();
  } catch (error) {
    $('noticeCount').textContent=`Could not load IGEL notices: ${error.message}. Reload to retry.`;
  }
})();
