// Renders a slide's "how to enable it" entries. Shell, PowerShell and API snippets stay code; everything else
// (menu paths, registry keys, notes) becomes a short how-to: which app, the menu crumbs, the setting, the key.
(() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const CODE_LABELS = new Set(['IGEL OS shell', 'PowerShell', 'IMI API', 'Tool']);
  const KEY = /^([a-z][\w%-]*(?:\.[\w%-]+){2,})\b\s*(.*)$/;
  const NOT_KEYS = /\.(com|net|org|dev|io|json|xml|html|txt|sh|exe|msi|ps1|zip|conf|cfg|log|pem|crt)$/i;
  const isPath = line => !line.startsWith('#') && /\s+>\s+/.test(line);
  const isKey = line => { const m = KEY.exec(line); return m && !NOT_KEYS.test(m[1]); };
  // A short lowercase line with a flag or a hyphenated tool name reads as a command, not a sentence
  const isCommand = line => !/[A-Z]/.test(line[0]) && !/[.:]$/.test(line) && (/\s-{1,2}\w/.test(line) || /^[a-z]+-[a-z]+\s/.test(line));
  const inlineKeys = text => esc(text).replace(/(^|[\s(])([a-z][\w-]*(?:\.[\w%-]+){2,})(?=[\s),.;:]|$)/g,
    (m, pre, k) => NOT_KEYS.test(k) ? m : `${pre}<code class="regkey">${k}</code>`);

  // Which app a menu path lives in, from the snippet's label, the path itself and the product
  function whereFor(label, first, product) {
    if (label === 'Web App') return 'In the UMS Web App';
    if (label === 'UMS' || /^UMS\b/.test(first) || product === 'ums') return 'In the UMS Console';
    if (first === 'IGEL Setup') return 'In IGEL Setup on the device, or in a UMS profile';
    return 'In a UMS profile, or IGEL Setup on the device';
  }
  function kinds(code) {
    const lines = code.split('\n').map(l => l.trim()).filter(Boolean);
    return {lines, path: lines.some(isPath), key: lines.some(l => isKey(l.replace(/^#\s*(Registry:\s*)?/i, '')))};
  }

  window.IGELSnippets = {
    // Readable tab names: "Info" says nothing about what is behind it
    tabLabel({label, code}) {
      if (label === 'Profile (UMS)') return 'UMS profile';
      if (label !== 'Info') return label;
      const k = kinds(code);
      return k.path ? 'Where to set it' : k.key ? 'Registry key' : k.lines.every(l => !l.startsWith('#') && isCommand(l)) ? 'Commands' : 'Notes';
    },
    menuGuide({label, code}, product) {
      if (CODE_LABELS.has(label) || label === 'Warning') return null;
      const {lines} = kinds(code);
      const guide = document.createElement('div');
      guide.className = 'web-guide howto';
      const parts = [];
      for (const raw of lines) {
        if (isPath(raw)) {
          let steps = raw.split(/\s+>\s+/);
          const where = whereFor(label, steps[0], product);
          if (steps[0] === 'IGEL Setup' && steps.length > 1) steps = steps.slice(1);
          const last = steps.pop();
          parts.push(`<div class="where"><span class="where-app">${esc(where)}, go to</span>
            <ol class="crumbs" aria-label="Menu path">${steps.map(s => `<li>${esc(s)}</li>`).join('')}<li class="target">${esc(last)}</li></ol></div>`);
          continue;
        }
        const text = raw.replace(/^#\s*/, '');
        const keyLine = text.replace(/^Registry:\s*/i, '');
        const m = isKey(keyLine) && KEY.exec(keyLine);
        if (m) {
          const rest = m[2].replace(/^[—:–-]\s*/, '');
          parts.push(`<div class="keyrow"><span class="keylabel">Registry key</span><code class="regkey">${esc(m[1])}</code>${rest ? `<span class="keynote">${inlineKeys(rest)}</span>` : ''}</div>`);
        } else if (!raw.startsWith('#') && isCommand(raw)) {
          parts.push(`<pre class="cmd"><code>${esc(raw)}</code></pre>`);
        } else {
          parts.push(`<p>${inlineKeys(text)}</p>`);
        }
      }
      if (!parts.length) return null;
      guide.innerHTML = parts.join('');
      return guide;
    },
    terminal(highlighted) {
      return `<div class="ps-terminal"><div class="ps-title"><span aria-hidden="true">❯_</span> PowerShell</div><pre><code>${highlighted}</code></pre></div>`;
    },
    async copy(button, text) {
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied ✓';
      } catch {
        button.textContent = 'Copy unavailable — select text';
      }
      setTimeout(() => { button.textContent = 'Copy'; }, 2400);
    }
  };
})();
