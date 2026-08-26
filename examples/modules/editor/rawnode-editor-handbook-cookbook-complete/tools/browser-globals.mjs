'use strict';

if (typeof globalThis.CustomEvent !== 'function') {
  globalThis.CustomEvent = class CustomEvent extends Event {
    constructor(type, options = {}) { super(type, options); this.detail = options.detail; }
  };
}

class MinimalNode extends EventTarget {
  constructor() {
    super();
    this.children = [];
    this.childNodes = this.children;
    this.attributes = new Map();
    this.dataset = Object.create(null);
    this.style = Object.create(null);
    this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    this.textContent = '';
    this.innerHTML = '';
    this.hidden = false;
    this.isConnected = false;
    this.parentNode = null;
  }
  append(...nodes) { for (const node of nodes) { if (node) { node.parentNode = this; this.children.push(node); } } }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.children.length = 0; this.append(...nodes); }
  remove() { this.parentNode = null; }
  setAttribute(name, value) { this.attributes.set(String(name), String(value)); }
  getAttribute(name) { return this.attributes.get(String(name)) ?? null; }
  hasAttribute(name) { return this.attributes.has(String(name)); }
  removeAttribute(name) { this.attributes.delete(String(name)); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  focus() {}
  attachShadow() { this.shadowRoot = new MinimalNode(); return this.shadowRoot; }
  getRootNode() { return globalThis.document; }
}

if (typeof globalThis.HTMLElement !== 'function') globalThis.HTMLElement = MinimalNode;
for (const name of ['HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLButtonElement']) {
  if (typeof globalThis[name] !== 'function') globalThis[name] = class extends globalThis.HTMLElement {};
}

if (!globalThis.customElements) {
  const registry = new Map();
  globalThis.customElements = {
    define(name, ctor) { if (!registry.has(name)) registry.set(name, ctor); },
    get(name) { return registry.get(name); },
    whenDefined(name) { return Promise.resolve(registry.get(name)); },
  };
}

if (!globalThis.document) {
  globalThis.document = {
    activeElement: null,
    body: new MinimalNode(),
    createElement() { return new MinimalNode(); },
    createTextNode(text = '') { const node = new MinimalNode(); node.textContent = String(text); return node; },
    createComment(text = '') { const node = new MinimalNode(); node.textContent = String(text); return node; },
    createDocumentFragment() { return new MinimalNode(); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {},
  };
}

if (!globalThis.window) globalThis.window = globalThis;
if (!globalThis.navigator) globalThis.navigator = { onLine: true };
if (!globalThis.CSS) globalThis.CSS = { escape: (value) => String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&') };
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 0);
if (!globalThis.cancelAnimationFrame) globalThis.cancelAnimationFrame = clearTimeout;
if (!globalThis.localStorage) {
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) { return values.get(String(key)) ?? null; },
    setItem(key, value) { values.set(String(key), String(value)); },
    removeItem(key) { values.delete(String(key)); },
    clear() { values.clear(); },
  };
}
