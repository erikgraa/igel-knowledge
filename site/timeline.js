(function () {
const {releases, support} = window.IGEL;
const STATUS = {current:'Current', lts:'LTS', maintained:'Maintained', superseded:'Superseded'};
const lineById = Object.fromEntries(support.lines.map(L => [L.id, L]));
const $ = id => document.getElementById(id);
const esc = s => s.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt = d => new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const LABEL = {os:'IGEL OS 12', ums:'UMS 12'};
const byId = Object.fromEntries(releases.map(r => [r.id, r]));
const YEARS = [...new Set(releases.map(r => r.date.slice(0,4)))].sort().reverse();

// Hash state: #os, #2025, #os/2025, #all (all years) or #<release-id> (jump to a release)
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
const dots = p => visible(p).filter(r => r.kind!=='hotfix' || year!=='all' || $('hotfix').checked);
const supp = () => $('supp').checked;
const spill = r => supp() ? `<span class="pill ${r.support.status}" title="${esc(lineById[r.product+'-'+r.support.line].note)}">${STATUS[r.support.status]}</span>` : '';
const badges = r => `${r.latest?'<span class="badge latest">LATEST</span>':''}${r.latestLts?'<span class="badge latest">LATEST LTS</span>':''}${spill(r)}`;
const cveSearch = r => `issues.html?release=${encodeURIComponent(r.id)}&amp;kind=fixed&amp;security=1&amp;query=CVE-`;
const advisoriesFor = r => `advisories.html?version=${encodeURIComponent(r.id)}`;
const issueLink = r => `${window.IGELFixBadge(r)?.outerHTML || ''} <a href="issues.html?release=${encodeURIComponent(r.id)}" aria-label="Issues for ${esc(r.name)}">issues</a> · ${
  r.security.cves.length ? `<a href="${cveSearch(r)}" aria-label="Documented CVE fixes for ${esc(r.name)}">${r.security.cves.length} CVEs</a>` : '<small>No CVE IDs indexed</small>'} · <a href="${advisoriesFor(r)}" aria-label="Security notices naming ${esc(r.name)}">notices</a>`;

function renderCveChart(){
  const bands = [0,1,10,50,100];
  $('cveKey').innerHTML = 'CVEs per build: ' + bands.map((min,i) => {
    const max = bands[i+1]-1;
    return `<span><i data-band="${i}" aria-hidden="true"></i>${i===bands.length-1 ? `${min}+` : min===max ? min : `${min}–${max}`}</span>`;
  }).join('');
  $('cveBuilds').innerHTML = prods().map(p => {
    const rows = visible(p);
    if (!rows.length) return '';
    const heading = `<h3>${LABEL[p]} · ${year==='all'?'All years':year}</h3>`;
    if (rows.every(r => !r.security.cves.length)) {
      return `${heading}<p>No CVE IDs found in the indexed fix notes (${rows.length} ${rows.length===1?'build':'builds'}). Security fixes without IDs are not counted.</p>`;
    }
    return `${heading}<div class="cve-tiles">${rows.map(r => {
      const n = r.security.cves.length, band = bands.filter(min => n>=min).length-1;
      const attrs = `class="cve-tile" data-band="${band}" title="${esc(r.name)} · ${fmt(r.date)}"`;
      const body = `<span>${esc(r.label)}</span><b>${n}</b>`;
      return n ? `<a ${attrs} href="${cveSearch(r)}" aria-label="${n} documented CVE fixes for ${esc(r.name)}">${body}</a>` : `<span ${attrs}>${body}</span>`;
    }).join('')}</div>`;
  }).join('') || '<p>No releases match these filters.</p>';
}

function highlights(r){
  const list = window.IGELLesserList(r);
  return list ? `<details class="lesser"><summary>Highlights (${r.lesserHighlights.length})</summary>${list}</details>` : '';
}

function prs(r){
  const k = (kids[ownKey(r)] || []).slice().sort((a,b) => a.date.localeCompare(b.date));
  if (!k.length) return '';
  const open = $('hotfix').checked || k.some(x => x.latest || x.latestLts);
  return `<details class="prs grp"${open?' open':''}><summary>+${k.length} hotfix build${k.length>1?'s':''}</summary>${k.map(x =>
    `<div class="sub" id="${x.id}"><span class="d">${x.date}</span><span><a href="release.html?id=${encodeURIComponent(x.id)}">${esc(x.label)}</a> ${badges(x)}</span><span>${issueLink(x)} · <a href="${x.url}" target="_blank" rel="noopener">notes ↗</a></span>${window.IGELUrgency(x).outerHTML}${highlights(x)}</div>`).join('')}</details>`;
}

function render(){
  document.querySelectorAll('.subpages a').forEach(a=>a.hash=filterHash());
  setRange();
  $('tl').classList.toggle('supp', supp());
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.f===filter));
  $('ybar').innerHTML = ['all',...YEARS].map(y => `<button role="tab" aria-selected="${y===year}" data-y="${y}" class="${y===year?'active':''}">${y==='all'?'All years':y}<small>${releases.filter(r => (y==='all'||r.date.startsWith(y)) && prods().includes(r.product)).length}</small></button>`).join('');
  $('lanes').innerHTML = prods().map(p => `<div class="tl-lane ${p}"><span class="tl-name">${LABEL[p]}</span>${
    dots(p).slice().reverse().map(r =>
      `<button class="tl-dot ${r.kind}${r.lts?' lts':''}${r.featured?' feat':''}${r.latest||r.latestLts?' latest':''}${supp()?' s-'+r.support.status:''}" style="left:${pct(r.date)}" data-id="${r.id}" aria-label="${esc(r.name)}"></button>`).join('')
  }</div>`).join('');
  let ax = '';
  if (year==='all') for (let y=firstYear; y<=lastYear; y++) ax += `<span style="left:${pct(y+'-01-01')}">${y}</span>`;
  else for (let m=0; m<12; m++) ax += `<span class="m" style="left:${pct(year+'-'+String(m+1).padStart(2,'0')+'-01')}">${new Date(Date.UTC(+year,m,1)).toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})}</span>`;
  $('axis').innerHTML = ax;

  const stats = [];
  for (const p of prods()) {
    const all = releases.filter(r => r.product===p);
    const feat = all.filter(r => r.kind==='major').sort((a,b) => a.date.localeCompare(b.date));
    const gaps = feat.slice(1).map((r,i) => (t(r.date)-t(feat[i].date))/864e5);
    const avg = Math.round(gaps.reduce((a,b)=>a+b,0)/gaps.length);
    stats.push(`<div class="stat ${p}"><b>${all.length}</b><small>${LABEL[p]} releases &amp; builds</small></div>`,
               `<div class="stat ${p}"><b>~${avg} days</b><small>between ${LABEL[p]} feature releases</small></div>`,
               `<div class="stat ${p}"><b>${all[0].label}</b><small>latest ${LABEL[p]} · ${fmt(all[0].date)}</small></div>`);
  }
  $('stats').innerHTML = stats.join('');
  renderCveChart();

  const years = year==='all' ? YEARS : [year];
  $('years').innerHTML = years.map(y => {
    const counts = prods().map(p => `${visible(p).filter(r => r.date.startsWith(y)).length} ${LABEL[p]}`).join(' · ');
    return `<section class="year"><h2>${y} <small>${counts}</small></h2><div class="cols${prods().length===1?' single':''}">${
      prods().map(p => {
        const rows = visible(p).filter(r => r.date.startsWith(y) && !folded(r));
        return `<div class="list ${p}"><h3>${LABEL[p]}</h3>${rows.length ? rows.map(r =>
          `<div class="item ${r.kind}" id="${r.id}"><span class="d">${r.date}</span><span><a class="v" href="release.html?id=${encodeURIComponent(r.id)}">${esc(r.label)}</a>${
            r.kind==='major'?'<span class="badge major">FEATURE</span>':''}${r.lts?'<span class="badge lts">LTS</span>':''}${badges(r)}</span>${
            `<span>${issueLink(r)} · <a href="${esc(r.url)}" target="_blank" rel="noopener">notes ↗</a></span>`}${window.IGELUrgency(r).outerHTML}${highlights(r)}${prs(r)}</div>`).join('')
          : '<div class="empty">No releases</div>'}</div>`;
      }).join('')
    }</div></section>`;
  }).join('');
}

// Shows a release in the list: switches to its year/product if needed, opens its hotfix group and flashes the row
function reveal(r){
  let again = false;
  if (filter!=='all' && filter!==r.product) { filter = 'all'; again = true; }
  if (year!=='all' && !r.date.startsWith(year) || year==='all') { year = r.date.slice(0,4); again = true; }
  if (again) render();
  const row = $(r.id); if (!row) return;
  const d = row.closest('details'); if (d) d.open = true;
  const list = row.querySelector(':scope > .lesser'); if (list) list.open = true;
  row.scrollIntoView({behavior:'smooth', block:'center'});
  row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1600);
}

$('lanes').addEventListener('mouseover', e => {
  const b = e.target.closest('.tl-dot'); if (!b) return;
  const r = byId[b.dataset.id], box = $('tl').getBoundingClientRect(), bb = b.getBoundingClientRect();
  $('tip').innerHTML = `<b>${esc(r.name)}</b> · ${fmt(r.date)}${r.featured?' · curated highlights':''}${supp()?' · '+STATUS[r.support.status]+' line':''}`;
  $('tip').style.left = (bb.left-box.left+bb.width/2)+'px'; $('tip').style.top = (bb.top-box.top)+'px';
  $('tip').style.display = 'block';
});
$('lanes').addEventListener('mouseout', () => $('tip').style.display = 'none');
$('lanes').addEventListener('click', e => {
  const b = e.target.closest('.tl-dot'); if (!b) return;
  const r = byId[b.dataset.id];
  reveal(r); syncHash();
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

function route(){
  const r = byId[decodeURIComponent(location.hash.slice(1))];
  if (r) { filter = 'all'; year = r.date.slice(0,4); render(); reveal(r); return; }
  readHash(); render();
}
window.addEventListener('hashchange', route);
route();
})();