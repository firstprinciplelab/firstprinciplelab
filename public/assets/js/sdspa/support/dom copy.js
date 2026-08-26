export function parseHtmlDocument(html) {
  return new DOMParser().parseFromString(String(html || ''), 'text/html');
}

export function parseFragment(html, context = document) {
  const template = context.createElement('template');
  template.innerHTML = String(html || '');
  sanitizeFragment(template.content);
  return template.content;
}

export function sanitizeFragment(root) {
  const nodes = root.querySelectorAll?.('script, [onload], [onclick], [onerror], [oninput], [onchange], [onsubmit], [onfocus], [onblur]') || [];
  for (const node of nodes) {
    if (node.tagName === 'SCRIPT') {
      node.remove();
      continue;
    }
    for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name)) node.removeAttribute(attribute.name);
  }
  return root;
}

export function sameOriginUrl(value, base = location.href) {
  const url = new URL(String(value), base);
  return url.origin === location.origin ? url : null;
}

export function isModifiedClick(event) {
  return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

export function shouldInterceptAnchor(anchor, event = null) {
  if (!anchor || anchor.nodeName !== 'A') return false;
  if (event && isModifiedClick(event)) return false;
  if (anchor.hasAttribute('download') || anchor.target && anchor.target !== '_self') return false;
  if (anchor.getAttribute('rel')?.split(/\s+/).includes('external')) return false;
  if (anchor.dataset.rnSdspa === 'false' || anchor.dataset.sdspa === 'false' || anchor.hasAttribute('data-no-sdspa')) return false;
  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(href)) return false;
  const url = sameOriginUrl(href);
  return Boolean(url && url.protocol.startsWith('http'));
}

export function shouldInterceptForm(form) {
  if (!form || form.nodeName !== 'FORM') return false;
  if (form.target && form.target !== '_self') return false;
  if (form.dataset.rnSdspa === 'false' || form.hasAttribute('data-no-sdspa')) return false;
  const method = String(form.method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return false;
  return Boolean(sameOriginUrl(form.action || location.href));
}

export function cssEscape(value) {
  if (globalThis.CSS?.escape) return CSS.escape(String(value));
  return String(value).replace(/[^A-Za-z0-9_-]/g, (char) => `\\${char.codePointAt(0).toString(16)} `);
}

export function elementPath(element, root = document) {
  if (!element || element === root || element === document.body) return null;
  if (element.id) return `#${cssEscape(element.id)}`;
  const key = element.getAttribute?.('data-rn-focus-key') || element.getAttribute?.('name');
  if (key) return `[data-rn-focus-key="${cssEscape(key)}"],[name="${cssEscape(key)}"]`;
  const parts = [];
  let node = element;
  while (node && node !== root && node.nodeType === 1 && parts.length < 6) {
    const parent = node.parentElement;
    const index = parent ? [...parent.children].indexOf(node) + 1 : 1;
    parts.unshift(`${node.localName}:nth-child(${index})`);
    node = parent;
  }
  return parts.join('>') || null;
}

export function applyAttributes(target, source, options = {}) {
  const preserve = new Set(options.preserve || []);
  for (const attribute of [...target.attributes]) {
    if (!preserve.has(attribute.name) && !source.hasAttribute(attribute.name)) target.removeAttribute(attribute.name);
  }
  for (const attribute of [...source.attributes]) {
    if (!/^on/i.test(attribute.name)) target.setAttribute(attribute.name, attribute.value);
  }
}
