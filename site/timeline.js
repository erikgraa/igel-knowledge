(function () {
const {releases, support} = window.IGEL;
const STATUS = {current:'Current', lts:'LTS', maintained:'Maintained', superseded:'Superseded'};
const lineById = Object.fromEntries(support.lines.map(L => [L.id, L]));
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt = d => new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const fmtShort = d => new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const LABEL = {os:'IGEL OS 12', ums:'UMS 12'};
const byId = Object.fromEntries(releases.map(r => [r.id, r]));
const YEARS = [...new Set(releases.map(r => r.date.slice(0,4)))].sort().reverse();
const KIND = {major:'Feature release', patch:'Maintenance release', hotfix:'Hotfix build'};
const URGENCY = {critical:'Critical update', recommended:'Recommended update'};

// Hash state: #os, #2025, #os/2025, #all (all years) or #<release-id> (open a release)
let filter = 'all', year = YEARS[0];
function readHash(){
  const parts = decodeURIComponent(location.hash.slice(1)).split('/').filter(Boolean);
  filter = parts.find(x => x==='os' || x==='ums') || 'all';
  year = parts.find(x => x==='all' || YEARS.includes(x)) || YEARS[0];
}
const filterHash = () => {
  const parts = [filter!=='all'?filter:'', year!==YEARS[0]?year:''].filter(Boolean);
  return parts.length ? '#'+parts.join('/') : '';
};
const syncHash = () => history.replaceState(null,'',location.pathname+location.search+filterHash());

// Hotfix (PR) builds fold under their parent release in the same year: "12.8.4 LTS PR 3" -> "12.8.4 LTS"
const parentKey = r => r.kind==='hotfix' ? r.product+'|'+r.label.replace(/ PR \d+$/,'')+'|'+r.date.slice(0,4) : null;
const ownKey = r => r.product+'|'+r.label+'|'+r.date.slice(0,4);
const own = new Set(releases.map(ownKey));
const kids = {};
releases.forEach(r => { const k = parentKey(r); if (k && own.has(k)) (kids[k] ||= []).push(r); });
const folded = r => { const k = parentKey(r); return !!k && own.has(k); };
const parentOf = r => releases.find(x => ownKey(x)===parentKey(r));
const hotfixesOf = r => (kids[ownKey(r)] || []).slice().sort((a,b) => b.date.localeCompare(a.date));

const t = d => Date.parse(d+'T00:00:00Z');
const firstYear = +YEARS[YEARS.length-1], lastYear = +YEARS[0];
let t0, t1;
const setRange = () => {
  if (year==='all') { t0 = t((firstYear-1)+'-10-01'); t1 = t((lastYear+1)+'-01-01'); }
  else { t0 = t(year+'-01-01'); t1 = t((+year+1)+'-01-01'); }
};
const pct = d => ((t(d)-t0)/(t1-t0)*100).toFixed(2)+'%';
const inYear = r => year==='all' || r.date.startsWith(year);
const prods = () => ['os','ums'].filter(p => filter==='all' || filter===p);
const visible = p => releases.filter(r => r.product===p && inYear(r));
const showHotfix = () => $('hotfix').checked;
const byLine = () => $('groupLines').checked;
// Each release line keeps one hue everywhere (12.13 is always the same colour), so lines are easy to follow
const hueOf = r => (+r.support.line.split(".")[1] * 67) % 360;
const versionHTML = r => {
  const m = r.label.match(/^(\d+\.\d+)(\.\d+)(.*)$/);
  return m ? `<b>${esc(m[1])}</b><span class="vsuf">${esc(m[2])}</span>${esc(m[3])}` : esc(r.label);
};
const dots = p => visible(p).filter(r => r.kind!=='hotfix' || year!=='all' || showHotfix());
const supp = () => $('supp').checked;
const slides = r => r.featured ? `index.html?view=featured#${r.id}` : null;
const cveSearch = r => `issues.html?release=${encodeURIComponent(r.id)}&kind=fixed&security=1&query=CVE-`;
const issuesFor = r => `issues.html?release=${encodeURIComponent(r.id)}`;
const fixesFor = r => `issues.html?release=${encodeURIComponent(r.id)}&kind=fixed&security=1`;

// Known-exploited CVEs come from the urgency reasons ("Fix notes name CVE-…, listed by CISA as known exploited.")
const kevOf = r => [...new Set(r.urgency.reasons.flatMap(x => /CISA/.test(x) ? x.match(/CVE-\d{4}-\d+/g) || [] : []))];
const sevOf = r => {
  const s = r.security.severityCounts || {}, total = r.security.cves.length;
  const critical = s.critical || 0, high = s.high || 0;
  return {total, critical, high, other: Math.max(0, total - critical - high)};
};
const nf = n => n.toLocaleString('en-GB');

function renderCveChart(){
  const rows = prods().flatMap(visible);
  const sum = k => rows.reduce((a, r) => a + sevOf(r)[k], 0);
  const kev = rows.filter(r => kevOf(r).length);
  const kevIds = new Set(kev.flatMap(kevOf));
  const scope = `${prods().map(p => LABEL[p]).join(' and ')}, ${year==='all' ? 'all years' : year}`;
  $('cveKey').innerHTML = `
    <div class="cve-stat"><b>${nf(sum('total'))}</b><span>CVE IDs named in fix notes</span></div>
    <div class="cve-stat crit"><b>${nf(sum('critical'))}</b><span>rated Critical (CVSS 9+)</span></div>
    <div class="cve-stat high"><b>${nf(sum('high'))}</b><span>rated High (CVSS 7–8.9)</span></div>
    <div class="cve-stat kev"><b>${kevIds.size}</b><span>known exploited (CISA KEV)</span></div>
    <p class="cve-scope">${esc(scope)} · ${rows.length} builds. A CVE named by several builds is counted once per build.</p>`;
  $('cveBuilds').innerHTML = prods().map(p => {
    const list = visible(p).slice().reverse();
    if (!list.length) return '';
    const max = Math.max(1, ...list.map(r => sevOf(r).total));
    if (list.every(r => !r.security.cves.length)) return `<section class="cve-product"><h3>${LABEL[p]}</h3><p class="quiet-note">No CVE IDs found in the indexed fix notes of these ${list.length} builds. Security fixes without IDs are not counted.</p></section>`;
    const bars = list.map(r => {
      const s = sevOf(r), pc = v => s.total ? (v / s.total * 100).toFixed(1) + '%' : '0%';
      const label = r.kind==='major' || r.latest || r.latestLts;
      return `<button type="button" class="cbar${kevOf(r).length?' has-kev':''}" data-id="${r.id}" data-drawer-item title="${esc(r.name)} · ${fmt(r.date)} · ${s.total} CVEs (${s.critical} critical, ${s.high} high)" aria-label="${esc(r.name)}: ${s.total} CVEs">
        <span class="n">${s.total || ''}</span>
        <span class="stack" style="--f:${(s.total / max).toFixed(3)};--c:${pc(s.critical)};--hi:${pc(s.critical + s.high)}"></span>${label ? `<span class="l">${esc(r.label.replace(/ LTS.*| PR.*/,''))}</span>` : ''}</button>`;
    }).join('');
    const top = visible(p).filter(r => sevOf(r).critical).sort((a,b) => sevOf(b).critical - sevOf(a).critical || sevOf(b).total - sevOf(a).total).slice(0,5);
    const kevHere = visible(p).filter(r => kevOf(r).length);
    return `<section class="cve-product"><h3>${LABEL[p]}</h3>
      <div class="cve-bars" style="--n:${list.length}">${bars}</div>
      <div class="cve-lists">
        <div><h4>Most critical CVEs fixed</h4>${top.length ? `<ol>${top.map(r => `<li><button type="button" class="linkish" data-open="${r.id}">${esc(r.label)}</button><span><b class="sev-critical">${sevOf(r).critical} critical</b> · ${sevOf(r).high} high · ${sevOf(r).total} total</span></li>`).join('')}</ol>` : '<p class="quiet-note">No Critical-rated CVEs indexed.</p>'}</div>
        <div><h4>Fixes for known-exploited CVEs</h4>${kevHere.length ? `<ul>${kevHere.map(r => `<li><button type="button" class="linkish" data-open="${r.id}">${esc(r.label)}</button><span>${kevOf(r).map(c => `<a href="https://nvd.nist.gov/vuln/detail/${c}" target="_blank" rel="noopener"><code class="regkey">${c}</code></a>`).join(' ')}</span></li>`).join('')}</ul>` : '<p class="quiet-note">None indexed in this period.</p>'}</div>
      </div></section>`;
  }).join('') || '<p>No releases match these filters.</p>';
}

/* ---------- chart ---------- */
function renderChart(){
  // Year view labels every feature release; all-years view labels only the latest builds
  // Latest builds win when two labels would overlap
  const x = r => (t(r.date)-t0)/(t1-t0);
  const labelsFor = p => {
    const cands = dots(p).filter(r => r.latest || r.latestLts || (year!=='all' && r.kind==='major'))
      .sort((a,b) => (b.latest||b.latestLts) - (a.latest||a.latestLts) || b.date.localeCompare(a.date));
    const kept = [];
    for (const r of cands) if (kept.every(k => Math.abs(x(k)-x(r)) > 0.075)) kept.push(r);
    return new Set(kept);
  };
  $('lanes').innerHTML = prods().map(p => {
    const labelled = labelsFor(p);
    return `<div class="tl-lane ${p}"><span class="tl-name">${LABEL[p]}</span>${
    dots(p).slice().reverse().map(r => {
      const cls = `tl-dot ${r.kind}${r.lts?' lts':''}${r.featured?' feat':''}${r.latest||r.latestLts?' latest':''}${supp()?' s-'+r.support.status:''}`;
      const label = labelled.has(r) ? `<span class="tl-label${r.latest||r.latestLts?' is-latest':''}" style="left:${pct(r.date)}">${esc(r.label.replace(/ LTS PR \d+$| PR \d+$/,''))}</span>` : '';
      return `${label}<button class="${cls}" style="left:${pct(r.date)}" data-id="${r.id}" aria-label="${esc(r.name)}, ${fmt(r.date)}"></button>`;
    }).join('')
  }</div>`;}).join('');
  let ax = '';
  if (year==='all') for (let y=firstYear; y<=lastYear; y++) ax += `<span style="left:${pct(y+'-01-01')}">${y}</span>`;
  else for (let m=0; m<12; m++) ax += `<span class="m" style="left:${pct(year+'-'+String(m+1).padStart(2,'0')+'-01')}">${new Date(Date.UTC(+year,m,1)).toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})}</span>`;
  $('axis').innerHTML = ax;
}

function renderStats(){
  $('stats').innerHTML = prods().map(p => {
    const all = releases.filter(r => r.product===p);
    const feat = all.filter(r => r.kind==='major').sort((a,b) => a.date.localeCompare(b.date));
    const gaps = feat.slice(1).map((r,i) => (t(r.date)-t(feat[i].date))/864e5);
    const avg = Math.round(gaps.reduce((a,b)=>a+b,0)/gaps.length);
    return `<span><b class="${p}">${LABEL[p]}</b> ${all.length} builds · a feature release every ~${avg} days</span>`;
  }).join('');
}

/* ---------- year lists ---------- */
function row(r, sub){
  const tags = [
    r.kind==='major' && '<span class="ttag">Feature</span>',
    r.lts && '<span class="ttag">LTS</span>',
    (r.latest || r.latestLts) && `<span class="ttag latest">${r.latestLts?'Latest LTS':'Latest'}</span>`,
    supp() && `<span class="pill ${r.support.status}">${STATUS[r.support.status]}</span>`,
  ].filter(Boolean).join('');
  const k = sub ? [] : hotfixesOf(r);
  const meta = [
    r.documentedFixCount ? `${r.documentedFixCount} ${r.documentedFixCount===1?'fix':'fixes'}` : '',
    r.security.cves.length ? `${r.security.cves.length} CVEs` : '',
    k.length && !showHotfix() ? `+${k.length} hotfix${k.length>1?'es':''}` : '',
  ].filter(Boolean).join(' · ');
  const urgent = URGENCY[r.urgency.level] ? `<span class="turg ${r.urgency.level}" title="${esc(r.urgency.reasons[0])}">${URGENCY[r.urgency.level].split(' ')[0]}</span>` : '';
  const html = `<button type="button" class="trow ${r.kind}${sub?' sub':''}" id="${r.id}" data-id="${r.id}" aria-haspopup="dialog" style="--hue:${hueOf(r)}">
    <span class="d">${fmtShort(r.date)}</span>
    <span class="v"><span class="ver">${versionHTML(r)}</span>${r.featured?'<i class="has-slides" title="Has feature slides"></i>':''}${tags}</span>
    <span class="tmeta">${meta}</span>${urgent}</button>`;
  return html + (showHotfix() && !sub ? k.map(x => row(x, true)).join('') : '');
}

function renderYears(){
  const years = year==='all' ? YEARS : [year];
  $('years').innerHTML = years.map(y => {
    const counts = prods().map(p => `${visible(p).filter(r => r.date.startsWith(y)).length} ${LABEL[p]}`).join(' · ');
    return `<section class="year"><h2>${y} <small>${counts}</small></h2><div class="cols${prods().length===1?' single':''}">${
      prods().map(p => {
        const rows = visible(p).filter(r => r.date.startsWith(y) && !folded(r));
        if (!rows.length) return `<div class="list ${p}"><h3>${LABEL[p]}</h3><div class="empty">No releases</div></div>`;
        if (!byLine()) return `<div class="list ${p}"><h3>${LABEL[p]}</h3>${rows.map(r => row(r)).join('')}</div>`;
        // Grouped: newest line first, builds newest first within each line
        const lines = [...new Set(rows.map(r => r.support.line))].sort((a,b) => b.localeCompare(a, undefined, {numeric:true}));
        return `<div class="list ${p}"><h3>${LABEL[p]}</h3>${lines.map(L => {
          const inLine = rows.filter(r => r.support.line===L), first = inLine[0];
          return `<div class="line-head" style="--hue:${hueOf(first)}"><b>${esc(L)}</b>${first.lts?' LTS':''}<span>${inLine.length} build${inLine.length>1?'s':''}</span></div>${inLine.map(r => row(r)).join('')}`;
        }).join('')}</div>`;
      }).join('')
    }</div></section>`;
  }).join('');
}

function render(){
  document.querySelectorAll('.subpages a').forEach(a => a.hash = filterHash());
  setRange();
  $('tl').classList.toggle('supp', supp());
  document.querySelectorAll('#filters .chip').forEach(c => c.classList.toggle('active', c.dataset.f===filter));
  $('ybar').innerHTML = ['all',...YEARS].map(y => `<button role="tab" aria-selected="${y===year}" data-y="${y}" class="${y===year?'active':''}">${y==='all'?'All years':y}<small>${releases.filter(r => (y==='all'||r.date.startsWith(y)) && prods().includes(r.product)).length}</small></button>`).join('');
  renderChart(); renderStats(); renderCveChart(); renderYears();
}

/* ---------- release panel ---------- */
function openRelease(r){
  const dialog = $('releaseDetail');
  const line = lineById[r.product+'-'+r.support.line];
  const parent = r.kind==='hotfix' ? parentOf(r) : null;
  const k = hotfixesOf(r);
  const sev = r.security.severityCounts || {};
  const sevText = [sev.critical && `<b class="sev-critical">${sev.critical} critical</b>`, sev.high && `<b class="sev-high">${sev.high} high</b>`].filter(Boolean).join(' · ');
  $('releaseKicker').textContent = `${LABEL[r.product]} · ${KIND[r.kind]}`;
  const facts = [
    `<a class="fact" href="${esc(fixesFor(r))}"><b>${r.documentedFixCount || 0}</b><span>documented fixes</span></a>`,
    r.security.cves.length
      ? `<a class="fact" href="${esc(cveSearch(r))}"><b>${r.security.cves.length}</b><span>CVEs named${sevText ? '<br>'+sevText : ''}</span></a>`
      : `<div class="fact"><b>0</b><span>CVE IDs indexed</span></div>`,
    `<a class="fact" href="support.html?view=lines#${esc(line?.id || '')}"><b>${STATUS[r.support.status]}</b><span>${esc(r.support.line)} line${line?.eos ? ' · est. end '+fmt(line.eos) : ''}</span></a>`,
  ].join('');
  const urg = r.urgency;
  // "Prefer 12.10.1 PR 2, a newer build on the same line." becomes a link to that build
  const newerLabel = urg.level==='skip' && /^Prefer (.+?), a newer build/.exec(urg.reasons[0])?.[1];
  const newer = newerLabel && releases.find(x => x.product===r.product && x.label===newerLabel);
  const highlights = (r.highlights || []).map(h => `<li>${esc(h)}</li>`).join('');
  const refs = window.IGELRefs();
  const lesser = window.IGELLesserList(r, refs);
  $('releaseBody').innerHTML = `
    <h2 id="releaseTitle">${esc(r.name)}</h2>
    <p class="rd-date">Released ${fmt(r.date)}${r.latest?' · latest':''}${r.latestLts?' · latest LTS':''}${parent?` · hotfix for <button type="button" class="linkish" data-open="${parent.id}">${esc(parent.label)}</button>`:''}</p>
    <div class="rd-urgency ${urg.level}"><span class="urgency-pill urgency-${urg.level}">${urg.level==='optional'?'Routine':urg.level==='skip'?'Newer build available':URGENCY[urg.level]}</span>${
      newer ? ` <button type="button" class="btn small" data-open="${newer.id}">Go to ${esc(newer.label)} →</button>` : ''}
      <ul>${urg.reasons.map(x => `<li>${esc(x)}</li>`).join('')}</ul><small>The guide's assessment, not IGEL's. <a href="api.html#update-urgency">How ratings work</a></small></div>
    <div class="facts">${facts}</div>
    ${highlights ? `<h3>Headline features</h3><ul class="rd-highlights">${highlights}</ul>` : ''}
    ${lesser ? `<h3>Also in this release</h3>${lesser}` : ''}
    ${k.length ? `<h3>Hotfix builds</h3><ul class="rd-hotfixes">${k.map(x => `<li><button type="button" class="linkish" data-open="${x.id}">${esc(x.label)}</button><span>${fmt(x.date)}${x.documentedFixCount?` · ${x.documentedFixCount} fixes`:''}</span></li>`).join('')}</ul>` : ''}
    <div class="rd-links">
      ${slides(r) ? `<a class="btn primary" href="${esc(slides(r))}">Feature slides →</a>` : ''}
      <a class="btn" href="${esc(issuesFor(r))}">Known issues &amp; fixes</a>
      <a class="btn" href="${esc(r.url)}" target="_blank" rel="noopener">Release notes ↗</a>
    </div>
    ${refs.list()}`;
  document.querySelectorAll('.trow.sel, .tl-dot.sel').forEach(el => el.classList.remove('sel'));
  document.querySelectorAll(`[data-id="${CSS.escape(r.id)}"]`).forEach(el => el.classList.add('sel'));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

// Shows a release in the list (switching year/product if needed), then opens its panel
function reveal(r){
  let again = false;
  if (filter!=='all' && filter!==r.product) { filter = 'all'; again = true; }
  if (year==='all' || !r.date.startsWith(year)) { year = r.date.slice(0,4); again = true; }
  if (r.kind==='hotfix' && folded(r) && !showHotfix()) { $('hotfix').checked = true; again = true; }
  if (again) render();
  const el = $(r.id);
  if (el) el.scrollIntoView({block:'center'});
  openRelease(r);
}

$('releaseBody').addEventListener('click', e => {
  const b = e.target.closest('[data-open]'); if (!b) return;
  reveal(byId[b.dataset.open]);
});
// The CVE view opens releases in the same panel without leaving the view
$('cveBuilds').addEventListener('click', e => {
  const b = e.target.closest('.cbar, [data-open]'); if (!b) return;
  openRelease(byId[b.dataset.id || b.dataset.open]);
});
$('releaseDetail').addEventListener('close', () => document.querySelectorAll('.sel').forEach(el => el.classList.remove('sel')));
$('years').addEventListener('click', e => {
  const b = e.target.closest('.trow'); if (b) openRelease(byId[b.dataset.id]);
});
$('lanes').addEventListener('mouseover', e => {
  const b = e.target.closest('.tl-dot'); if (!b) return;
  const r = byId[b.dataset.id], box = $('tl').getBoundingClientRect(), bb = b.getBoundingClientRect();
  $('tip').innerHTML = `<b>${esc(r.name)}</b> · ${fmt(r.date)}${r.featured?' · feature slides':''}${supp()?' · '+STATUS[r.support.status]+' line':''}`;
  $('tip').style.left = (bb.left-box.left+bb.width/2)+'px'; $('tip').style.top = (bb.top-box.top)+'px';
  $('tip').style.display = 'block';
});
$('lanes').addEventListener('mouseout', () => $('tip').style.display = 'none');
$('lanes').addEventListener('click', e => {
  const b = e.target.closest('.tl-dot'); if (b) reveal(byId[b.dataset.id]);
});
$('filters').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  filter = b.dataset.f; syncHash(); render();
});
$('ybar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  year = b.dataset.y; syncHash(); render();
});
$('hotfix').addEventListener('change', render);
$('supp').addEventListener('change', render);
$('groupLines').addEventListener('change', render);

function route(){
  const r = byId[decodeURIComponent(location.hash.slice(1))];
  if (r) { filter = 'all'; year = r.date.slice(0,4); render(); reveal(r); return; }
  readHash(); render();
}
window.addEventListener('hashchange', route);
route();
})();
