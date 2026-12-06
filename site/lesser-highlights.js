// Source text is vendor data, not markup: everything is escaped before it is joined into HTML.
(() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
  const NOT_KEYS = /\.(com|net|org|dev|io|json|xml|html|txt|sh|exe|msi|ps1|zip|tar|gz|deb|conf|cfg|log|pem|crt)$/i;
  // Dotted registry keys such as network.interfaces.wirelesslan.device0.show_unmanaged_enterprise_ssids become <code>
  window.IGELKeys = text => esc(text)
    .replace(/\(\s*([a-z][\w-]*(?:\.[\w%-]+){2,})\s*\)/g, (m, k) => NOT_KEYS.test(k) ? m : ` <code class="regkey">${k}</code>`)
    .replace(/(^|[\s,])([a-z][\w-]*(?:\.[\w%-]+){2,})(?=[\s,.;:]|$)/g, (m, pre, k) => NOT_KEYS.test(k) ? m : `${pre}<code class="regkey">${k}</code>`);

  // Numbered references: cite(url) returns a [n] link, list() the matching numbered source list.
  const labelOf = url => {
    try {
      const u = new URL(url);
      const host = /app\.igel\.com/.test(u.hostname) ? 'IGEL App Portal' : /kb\.igel\.com/.test(u.hostname) ? 'IGEL KB' : u.hostname;
      const parts = u.pathname.split('/').filter(Boolean);
      const app = parts.indexOf('application');
      if (app >= 0 && parts[app + 2]) return `${host} · ${parts[app + 1].replace(/_/g, ' ')} ${decodeURIComponent(parts[app + 2])} changelog`;
      const last = decodeURIComponent(parts[parts.length - 1] || '').replace(/[-_]+/g, ' ').replace(/\bigel\b/g, 'IGEL').replace(/\bums\b/g, 'UMS')
        .replace(/(\d+) (\d+) (\d+)$/, '$1.$2.$3');
      return `${host} · ${last.charAt(0).toUpperCase()}${last.slice(1)}`;
    } catch (e) { return url; }
  };
  window.IGELRefs = () => {
    const urls = [];
    return {
      cite(url) {
        if (!url) return '';
        let i = urls.indexOf(url);
        if (i < 0) { urls.push(url); i = urls.length - 1; }
        return `<a class="ref" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Source ${i + 1}">[${i + 1}]</a>`;
      },
      list(title = 'Sources') {
        return urls.length ? `<section class="refs"><h3>${esc(title)}</h3><ol>${urls.map(u => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(labelOf(u))} ↗</a></li>`).join('')}</ol></section>` : '';
      },
      get size() { return urls.length; },
    };
  };

  // "Also in this release": one row per change, area on the left, numbered source on the right
  window.IGELLesserList = function (release, refs) {
    const items = release.lesserHighlights || [];
    if (!items.length) return '';
    const own = refs || window.IGELRefs();
    const rows = items.map(h => `<li><span class="area">${esc(h.area)}</span><span class="txt">${window.IGELKeys(h.text)} ${own.cite(h.source)}</span></li>`).join('');
    return `<ul class="rd-lesser">${rows}</ul>${refs ? '' : own.list()}`;
  };
})();
