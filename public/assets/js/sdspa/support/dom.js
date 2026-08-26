// export function parseHtmlDocument(html) {
//   return new DOMParser().parseFromString(String(html || ''), 'text/html');
// }

// export function parseFragment(html, context = document) {
//   const template = context.createElement('template');
//   template.innerHTML = String(html || '');
//   sanitizeFragment(template.content);
//   return template.content;
// }

// export function sanitizeFragment(root) {
//   const nodes = root.querySelectorAll?.('script, [onload], [onclick], [onerror], [oninput], [onchange], [onsubmit], [onfocus], [onblur]') || [];
//   for (const node of nodes) {
//     if (node.tagName === 'SCRIPT') {
//       node.remove();
//       continue;
//     }
//     for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name)) node.removeAttribute(attribute.name);
//   }
//   return root;
// }


export const DEFAULT_INERT_SCRIPT_TYPES =
  Object.freeze([
    'application/json',
    'application/ld+json',
    'text/plain',
  ]);

export function normalizeScriptType(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .split(';', 1)[0]
    .trim();
}

function allowedInertScriptTypes(options = {}) {
  const configured =
    options.allowedInertScriptTypes;

  const source =
    configured instanceof Set
      ? [...configured]
      : Array.isArray(configured)
        ? configured
        : DEFAULT_INERT_SCRIPT_TYPES;

  return new Set(
    source
      .map(normalizeScriptType)
      .filter(Boolean),
  );
}

export function isInertDataScriptElement(
  node,
  options = {},
) {
  if (
    !node
    || node.tagName !== 'SCRIPT'
  ) {
    return false;
  }

  /*
   * src-bearing elements belong to the SDSPA asset/module pipeline.
   * The legacy language attribute is also rejected fail-closed.
   */
  if (
    node.hasAttribute?.('src')
    || node.hasAttribute?.('language')
  ) {
    return false;
  }

  const type = normalizeScriptType(
    node.getAttribute?.('type'),
  );

  return allowedInertScriptTypes(
    options,
  ).has(type);
}

function removeEventHandlerAttributes(node) {
  for (const attribute of [
    ...(node?.attributes || []),
  ]) {
    if (/^on/i.test(attribute.name)) {
      node.removeAttribute(attribute.name);
    }
  }
}

export function parseHtmlDocument(html) {
  return new DOMParser().parseFromString(
    String(html || ''),
    'text/html',
  );
}

export function parseFragment(
  html,
  context = document,
  options = {},
) {
  const template =
    context.createElement('template');

  template.innerHTML =
    String(html || '');

  sanitizeFragment(
    template.content,
    options,
  );

  return template.content;
}

export function sanitizeFragment(
  root,
  options = {},
) {
  const nodes =
    root.querySelectorAll?.(
      [
        'script',
        '[onload]',
        '[onclick]',
        '[onerror]',
        '[oninput]',
        '[onchange]',
        '[onsubmit]',
        '[onfocus]',
        '[onblur]',
      ].join(', '),
    )
    || [];

  for (const node of nodes) {
    removeEventHandlerAttributes(node);

    if (node.tagName !== 'SCRIPT') {
      continue;
    }

    /*
     * Preserve only approved non-executable data blocks.
     *
     * Executable JavaScript, modules, import maps, speculation rules,
     * unknown script types, legacy-language scripts, and src-bearing scripts
     * are removed from the page fragment.
     */
    if (
      isInertDataScriptElement(
        node,
        options,
      )
    ) {
      continue;
    }

    node.remove();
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
