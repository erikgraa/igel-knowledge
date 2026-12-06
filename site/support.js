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
        <h3><a href="index.html#${esc(f.id)}/${i+1}">${esc(s.title)}</a></h3><p>${esc(s.what)}</p></div>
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
  $('rules').innerHTML = [
    `<b>IGEL OS 12:</b> at least a <b>${P.os12MinYears}-year</b> lifecycle for every stable release. Next lifecycle milestone update: <b>${esc(P.os12Milestone)}</b>.`,
    `<b>LTS:</b> each LTS version has a <b>${P.ltsYears}-year</b> lifecycle, aligned with Debian, and the next LTS ships with at least <b>${P.ltsOverlapMonths} months</b> overlap. Bug and security fixes only.`,
    `<b>UMS 12:</b> at least a <b>${P.umsMinYears}-year</b> lifecycle per stable release, with about 3 rolling releases a year.`,
    `<b>IGEL OS 11:</b> updates until <b>${fmt(P.os11Eom)}</b>, with active maintenance or an OS 11 subscription.`,
    `<b>UMS 6:</b> bug-fix maintenance until <b>${fmt(P.ums6Eom)}</b>.`,
    `IGEL publishes no per-version end-of-support dates for 12.x lines. "Maintained" and "Superseded" are derived from release activity (as of ${fmt(today)}), and the LTS end is estimated from the first LTS build.`
  ].map(x => `<li>${x}</li>`).join('');
  $('src').innerHTML = `<h4>📄 Source</h4><p><a href="${esc(P.source)}" target="_blank" rel="noopener">IGEL Product Lifecycle (KB)</a></p>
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
/* ---------- UMS supported environments ----------
   IGEL's notes list environments as free text with varying formatting. Each entry is parsed into a family
   (Windows Server, PostgreSQL, …) and a version, so builds can be shown as a matrix and compared. */
const ENV_SECTIONS = [
  ['server', 'Server OS', 'Where the UMS Server can be installed'],
  ['client', 'Console OS', 'Where the UMS Console (desktop admin app) runs'],
  ['database', 'Database', 'Where UMS can keep its data'],
  ['browser', 'Web App browser', 'Browsers supported for the UMS Web App'],
];
// Families whose entry is one range or minimum ("11–18", "154+") rather than a list of discrete versions
const RANGE = new Set(['PostgreSQL', 'Aurora PostgreSQL', 'Apache Derby', 'Edge', 'Firefox', 'Chrome']);
const ENV_PATTERNS = [
  [/^Microsoft Windows Server (\d{4}(?: R2)?)/i, 'Windows Server'],
  [/^Microsoft Windows (\d+(?:\.\d)?)/i, 'Windows'],
  [/^Ubuntu (\d+\.\d+)/i, 'Ubuntu'],
  [/^Oracle Linux (\d+)/i, 'Oracle Linux'],
  [/^Red Hat Enterprise Linux \(RHEL\) (\d+)/i, 'RHEL'],
  [/^Amazon Linux (\d+)/i, 'Amazon Linux'],
  [/^Microsoft SQL Server (\d{4})/i, 'SQL Server'],
  [/^Oracle (\d+c)\b/i, 'Oracle Database'],
  [/^Amazon Aurora.*?PostgreSQL\D*(\d+)\s*[-–]\s*(\d+)/i, 'Aurora PostgreSQL'],
  [/^PostgreSQL (.+)$/i, 'PostgreSQL'],
  [/^Apache Derby (.+)$/i, 'Apache Derby'],
  [/^Azure SQL Managed Instance/i, 'Azure SQL Managed Instance'],
  [/^Microsoft Edge (\d+)/i, 'Edge', 'browser'],
  [/^Mozilla Firefox (\d+)/i, 'Firefox', 'browser'],
  [/^Google Chrome (\d+)/i, 'Chrome', 'browser'],
];
const dash = s => s.replace(/\s*[-–]\s*/g, '–');
function parseEnv(text, cat){
  const s = text.trim();
  if (/^(Browser \(Web App\):|Changed:|Important:)/i.test(s)) return null;
  if (/^Regular support|has expired|will no longer|Starting with UMS/i.test(s)) return {cat, note: s};
  const cluster = /cluster support/i.test(s);
  for (const [re, family, forced] of ENV_PATTERNS) {
    const m = re.exec(s);
    if (!m) continue;
    let ver = m[2] ? `${m[1]}–${m[2]}` : m[1] || '';
    if (family === 'PostgreSQL' || family === 'Apache Derby') ver = dash(ver.replace(/\s*\(.*$/, ''));
    if (forced === 'browser') ver += '+';
    return {cat: forced || cat, family, ver, cluster};
  }
  return {cat, family: s, ver: ''};
}
const natural = (a, b) => a.localeCompare(b, undefined, {numeric: true});

async function loadEnvironments(){
  const host = $('envMatrix');
  try {
    const response = await fetch('api/ums-environments.json');
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    const raw = await response.json();
    const builds = window.IGEL.releases.filter(r => r.product === 'ums').sort((a, b) => b.date.localeCompare(a.date));
    const release = id => builds.find(r => r.id === id);
    // Parsed view of every indexed build: {section: {family: {vers:Set, cluster}}, notes: {section: [text]}}
    const parsed = {};
    for (const [id, row] of Object.entries(raw)) {
      const out = {notes: {}};
      for (const [cat] of ENV_SECTIONS) out[cat] = {};
      for (const [cat] of ENV_SECTIONS) for (const text of row[cat] || []) {
        const e = parseEnv(text, cat);
        if (!e) continue;
        if (e.note) { (out.notes[e.cat] ||= []).includes(e.note) || out.notes[e.cat].push(e.note); continue; }
        const f = out[e.cat][e.family] ||= {vers: new Set(), cluster: false};
        if (e.ver) f.vers.add(e.ver);
        f.cluster ||= e.cluster;
      }
      parsed[id] = out;
    }
    const indexed = builds.filter(r => parsed[r.id]);
    // When each family/version was first and last listed, oldest build first
    const firstSeen = new Map(), lastSeen = new Map();
    for (const r of [...indexed].reverse()) for (const [cat] of ENV_SECTIONS) for (const [fam, f] of Object.entries(parsed[r.id][cat])) {
      for (const v of RANGE.has(fam) ? [''] : f.vers.size ? f.vers : ['']) {
        const key = `${cat}|${fam}|${v}`;
        if (!firstSeen.has(key)) firstSeen.set(key, r);
        lastSeen.set(key, r);
      }
    }
    const short = r => r.version.replace(/^(\d+\.\d+)\.\d+$/, '$1');

    for (const select of [$('envFirst'), $('envSecond')]) {
      const groups = new Map();
      for (const r of indexed) {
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
    $('envFirst').value = parsed[window.IGEL.latest.ums] ? window.IGEL.latest.ums : indexed[0].id;

    // Shortcuts for the most common comparisons
    const previousLine = id => { const r = release(id), line = r.support.line; return indexed.find(x => x.support.line !== line && x.date < r.date); };
    const yearBefore = id => { const r = release(id), cut = new Date(Date.parse(r.date) - 365*864e5).toISOString().slice(0,10); return indexed.find(x => x.date <= cut); };
    function shortcuts(){
      const id = $('envFirst').value, prev = previousLine(id), year = yearBefore(id);
      $('envQuick').innerHTML = [
        prev && `<button type="button" class="chip" data-with="${prev.id}">vs previous line (${esc(prev.version)})</button>`,
        year && `<button type="button" class="chip" data-with="${year.id}">vs a year earlier (${esc(year.version)})</button>`,
        $('envSecond').value && '<button type="button" class="chip" data-with="">Clear comparison</button>',
      ].filter(Boolean).join('');
    }
    $('envQuick').onclick = e => { const b = e.target.closest('[data-with]'); if (!b) return; $('envSecond').value = b.dataset.with; draw(); };

    function draw(){
      shortcuts();
      const a = $('envFirst').value, bId = $('envSecond').value && $('envSecond').value !== a ? $('envSecond').value : '';
      const compare = !!bId;
      // In comparisons the older build is the baseline, so "+" always means newer support
      const [oldId, newId] = !compare ? [null, a] : release(a).date >= release(bId).date ? [bId, a] : [a, bId];
      const cur = parsed[newId], base = compare ? parsed[oldId] : null;
      const only = compare && $('envDiff').getAttribute('aria-pressed') === 'true';
      $('envDiff').hidden = !compare;
      let added = 0, removed = 0, changed = 0;
      const sections = ENV_SECTIONS.map(([cat, title, hint]) => {
        const fams = [...new Set([...Object.keys(cur[cat]), ...(base ? Object.keys(base[cat]) : [])])];
        // Versions dropped earlier stay visible (faded) in single-build view, so nothing silently disappears
        const rows = fams.map(fam => {
          const now = cur[cat][fam], was = base?.[cat][fam];
          const cluster = (now || was)?.cluster ? '<small>with cluster support</small>' : '';
          let chips = '', diff = false;
          if (RANGE.has(fam)) {
            const n = now ? [...now.vers][0] || '✓' : '', o = was ? [...was.vers][0] || '✓' : '';
            if (compare && n !== o) {
              diff = true;
              if (!n) { removed++; chips = `<span class="vchip gone">− ${esc(o)}</span>`; }
              else if (!o) { added++; chips = `<span class="vchip added">+ ${esc(n)}</span>`; }
              else { changed++; chips = `<span class="vchip was">${esc(o)}</span><span class="arrow">→</span><span class="vchip added">${esc(n)}</span>`; }
            } else if (n) chips = `<span class="vchip">${esc(n)}</span>`;
          } else {
            const nv = now ? [...now.vers] : [], ov = was ? [...was.vers] : [];
            const all = [...new Set([...nv, ...ov])].sort(natural);
            if (!all.length) {
              const inNow = !!now, inWas = !!was;
              if (compare && inNow !== inWas) { diff = true; inNow ? added++ : removed++; chips = `<span class="vchip ${inNow?'added':'gone'}">${inNow?'+ Supported':'− Removed'}</span>`; }
              else if (inNow) chips = '<span class="vchip">Supported</span>';
            } else chips = all.map(v => {
              const inNow = nv.includes(v), inWas = ov.includes(v);
              if (compare && inNow && !inWas) { diff = true; added++; return `<span class="vchip added">+ ${esc(v)}</span>`; }
              if (compare && !inNow) { diff = true; removed++; return `<span class="vchip gone">− ${esc(v)}</span>`; }
              const first = firstSeen.get(`${cat}|${fam}|${v}`);
              const fresh = !compare && first && first.id !== indexed[indexed.length-1].id && Date.parse(release(newId).date) - Date.parse(first.date) < 365*864e5;
              return `<span class="vchip" title="${first ? `First listed in UMS ${esc(first.version)}` : ''}">${esc(v)}${fresh ? `<em>new in ${esc(short(first))}</em>` : ''}</span>`;
            }).join('');
          }
          // Versions this family used to list but the build no longer does
          const gone = !compare && !RANGE.has(fam) ? [...lastSeen].filter(([k, r]) => {
            const [c, f, v] = k.split('|');
            // Only drops from the last two years: older ones are history, not news
            return c === cat && f === fam && v && !(now?.vers.has(v)) && r.date < release(newId).date
              && Date.parse(release(newId).date) - Date.parse(r.date) < 730*864e5;
          }).map(([k, r]) => `<span class="vchip dropped" title="Last listed in UMS ${esc(r.version)}"><s>${esc(k.split('|')[2])}</s><em>until ${esc(short(r))}</em></span>`).join('') : '';
          if (only && !diff) return '';
          if (!chips && !gone) return '';
          return `<tr class="${!now ? 'is-gone' : ''}"><th scope="row">${esc(fam)}${cluster}</th><td>${chips}${gone}</td></tr>`;
        }).join('');
        const notes = (cur.notes[cat] || []).map(n => `<li>${esc(n)}</li>`).join('');
        if (only && !rows) return '';
        return `<section class="env-section"><div class="env-head"><h3>${title}</h3><p>${hint}</p></div>
          ${rows ? `<table class="env-table"><tbody>${rows}</tbody></table>` : '<p class="env-absent">Nothing listed for this build.</p>'}
          ${notes ? `<ul class="env-notes">${notes}</ul>` : ''}</section>`;
      }).join('');
      const title = compare
        ? `<h3 class="env-title">UMS ${esc(release(oldId).version)} → ${esc(release(newId).version)}</h3><p class="env-summary">${added+removed+changed ? `<span class="vchip added">${added} added</span> <span class="vchip gone">${removed} removed</span>${changed ? ` <span class="vchip was">${changed} changed range${changed>1?'s':''}</span>` : ''}` : 'No differences in the listed environments.'}</p>`
        : `<h3 class="env-title">Supported by UMS ${esc(release(newId).version)}</h3><p class="env-summary"><span class="vchip"><em>new</em></span> first listed in the past year · <span class="vchip dropped"><s>struck</s></span> dropped in the past two years · hover a version for when it was first listed.</p>`;
      host.innerHTML = `${title}<div class="env-grid">${sections || '<p>No differences in the listed environments.</p>'}</div>
        <p class="quiet-note">From IGEL’s “Supported Environment” notes: ${[newId, oldId].filter(Boolean).map(id => `<a href="${esc(raw[id]?.url || release(id).url)}" target="_blank" rel="noopener">UMS ${esc(release(id).version)} ↗</a>`).join(' · ')}. A difference in the notes is not proof that support was added or removed.</p>`;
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
