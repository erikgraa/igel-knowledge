(() => {
const {support: S} = window.IGEL;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt = d => new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const fmtMonth = d => new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});
const today = S.asOf;
const days = (a,b) => Math.round((Date.parse(b)-Date.parse(a))/864e5);
const rel = d => { const n = days(today,d); return n<0 ? `${-n} days ago` : `in ${n} days`; };
const LABEL = {current:'Current', lts:'LTS', maintained:'Maintained', superseded:'Superseded', supported:'Supported', ending:'Ending', ended:'Ended'};
const pill = s => `<span class="pill ${s}">${LABEL[s]}</span>`;
const changeTypes = {added:['+','Support added'],removed:['−','Support removed'],mixed:['±','Added and removed'],conflicting:['!','Conflicting notes']};
let filter = ['os','ums'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'all';
let showOlder = S.lines.some(L => '#'+L.id === location.hash && L.status === 'superseded');

// Scale: first 12.x release to one year past the latest estimated end (or today)
const first = S.lines.reduce((m,L) => L.first < m ? L.first : m, today);
const lastEnd = S.lines.reduce((m,L) => L.eos && L.eos > m ? L.eos : m, today);
const y0 = +first.slice(0,4), y1 = +lastEnd.slice(0,4) + 1;
const t0 = Date.parse(y0+'-01-01'), t1 = Date.parse(y1+'-01-01');
const pct = d => Math.max(0, Math.min(100, (Date.parse(d)-t0)/(t1-t0)*100));

function render(){
  $('environments').hidden = filter === 'os';
  document.querySelectorAll('#filters .chip').forEach(c => c.classList.toggle('active', c.dataset.f===filter));
  const show = p => filter==='all' || filter===p;
  $('platformChanges').innerHTML = window.IGEL.featured.filter(f => show(f.product)).sort((a,b) => b.date.localeCompare(a.date)).flatMap(f =>
    f.slides.flatMap((s,i) => {
      if (s.area !== 'Supported environment') return [];
      const [symbol,label] = changeTypes[s.compatibilityChange] || ['•','Platform change'];
      return [`<li class="compat-event ${esc(s.compatibilityChange || '')}">
        <div class="compat-when"><time datetime="${esc(f.date)}">${fmt(f.date)}</time><span class="build-badge product-${f.product}">${f.product.toUpperCase()} ${esc(f.version)}</span></div>
        <div class="compat-card"><span class="compat-type"><b aria-hidden="true">${symbol}</b> ${label}</span>
        <h3><a href="release.html?id=${encodeURIComponent(f.id)}">${esc(s.title)}</a></h3><p>${esc(s.what)}</p></div>
      </li>`];
    })).join('');
  $('compatibility').hidden = !$('platformChanges').childElementCount;

  $('gens').innerHTML = S.generations.filter(g => show(g.product)).map(g => `
    <div class="gen ${g.product} ${g.status}">
      <h3>${esc(g.name)} ${pill(g.status)}</h3>
      ${g.end ? `<div class="when">End of maintenance ${fmt(g.end)} <small>(${rel(g.end)})</small></div>` : `<div class="when">No end date announced</div>`}
      ${g.eol ? `<p>End of life (lifecycle phase) since ${fmtMonth(g.eol)}.</p>` : ''}
      <p>${esc(g.detail)}</p>
    </div>`).join('');

  $('legend').innerHTML = ['current','lts','maintained','superseded'].map(s => `<span>${pill(s)} ${{
    current:'newest line', lts:'long-term support (bug/security fixes only)',
    maintained:`got a build in the last ${S.maintainedDays} days`, superseded:'no recent builds: upgrade'}[s]}</span>`).join('') +
    '<span><b style="color:var(--accent)">│</b> today</span><span><b style="color:#b67cff">┅</b> estimated LTS end</span>';

  let axis = '';
  for (let y = y0 + 1; y < y1; y++) axis += `<span style="left:${pct(y+'-01-01')}%">${y}</span>`;
  const lines = S.lines.filter(L => show(L.product));
  const olderCount = lines.filter(L => L.status === 'superseded').length;
  $('olderLines').hidden = !olderCount;
  $('olderLines').setAttribute('aria-expanded', showOlder);
  $('olderLines').textContent = showOlder ? 'Hide older release lines' : `Show older release lines (${olderCount})`;
  $('lines').innerHTML = `<div class="tr head"><span>Line</span><span>Status</span><span class="axis">${axis}</span><span>Latest build</span><span>Est. end</span></div>` +
    lines.filter(L => showOlder || L.status !== 'superseded').map(L => {
      const est = L.eos ? `<i class="est" style="left:${pct(L.last)}%;width:${pct(L.eos)-pct(L.last)}%"></i>` : '';
      return `<div class="tr ${L.product} ${L.status}" id="${L.id}" title="${esc(L.note)}">
        <span class="ln">${L.product==='os'?'OS':'UMS'} ${L.line}</span>${pill(L.status)}
        <span class="bar"><i style="left:${pct(L.first)}%;width:${Math.max(1, pct(L.last)-pct(L.first))}%"></i>${est}<span class="now" style="left:${pct(today)}%"></span></span>
        <span class="mono">${esc(L.latestBuild)}<br>${fmt(L.last)} · ${L.builds} build${L.builds>1?'s':''}</span>
        <span class="mono">${L.eos ? `${fmt(L.eos)}<br><span class="warn">estimated</span>` : '–'}</span>
      </div>`;
    }).join('');

  const P = S.policy;
  const months = (a,b) => (days(a,b)/30.44).toFixed(1);
  const median = xs => { const s = [...xs].sort((a,b) => a-b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m-1]+s[m])/2; };
  function spans(product, lts) {
    const ls = S.lines.filter(L => L.product===product && L.lts===lts);
    const done = ls.filter(L => L.status==='superseded');
    const longest = ls.reduce((a,L) => days(L.first,L.last) > days(a.first,a.last) ? L : a, ls[0]);
    return {count: ls.length, done: done.length, longest, median: done.length ? (median(done.map(L => days(L.first,L.last)))/30.44).toFixed(1) : null,
      oldestActive: ls.filter(L => L.status!=='superseded').sort((a,b) => a.first.localeCompare(b.first))[0]};
  }
  const os = spans('os',false), ums = spans('ums',false), ltsLines = S.lines.filter(L => L.lts);
  const umsFeature = window.IGEL.releases.filter(r => r.product==='ums' && r.kind==='major');
  const perYear = {};
  for (const r of umsFeature) perYear[r.date.slice(0,4)] = (perYear[r.date.slice(0,4)] || 0) + 1;
  const last12 = umsFeature.filter(r => days(r.date,today) <= 365).length;
  const lineData = (s, name) => `${s.count} ${name} lines in the catalog. Builds kept coming for a median of <b>${s.median} months</b> per finished line; longest: ${s.longest.line} (${months(s.longest.first,s.longest.last)} months, ${s.longest.builds} builds).` +
    (s.oldestActive ? ` Oldest line still getting builds: ${s.oldestActive.line}, first released ${fmt(s.oldestActive.first)}.` : '');
  const rows = [
    ['IGEL OS 12 stable', `At least a <b>${P.os12MinYears}-year</b> lifecycle for every stable release. Next lifecycle milestone update: ${esc(P.os12Milestone)}.`, lineData(os,'stable')],
    ['IGEL OS 12 LTS', `<b>${P.ltsYears}-year</b> lifecycle per LTS version, aligned with Debian; the next LTS ships with at least ${P.ltsOverlapMonths} months overlap. Bug and security fixes only.`,
      ltsLines.map(L => `LTS ${L.line}: first build ${fmt(L.first)}, ${L.builds} builds, latest ${fmt(L.last)}.${L.eos ? ` Estimated end ${fmt(L.eos)} (first build + ${P.ltsYears} years).` : ''}`).join(' ') +
      (ltsLines.length < 2 ? ' No successor LTS in the catalog yet, so the overlap cannot be measured.' : '')],
    ['UMS 12', `At least a <b>${P.umsMinYears}-year</b> lifecycle per stable release, with about 3 releases a year.`,
      `Feature releases per year: ${Object.entries(perYear).sort().map(([y,n]) => `${y}: <b>${n}</b>`).join(' · ')}; <b>${last12}</b> in the last 12 months. ${lineData(ums,'')}`],
    ['IGEL OS 11', `Updates until <b>${fmt(P.os11Eom)}</b>, with active maintenance or an OS 11 subscription.`, `${days(P.os11Eom,today) >= 0 ? `Ended ${rel(P.os11Eom)}` : `Ends ${rel(P.os11Eom)}`}. OS 11 builds are not indexed here.`],
    ['UMS 6', `Bug-fix maintenance until <b>${fmt(P.ums6Eom)}</b>.`, `${days(P.ums6Eom,today) >= 0 ? `Ended ${rel(P.ums6Eom)}` : `Ends ${rel(P.ums6Eom)}`}. UMS 6 builds are not indexed here.`],
  ];
  $('rules').innerHTML = `<table class="rtable policy-table"><thead><tr><th>Product</th><th>IGEL's published policy</th><th>Release data (as of ${fmt(today)})</th></tr></thead><tbody>${
    rows.map(([k,policy,data]) => `<tr><td><strong>${k}</strong></td><td>${policy}</td><td>${data}</td></tr>`).join('')}</tbody></table>
    <p class="callout">IGEL publishes no per-version end-of-support dates for 12.x lines. A line's build span is the time between its first and latest build in the catalog; it measures release activity, not the support term.</p>`;
  $('src').innerHTML = `<h4>Source</h4><p><a href="${esc(P.source)}" target="_blank" rel="noopener">IGEL Product Lifecycle (KB)</a></p>
    <p style="color:var(--muted)">Checked ${P.checked ? fmt(P.checked) : '<span class="warn">using cached copy (fetch failed)</span>'} · page hash <code>${esc(P.pageHash)}</code></p>
    <p><a href="api/support.json">api/support.json</a></p>`;
}

$('filters').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  filter = b.dataset.f; history.replaceState(null, '', location.pathname+location.search+(filter==='all'?'':'#'+filter)); render();
});
$('olderLines').onclick = () => { showOlder = !showOlder; render(); };
addEventListener('hashchange', () => {
  const h = location.hash.slice(1), line = S.lines.find(L => L.id === h);
  if (line) {
    if (filter !== 'all') filter = line.product;
    if (line.status === 'superseded') showOlder = true;
    render(); $(line.id).scrollIntoView({block:'center'});
  } else if (['os','ums'].includes(h)) { filter = h; render(); }
});
render();
async function loadEnvironments(){
  const host = $('envMatrix');
  try {
    const response = await fetch('api/ums-environments.json');
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    const rows = await response.json();
    const builds = window.IGEL.releases.filter(r => r.product === 'ums');
    for (const select of [$('envFirst'), $('envSecond')]) {
      const groups = new Map();
      for (const r of builds) {
        const line = r.version.split('.').slice(0,2).join('.');
        if (!groups.has(line)) {
          const group = document.createElement('optgroup');
          group.label = `UMS ${line}.x`;
          groups.set(line, group);
          select.append(group);
        }
        groups.get(line).append(new Option(`${r.version}${r.id === window.IGEL.latest.ums ? ' · Latest' : ''}`, r.id));
      }
    }
    $('envFirst').value = window.IGEL.latest.ums;
    function draw(){
      const ids = [...new Set([$('envFirst').value, $('envSecond').value].filter(Boolean))];
      const release = id => builds.find(r => r.id === id);
      const compare = ids.length === 2;
      $('envDiff').hidden = !compare;
      if (!compare) $('envDiff').setAttribute('aria-pressed','false');
      const only = $('envDiff').getAttribute('aria-pressed') === 'true';
      const normalize = s => s.toLowerCase().replace(/[()]/g,'').replace(/\s*[-–]\s*/g,'-').replace(/\s+/g,' ').trim();
      const windowsYear = text => Number(/^Microsoft Windows Server (\d{4})\b/i.exec(text)?.[1] || 0);
      const newest = ids.map(id => Math.max(0, ...(rows[id]?.server || []).map(windowsYear)));
      let differences = 0;
      const body = Object.entries({server:'Server OS',client:'Client OS',database:'Database',browser:'Browser'}).map(([key,label]) => {
        const cols = ids.map(id => new Map((rows[id]?.[key] || []).map(v => [normalize(v), v])));
        const keys = [...new Set(cols.flatMap(col => [...col.keys()]))];
        const differs = k => compare && cols.some(col => !col.has(k));
        const changes = keys.filter(differs).length;
        differences += changes;
        const families = new Map();
        for (const k of keys.filter(k => !only || differs(k)).sort((a,b) => Number(differs(b))-Number(differs(a)))) {
          const text = cols.find(col => col.has(k)).get(k);
          const os = (key === 'server' || key === 'client') &&
            /^(?:Microsoft (Windows Server|Windows)|(Ubuntu|Oracle Linux|Red Hat Enterprise Linux \(RHEL\)|Amazon Linux))\s+(?=\d)/i.exec(text);
          const db = key === 'database' && /^(Microsoft SQL Server|Oracle)\s+(?=\d)/i.exec(text);
          const family = os ? os[1] || 'Linux' : db ? db[1] : k;
          if (!families.has(family)) families.set(family, []);
          families.get(family).push({k, distro: os?.[2]?.replace('Red Hat Enterprise Linux (RHEL)','RHEL') || '', prefix: os?.[0] || db?.[0]});
        }
        if (only && !changes) return '';
        const content = `<div class="env-builds">${cols.map((col,i) => {
          const unique = '<small class="env-unique">Only here</small>';
          const boxes = [...families].map(([family, items]) => {
            const listed = items.filter(x => col.has(x.k));
            if (!listed.length) return '';
            if (!listed[0].prefix) return `<li>${esc(col.get(listed[0].k))}${differs(listed[0].k) ? unique : ''}</li>`;
            const versions = new Map();
            const bullets = [];
            for (const {k,distro,prefix} of listed) {
              const text = col.get(k);
              const v = text.slice(prefix.length).replace(/\s+\(?64 bit\)?/i,'').replace(/\s+\(with cluster support\)$/i,'');
              const latestWindows = key === 'server' && newest[i] && windowsYear(text) === newest[i];
              if (!versions.has(distro)) versions.set(distro, []);
              versions.get(distro).push(esc(v) + (differs(k) ? unique : ''));
              bullets.push(`<li>${esc(text)}${latestWindows ? ' <span class="env-latest">Latest supported</span>' : ''}</li>`);
            }
            return `<li><details open><summary><strong>${esc(family)}</strong> · ${[...versions].map(([d,vs]) =>
              `${d ? esc(d)+' ' : ''}${vs.join(', ')}`).join('; ')}</summary><ul>${bullets.join('')}</ul></details></li>`;
          }).join('');
          return `<div>${compare ? `<h4>UMS ${esc(release(ids[i]).version)}</h4>` : ''}${boxes ? `<ul class="env-boxes">${boxes}</ul>` :
            `<p class="env-absent">${!rows[ids[i]] ? 'Not yet indexed' : only && col.size ? 'No listings unique to this build.' : 'No listings for this category.'}</p>`}</div>`;
        }).join('')}</div>`;
        return `<details class="env-card" open><summary><strong>${label}</strong>${compare ? ` · ${changes} difference${changes===1?'':'s'}` : ''}</summary>${content}</details>`;
      }).join('');
      host.innerHTML = `<p role="status">${compare ? `${differences} listing difference${differences===1?'':'s'} between these builds` : 'Showing one build'}</p>
        <div class="env-categories">${body}</div><p>${ids.map(id => `<a href="${esc(rows[id]?.url || release(id).url)}" target="_blank" rel="noopener">UMS ${esc(release(id).version)} notes ↗</a>`).join(' · ')}</p>`;
    }
    $('envFirst').onchange = $('envSecond').onchange = draw;
    $('envDiff').onclick = () => {
      $('envDiff').setAttribute('aria-pressed', String($('envDiff').getAttribute('aria-pressed') !== 'true'));
      draw();
    };
    $('envPickers').hidden = false; draw();
  } catch (error) { host.textContent = `Could not load the UMS environment matrix: ${error.message}`; }
}
if (!$('environments').classList.contains('inactive-view')) loadEnvironments();
const target = location.hash.length > 4 && document.getElementById(location.hash.slice(1));
if (target) { target.scrollIntoView({block:'center'}); target.style.outline = '2px solid var(--accent)'; }
})();
