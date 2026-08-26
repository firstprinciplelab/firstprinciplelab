
'use strict';

// src/view/runtime/client.js

/**
 * Convert value to string for text nodes.
 */

function str(v) {
  return v == null ? '' : String(v);
}

function removeRange(start, end) {
  // Remove all siblings between start and end (exclusive)
  let n = start.nextSibling;
  while (n && n !== end) {
    const next = n.nextSibling;
    n.remove();
    n = next;
  }
}

function setHTMLRange(start, end, html) {
  // Replace nodes between markers with parsed HTML
  removeRange(start, end);

  const tpl = document.createElement('template');
  tpl.innerHTML = str(html);

  end.parentNode.insertBefore(tpl.content, end);
}

function ensureTextNodeBetween(start, end) {
  // For text bindings we expect a text node between markers.
  // If SSR produced empty output, there may be none; create it.
  let n = start.nextSibling;
  while (n && n !== end) {
    if (n.nodeType === 3) return n; // Text
    n = n.nextSibling;
  }
  const t = document.createTextNode('');
  end.parentNode.insertBefore(t, end);
  return t;
}

function parseMarker(data) {
  // data examples:
  //   "rv:t:12"
  //   "/rv:t:12"
  //   "rv:h:3"
  //   "/rv:h:3"
  if (!data) return null;

  const s = data.trim();
  let close = false;
  let body = s;

  if (s[0] === '/') {
    close = true;
    body = s.slice(1);
  }

  // body is "rv:t:12" or "rv:h:3"
  if (!body.startsWith('rv:')) return null;

  const parts = body.split(':'); // ["rv","t","12"]
  if (parts.length !== 3) return null;

  const kind = parts[1]; // "t" | "h"
  const id = Number(parts[2]);

  if ((kind !== 't' && kind !== 'h') || !Number.isFinite(id)) return null;

  return { close, kind, id };
}

function scanParts(root) {
  const textParts = new Map(); // id -> textNode
  const htmlParts = new Map(); // id -> {start,end}

  const stack = []; // nested markers

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT, null);

  while (walker.nextNode()) {
    const c = walker.currentNode;
    const info = parseMarker(c.data);
    if (!info) continue;

    if (!info.close) {
      stack.push({ kind: info.kind, id: info.id, node: c });
      continue;
    }

    // Close marker: find matching open marker from top
    let open = null;
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].kind === info.kind && stack[i].id === info.id) {
        open = stack[i];
        stack.length = i; // pop to i (remove open and any nested markers above it)
        break;
      }
    }

    if (!open) continue;

    if (info.kind === 't') {
      const t = ensureTextNodeBetween(open.node, c);
      textParts.set(info.id, t);
    } else {
      htmlParts.set(info.id, { start: open.node, end: c });
    }
  }

  return { textParts, htmlParts };
}

/**
 * hydrate(root, bindings, ctx, Reactive)
 * - bindings: [{id, kind:'t'|'h', get(ctx)->any}]
 * - Reactive: optional { effect(fn) }
 */
export function hydrate(root, bindings, ctx, Reactive) {
  const { textParts, htmlParts } = scanParts(root);

  const effect = (Reactive && typeof Reactive.effect === 'function')
    ? Reactive.effect
    : (fn) => { fn(); };

  for (const b of bindings) {
    if (b.kind === 't') {
      const node = textParts.get(b.id);
      if (!node) continue; // Part not present (e.g., in inactive @if branch SSR'd out)
      let last = null;

      effect(() => {
        const v = str(b.get(ctx));
        if (v !== last) {
          node.nodeValue = v;
          last = v;
        }
      });

      continue;
    }

    if (b.kind === 'h') {
      const range = htmlParts.get(b.id);
      if (!range) continue;
      let last = null;

      effect(() => {
        const v = str(b.get(ctx));
        if (v !== last) {
          setHTMLRange(range.start, range.end, v);
          last = v;
        }
      });

      continue;
    }
  }

  return { textParts, htmlParts };
}

// Convenience global (so DOM modules can call it without imports)
if (typeof globalThis !== 'undefined') {
  globalThis.RawnodeViewRuntime = globalThis.RawnodeViewRuntime || {};
  globalThis.RawnodeViewRuntime.hydrate = hydrate;
}


