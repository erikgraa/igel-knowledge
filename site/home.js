(function () {
const {releases, cloudReleases, latest, support} = window.IGEL;
const featured = [...window.IGEL.featured].sort((a,b) => b.date.localeCompare(a.date));
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const NAME = {os:'IGEL OS', ums:'UMS', icg:'IGEL Cloud Gateway'};
const areaIcon = area => /security|boot|certific|smartcard|login|sso/i.test(area) ? '🔐'
  : /wifi|bluetooth|network|proxy/i.test(area) ? '📶' : /cloud|icg/i.test(area) ? '☁️'
  : /audio/i.test(area) ? '🔊' : /power/i.test(area) ? '🔋' : /install|app management/i.test(area) ? '📦'
  : /automation|config|admin/i.test(area) ? '⚙️' : /accessibility/i.test(area) ? '♿' : '🖥️';
const fmt = d => new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const params = new URLSearchParams(location.search);
const isFeatured = params.get('view')==='featured';
const product = params.get('product');
let filter = Object.hasOwn(NAME,product) && (isFeatured || product!=='icg') ? product : 'all', cur = featured[0], idx = 0;
const STATUS = {current:'Current', lts:'LTS', maintained:'Maintained', superseded:'Superseded', supported:'Supported', ending:'Ending', ended:'Ended'};
const pill = s => `<span class="pill ${s}" title="Support status (derived, see Support page)">${STATUS[s]}</span>`;
const lineOf = r => support.lines.find(L => L.product===r.product && L.line===r.version.split('.').slice(0,2).map(Number).join('.'));

/* Ended generations remain on the Support page. */
function renderAlerts(){
  const dd = d => Math.round((Date.parse(d)-Date.parse(support.asOf))/864e5);
  const hits = support.generations.filter(g => g.end && (filter==='all' || g.product===filter) && dd(g.end)>=0 && dd(g.end)<365 && g.status!=='ended');
  $('eosAlerts').innerHTML = hits.map(g => `<a class="eos-alert ending" href="support.html#${g.product}">⏳ <b>${esc(g.name)}</b> maintenance ends ${fmt(g.end)} (in ${dd(g.end)} days) <span>Support dates →</span></a>`).join('');
}

/* ---------- latest strip ---------- */
const byId = Object.fromEntries([...releases,...cloudReleases].map(r => [r.id, r]));
const KIND = {major:'feature release', patch:'maintenance', hotfix:'hotfix build'};
function renderLatest(){
  const cards = [['os','IGEL OS'],['osLts','IGEL OS LTS'],['ums','UMS']]
    .filter(([k]) => latest[k] && (filter==='all' || k.startsWith(filter)));
  $('latest').innerHTML = cards.map(([k,title]) => {
    const r = byId[latest[k]], p = r.product;
    const estimatedEnd = k==='osLts' && lineOf(r)?.eos;
    const important = ['critical','recommended'].includes(r.urgency.level);
    const maintenance = p==='ums' && r.kind==='patch' && !important;
    const deck = featured.find(f => f.id===r.id) || featured.find(f =>
      f.product===p && (p!=='os' || byId[f.id].lts===r.lts));
    const href = `index.html?view=featured&product=${p}${deck?'#'+deck.id:''}`;
    // One label style for every status; the estimated LTS end is plain text, not another badge
    const tags = [
      important && `<span class="stag ${esc(r.urgency.level)}">${r.urgency.level==='critical' ? 'Critical update' : 'Recommended update'}</span>`,
      maintenance && '<span class="stag">Maintenance</span>',
      r.kind==='major' && '<span class="stag">Feature release</span>',
    ].filter(Boolean).join('');
    return `<a class="lcard ${p}" href="${esc(href)}">
      <small>${title}</small><b>${esc(r.label)}</b>
      <span class="meta">${fmt(r.date)}${estimatedEnd ? ` · LTS until <time datetime="${esc(estimatedEnd)}">${fmt(estimatedEnd)}</time>` : ''}</span>
      ${tags ? `<span class="stags">${tags}</span>` : ''}
    </a>`;
  }).join('');
  $('latest').previousElementSibling.hidden = !cards.length;
}

function syncFilters(){
  $('filters').querySelectorAll('.chip').forEach(b=>b.classList.toggle('active',b.dataset.f===filter));
  for (const a of document.querySelectorAll('.subpages a')) {
    const url = new URL(a.href);
    if (filter==='all' || (filter==='icg' && !url.searchParams.has('view'))) url.searchParams.delete('product');
    else url.searchParams.set('product',filter);
    a.href=url.href;
  }
}
syncFilters();
renderAlerts();
$('filters').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  filter = b.dataset.f;
  syncFilters(); renderAlerts();
  const url=new URL(location.href);
  if (filter==='all') url.searchParams.delete('product'); else url.searchParams.set('product',filter);
  history.replaceState(null,'',url);
  if (!isFeatured) return renderLatest();
  showOlder = false;
  if (filter!=='all' && cur.product!==filter) return select(featured.find(f => f.product===filter));
  renderGroups();
});
if (!isFeatured) { renderLatest(); return; }

/* ---------- featured groups ---------- */
let showOlder = false;
function renderGroups(){
  $('allFeatures').href = filter === 'all' ? 'features.html' : `features.html?product=${filter}`;
  const prods = Object.keys(NAME).filter(p => filter==='all' || filter===p);
  const available = featured.filter(f => prods.includes(f.product));
  const pinned = [available.includes(cur) && cur, available.find(f => byId[f.id]?.lts)].filter(Boolean);
  const chosen = new Set([...new Set([...pinned, ...available])].slice(0,5));
  const recent = available.filter(f => chosen.has(f));
  const toggle = $('olderHighlights');
  toggle.hidden = available.length <= recent.length;
  toggle.setAttribute('aria-expanded', showOlder);
  toggle.textContent = showOlder ? 'Show fewer releases' : `Show older releases (${available.length-recent.length})`;
  const visible = showOlder ? available : recent;
  $('groups').className = 'groups' + (prods.length===1 ? ' single' : '');
  $('groups').innerHTML = prods.map(p => {
    const list = visible.filter(f => f.product===p);
    if (!list.length) return '';
    const total = releases.filter(r => r.product===p && r.kind!=='hotfix').length;
    return `<div class="grp ${p}"><h3>${NAME[p]} <small>${available.filter(f => f.product===p).length} featured · ${p==='icg' ? `${cloudReleases.length} catalogued releases` : `${total} releases · <a href="timeline.html#${p}">timeline →</a>`}</small></h3><p><a href="features.html?product=${p}">Read the ${NAME[p]} feature rundown →</a></p><div class="row">${
      list.map(f => `<button class="rel${f.id===cur.id?' active':''}" data-id="${f.id}"><b>${esc(byId[f.id].name || `${NAME[p]} ${f.version}`)}</b><small>${fmt(f.date)}</small><div class="n">${f.slides.length} headlines ${lineOf(f) ? pill(lineOf(f).status) : ''}</div></button>`).join('')
    }</div></div>`;
  }).join('');
}
$('olderHighlights').onclick = () => { showOlder = !showOlder; renderGroups(); };
$('groups').addEventListener('click', e => {
  const b = e.target.closest('.rel'); if (b) select(featured.find(f => f.id===b.dataset.id));
});

/* ---------- deck ---------- */
const hl = code => code.split('\n').map(l => /^\s*#/.test(l) ? `<span class="c">${esc(l)}</span>` : esc(l)).join('\n');
function snippet({label, code}){
  if (label === 'PowerShell' || (label === 'IMI API' && /\bInvoke-RestMethod\b/.test(code))) return window.IGELSnippets.terminal(hl(code));
  return window.IGELSnippets.menuGuide({label, code}, cur.product)?.outerHTML ?? `<pre>${hl(code)}</pre>`;
}
function select(f, slide){
  cur = f; idx = 0;
  $('deck').className = 'deck ' + f.product;
  $('relTitle').innerHTML = `<span class="tag ${f.product}">${f.product.toUpperCase()}</span>${NAME[f.product]} ${f.version}`;
  const L = lineOf(f);
  $('relDate').innerHTML = `Released ${fmt(f.date)}` + (L ? ` ${pill(L.status)} · Latest in line: ${esc(L.latestBuild)}${L.eos ? ` · Estimated end: ${fmt(L.eos)}` : ''} · <a href="support.html#${esc(L.id)}">Support details</a>` : '');
  const N = f.slides.length + 1;
  if (byId[f.id].urgency) $('relDate').append(window.IGELUrgency(byId[f.id]));
  $('highlightBadges').innerHTML = f.slides.map((s,i) => `<button class="chip" data-go="${i+1}" aria-controls="deck"><span aria-hidden="true">${areaIcon(s.area)}</span> ${esc(s.title)}</button>`).join('');
  $('slides').innerHTML = f.slides.map((s,i) => `<article class="slide" data-i="${i+1}" data-s="${i}">
    <div class="kicker">${esc(s.area)} · ${i+1}/${N-1}</div>
    <h3><span aria-hidden="true">${areaIcon(s.area)}</span> ${esc(s.title)}</h3><div class="what">${esc(s.what)}</div>
    <div class="why"><b>Why it matters.</b> ${esc(s.why)}</div>
    <div class="feature-history"><b>After this release</b>${s.history?.length ? s.history.map(h => {
      const r = byId[h.release];
      return `<p><strong>${esc(h.change)}</strong> in <a href="${esc(r.url)}" target="_blank" rel="noopener">${NAME[r.product]} ${esc(r.version)} release notes</a>: ${esc(h.detail)}</p>`;
    }).join('') : '<p>No later change is cited here. Check the notes for your build before relying on this behavior.</p>'}</div>
    <div class="tabs">${s.enable.map((e,j) => `<button class="tab${j?'':' on'}${e.label==='Warning'?' warning-tab':''}" data-j="${j}">${e.label==='Warning'?'<span aria-hidden="true">⚠️</span> ':''}${esc(window.IGELSnippets.tabLabel(e))}</button>`).join('')}</div>
    <div class="code"><button class="copy">Copy</button><div class="snippet">${snippet(s.enable[0])}</div>${s.note?`<div class="note">${esc(s.note)}</div>`:''}</div>
  </article>`).join('');
  $('dots').innerHTML = Array.from({length:N}, (_,i) => `<button class="dot" data-i="${i}" aria-label="${i?'Slide '+(i+1):'Headlines'}"></button>`).join('');
  // "Under the hood" is usually one or two components, so it lives on one line under the release title
  $('stack').innerHTML = f.stack.map(s => `<code>${esc(s)}</code>`).join(' ');
  $('stackLine').hidden = !f.stack.length;
  const refs = window.IGELRefs();
  const lesser = $('lesserHighlights'), list = window.IGELLesserList(byId[f.id], refs);
  lesser.querySelector('div').innerHTML = list;
  lesser.hidden = !list;
  renderSecurity();
  const links = [
    [`release notes ↗`, byId[f.id].url, true],
    ['Known issues and fixes', `issues.html?release=${encodeURIComponent(f.id)}`],
    f.upgradeNotes && f.product!=='icg' && ['Upgrade precautions', `upgrades.html?view=notes#${f.id}`],
    f.product!=='icg' && ['On the timeline', `timeline.html#${f.id}`],
    ['Trivia', `trivia.html#${f.id}`],
  ].filter(Boolean);
  $('source').innerHTML = `<ul class="go-links">${links.map(([label, href, ext]) => `<li><a href="${esc(href)}"${ext?' target="_blank" rel="noopener"':''}>${ext ? esc(f.sourceLabel) : esc(label)}${ext?' ↗':' →'}</a></li>`).join('')}</ul>`;
  $('refList').innerHTML = refs.list('Sources');
  renderGroups(); go(slide || 0);
}
function go(i){
  const n = cur.slides.length + 1; idx = (i+n)%n;
  if (!idx && $('deck').contains(document.activeElement)) $('highlightBadges').firstElementChild?.focus();
  $('deck').hidden = !idx;
  $('deck').parentElement.classList.toggle('overview', !idx);
  for (const b of $('highlightBadges').children) b.setAttribute('aria-pressed', +b.dataset.go === idx);
  document.querySelectorAll('.slide').forEach(s => s.classList.toggle('on', +s.dataset.i===idx));
  document.querySelectorAll('.dot').forEach(d => d.classList.toggle('on', +d.dataset.i===idx));
  $('progress').style.width = ((idx+1)/n*100)+'%';
  history.replaceState(null, '', '#'+cur.id+(idx ? '/'+idx : ''));
}
$('highlightBadges').addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (b) go(+b.dataset.go === idx ? 0 : +b.dataset.go);
});
$('slides').addEventListener('click', e => {
  const slide = e.target.closest('.slide'); if (!slide || !slide.dataset.s) return;
  const s = cur.slides[+slide.dataset.s];
  const tab = e.target.closest('.tab');
  if (tab) {
    slide.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x===tab));
    slide.querySelector('.snippet').innerHTML = snippet(s.enable[+tab.dataset.j]);
  } else if (e.target.classList.contains('copy')) {
    window.IGELSnippets.copy(e.target, s.enable[+slide.querySelector('.tab.on').dataset.j].code);
  }
});
$('dots').addEventListener('click', e => { if (e.target.dataset.i) go(+e.target.dataset.i); });
$('prev').onclick = () => go(idx-1); $('next').onclick = () => go(idx+1);
document.addEventListener('keydown', e => {
  if (document.body.classList.contains('searching') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key==='ArrowLeft') go(idx-1); if (e.key==='ArrowRight') go(idx+1);
});

// Deep links: #<release-id> or #<release-id>/<slide>
function fromHash(){
  const [id, n] = decodeURIComponent(location.hash.slice(1)).split('/');
  const f = featured.find(x => x.id === id);
  if (f && (f !== cur || +n !== idx || !$('slides').innerHTML)) {
    select(f, +n || 0);
    if (idx) $('deck').scrollIntoView({block:'start'});
  }
  return !!f;
}
window.addEventListener('hashchange', fromHash);
let security;
function renderSecurity(){
  const box = $('securityHighlight'), ids = security?.releases[cur.id] || [];
  box.hidden = !ids.length;
  if (!ids.length) { box.replaceChildren(); return; }
  const critical = ids.filter(id => security.ratings[id].score >= 9).length;
  const r = byId[cur.id];
  // Known-exploited CVEs are named in the urgency reasons ("…listed by CISA as known exploited.")
  const kev = [...new Set(r.urgency.reasons.flatMap(x => /CISA/.test(x) ? x.match(/CVE-\d{4}-\d+/g) || [] : []))];
  const sorted = [...ids].sort((a, b) => security.ratings[b].score - security.ratings[a].score);
  const cve = id => { const s = security.ratings[id]; return `<a class="cve-chip${s.score>=9?' crit':''}" href="https://nvd.nist.gov/vuln/detail/${encodeURIComponent(id)}" target="_blank" rel="noopener" title="CVSS ${esc(s.version)} · ${esc(s.source)}"><b>${s.score.toFixed(1)}</b>${esc(id)}</a>`; };
  box.className = `sec-band${critical ? ' has-critical' : ''}${kev.length ? ' has-kev' : ''}`;
  box.innerHTML = `<div class="sec-head"><p class="eyebrow">Security in this release</p>
      <div class="sec-counts">${critical ? `<span class="crit"><b>${critical}</b> Critical</span>` : ''}<span class="high"><b>${ids.length-critical}</b> High</span><span class="all"><b>${r.security.cves.length}</b> CVEs named in total</span></div></div>
    ${kev.length ? `<p class="sec-kev"><b>Known exploited:</b> fixes ${kev.map(id => `<a href="https://nvd.nist.gov/vuln/detail/${id}" target="_blank" rel="noopener">${id}</a>`).join(', ')}, listed in CISA’s Known Exploited Vulnerabilities catalog. Prioritise this update.</p>` : ''}
    <div class="sec-top">${sorted.slice(0, 6).map(cve).join('')}</div>
    ${sorted.length > 6 ? `<details class="sec-more"><summary>All ${ids.length} High and Critical fixes</summary><div class="sec-top">${sorted.slice(6).map(cve).join('')}</div></details>` : ''}
    <p class="sec-foot">CVSS base scores from NVD for CVEs named in <a href="${esc(r.url)}" target="_blank" rel="noopener">IGEL’s fix notes</a>. <a href="issues.html?release=${encodeURIComponent(cur.id)}&kind=fixed&security=1&query=CVE-">Browse every CVE fix →</a></p>`;
}
fetch('api/security-highlights.json').then(r => {
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}).then(data => { security = data; renderSecurity(); }).catch(error => console.error('Security highlights unavailable:', error));
if (!fromHash()) select(featured.find(f=>filter==='all' || f.product===filter));
})();
