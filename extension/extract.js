// Chrome injects the function on its own. It has no access to the panel’s imports.
export function inspectPage() {
  const declarations = document.querySelectorAll('script[type="application/leporo+json" i]');
  let raw = null;
  if (declarations.length) {
    const script = declarations[0];
    raw = declarations.length === 1 && !script.hasAttribute('src') ? script.textContent || '' : '';
    if (raw.length > 65536) raw = '';
  }

  const skip = [
    'script,style,noscript,template,iframe,canvas,object,svg,nav,footer,aside,dialog,form,body > header',
    'button,input,textarea,select,option,output,label,[hidden],[inert]',
    '[aria-hidden="true" i],[role="textbox"],[role="searchbox"],[role="navigation"],[role="banner"]',
    '[role="dialog"],[role="menu"],[role="button"],[role="contentinfo"],details:not([open])',
    '[data-private],[data-sensitive],[data-nosnippet],[data-leporo-ignore],.sr-only,.visually-hidden'
  ].join(',');
  /** @param {Element} el */
  function excluded(el) {
    if (el.matches(skip) || (el instanceof HTMLElement && el.isContentEditable)) return true;
    const style = getComputedStyle(el);
    return style.display === 'none' || style.visibility !== 'visible' ||
      style.opacity === '0' || style.contentVisibility === 'hidden';
  }
  /** @param {Element | null} el */
  function readable(el) {
    while (el) {
      if (excluded(el)) return false;
      el = el.parentElement;
    }
    return true;
  }
  const selected = window.getSelection();
  const range = selected?.rangeCount && !selected.isCollapsed ? selected.getRangeAt(0) : null;
  const root = !range && (Array.from(document.querySelectorAll('article')).find(readable) ||
    Array.from(document.querySelectorAll('main, [role="main"]')).find(readable)) || document.body;
  const limit = 12000;
  let text = '', lastBlock;
  if (root && readable(root)) {
    // Filtering even a selection avoids picking up text from form fields or hidden siblings.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node => {
      if (range && !range.intersectsNode(node)) return NodeFilter.FILTER_REJECT;
      if (node instanceof Element && excluded(node)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    });
    for (let node = walker.nextNode(); node && text.length <= limit; node = walker.nextNode()) {
      if (node instanceof HTMLBRElement) text += '\n';
      if (!(node instanceof Text) || !node.parentElement) continue;
      const block = node.parentElement.closest('p,pre,h1,h2,h3,h4,h5,h6,li,blockquote,section,div,td,th,figcaption');
      let part = node.data.slice(range?.startContainer === node ? range.startOffset : 0,
        range?.endContainer === node ? range.endOffset : undefined);
      const pre = block?.localName === 'pre';
      if (!pre) part = part.replace(/\s+/g, ' ');
      if (block !== lastBlock) {
        if (!pre && !part.trim()) continue;
        if (text && !text.endsWith('\n')) text += '\n';
        if (!pre) part = part.trimStart();
      }
      text += part.slice(0, limit + 1 - text.length);
      lastBlock = block;
    }
  }
  const title = document.title.replace(/[\s\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim() || location.hostname;
  return {
    url: location.href,
    language: document.documentElement.lang.toLowerCase().match(/^[a-z]{2,3}(?=-|$)/)?.[0] || '',
    title: title.slice(0, 200).replace(/\p{Cs}$/u, '').trimEnd(),
    raw,
    text: text.slice(0, limit).replace(/[\p{Cs}\u202a-\u202e\u2066-\u2069]/gu, '').trim(),
    selection: !!range,
    truncated: text.length > limit
  };
}

/**
 * An editable excerpt for readers who want to keep a passage without using a model.
 * @param {string} title
 * @param {string} text
 * @returns {import('./reading.js').Page}
 */
export function outline(title, text) {
  /** @param {string} value @param {number} max */
  function excerpt(value, max) {
    const clean = value.replace(/[\s\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim();
    return clean.length <= max ? clean : clean.slice(0, max - 1).replace(/\p{Cs}$/u, '').trimEnd() + '…';
  }
  const summary = excerpt(text, 700);
  if (!summary) throw new Error('No readable text found. Select a passage and try again.');
  const heading = excerpt(title, 200) || excerpt(summary, 80);
  const id = heading.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/[^a-z0-9-]/gu, c => 'u' + c.codePointAt(0)?.toString(16) + '-')
    .replace(/-+/g, '-').slice(0, 120).replace(/^-|-$/g, '') || 'reading';
  return { format: 'leporo-page/1', title: heading, concepts: [{ id, title: heading, summary, requires: [] }] };
}
