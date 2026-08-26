import { parseHtmlDocument } from '../support/dom.js';

export class HeadManager {
  constructor(options = {}) {
    this.document = options.document || document;
    this.managed = new Map();
    this.preserveSelectors = options.preserveSelectors || [
      'script[type="importmap"]',
      '[data-rn-core]',
      '[data-rn-sdspa-core]',
      '[data-rn-persist]',
      '[data-rn-asset]',
      'meta[charset]',
      'meta[name="viewport"]',
      'base',
    ];
    this._seed();
  }

  snapshot() {
    return {
      title: this.document.title,
      managed: new Map([...this.managed].map(([key, node]) => [key, node.cloneNode(true)])),
      htmlAttributes: Object.fromEntries([...this.document.documentElement.attributes].map((entry) => [entry.name, entry.value])),
      bodyAttributes: Object.fromEntries([...this.document.body.attributes].map((entry) => [entry.name, entry.value])),
    };
  }

  commit(page) {
    const previous = this.snapshot();
    const source = page.document?.head != null
      ? parseHtmlDocument(`<!doctype html><html><head>${page.document.head}</head><body></body></html>`).head
      : parseHtmlDocument(`<!doctype html><html><head>${page.head?.html || ''}</head><body></body></html>`).head;
    const desired = new Map();
    for (const node of [...source.children]) {
      if (!safeHeadNode(node)) continue;
      const key = headKey(node);
      if (!key || desired.has(key)) continue;
      desired.set(key, node);
    }
    if (page.title != null) this.document.title = page.title;
    else if (page.head?.title != null) this.document.title = page.head.title;

    for (const [key, node] of [...this.managed]) {
      if (!desired.has(key)) {
        node.remove();
        this.managed.delete(key);
      }
    }
    for (const [key, sourceNode] of desired) {
      const current = this.managed.get(key) || findEquivalent(this.document.head, sourceNode);
      if (current) {
        if (current.outerHTML !== sourceNode.outerHTML && !this._preserved(current)) {
          const clone = sourceNode.cloneNode(true);
          clone.dataset.rnSdspaHead = '1';
          current.replaceWith(clone);
          this.managed.set(key, clone);
        } else {
          if (!this._preserved(current)) current.dataset.rnSdspaHead = '1';
          this.managed.set(key, current);
        }
      } else {
        const clone = sourceNode.cloneNode(true);
        clone.dataset.rnSdspaHead = '1';
        this.document.head.append(clone);
        this.managed.set(key, clone);
      }
    }
    applyDocumentAttributes(this.document.documentElement, page.document?.htmlAttributes || {}, ['data-rn-sdspa', 'data-rn-sdspa-protocol', 'data-rn-sdspa-layout', 'data-rn-sdspa-layout-build', 'data-rn-sdspa-import-map', 'data-rn-sdspa-page']);
    applyDocumentAttributes(this.document.body, page.document?.bodyAttributes || {}, ['class', 'data-rn-theme', 'data-theme']);
    return previous;
  }

  rollback(snapshot) {
    if (!snapshot) return;
    this.document.title = snapshot.title;
    for (const node of this.managed.values()) node.remove();
    this.managed.clear();
    for (const [key, clone] of snapshot.managed) {
      this.document.head.append(clone);
      this.managed.set(key, clone);
    }
    replaceAttributes(this.document.documentElement, snapshot.htmlAttributes, this.preserveSelectors);
    replaceAttributes(this.document.body, snapshot.bodyAttributes, []);
  }

  _seed() {
    for (const node of this.document.head.querySelectorAll('[data-rn-sdspa-head]')) {
      const key = headKey(node);
      if (key) this.managed.set(key, node);
    }
  }

  _preserved(node) { return this.preserveSelectors.some((selector) => node.matches?.(selector)); }
}

function safeHeadNode(node) {
  const tag = node.tagName;
  if (tag === 'TITLE' || tag === 'META' || tag === 'BASE') return true;
  if (tag === 'STYLE') return false;
  if (tag === 'SCRIPT') return node.type === 'application/ld+json' || node.type === 'application/json';
  if (tag === 'LINK') return node.rel !== 'stylesheet' && node.rel !== 'modulepreload' && node.rel !== 'preload' && node.rel !== 'preconnect';
  return false;
}
function headKey(node) {
  if (node.tagName === 'TITLE') return 'title';
  if (node.tagName === 'META') return `meta:${node.getAttribute('name') || node.getAttribute('property') || node.getAttribute('http-equiv') || node.getAttribute('charset') || node.outerHTML}`;
  if (node.tagName === 'LINK') return `link:${node.rel}:${node.href}`;
  if (node.tagName === 'BASE') return `base:${node.href}`;
  if (node.tagName === 'SCRIPT') return `script:${node.type}:${node.id || node.textContent}`;
  return null;
}
function findEquivalent(head, source) {
  const key = headKey(source);
  return [...head.children].find((node) => headKey(node) === key) || null;
}
function applyDocumentAttributes(target, values, allowedExtras) {
  const allowed = new Set(['lang', 'dir', 'class', ...allowedExtras]);
  for (const [key, value] of Object.entries(values || {})) {
    if (/^on/i.test(key)) continue;
    if (allowed.has(key) || key.startsWith('data-') || key.startsWith('aria-')) target.setAttribute(key, value);
  }
}
function replaceAttributes(target, values) {
  for (const attribute of [...target.attributes]) if (!attribute.name.startsWith('data-rn-sdspa')) target.removeAttribute(attribute.name);
  for (const [key, value] of Object.entries(values || {})) if (!/^on/i.test(key)) target.setAttribute(key, value);
}

export default HeadManager;
