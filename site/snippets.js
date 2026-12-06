window.IGELSnippets = {
  menuGuide({label, code}) {
    if (!['Web App', 'Profile (UMS)', 'UMS', 'Info'].includes(label)) return null;
    const lines = code.split('\n').map(line => line.trim()).filter(Boolean);
    const isPath = line => !line.startsWith('#') && /\s+>\s+/.test(line);
    if (!lines.some(isPath)) return null;
    const guide = document.createElement('div');
    guide.className = 'web-guide';
    for (const line of lines) {
      if (!isPath(line)) {
        const note = document.createElement('p');
        note.textContent = line.replace(/^#\s*/, '');
        guide.append(note);
        continue;
      }
      const list = document.createElement('ol');
      list.setAttribute('aria-label', 'Menu path');
      for (const [i, step] of line.split(/\s+>\s+/).entries()) {
        const item = document.createElement('li'), badge = document.createElement('span');
        badge.className = 'step-number';
        badge.setAttribute('aria-hidden', 'true');
        badge.textContent = i + 1;
        item.append(badge, step);
        list.append(item);
      }
      guide.append(list);
    }
    return guide;
  },
  terminal(highlighted) {
    return `<div class="ps-terminal"><div class="ps-title">PowerShell</div><pre><code>${highlighted}</code></pre></div>`;
  },
  async copy(button, text) {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Copy unavailable — select text';
    }
    setTimeout(() => { button.textContent = 'Copy'; }, 2400);
  }
};
