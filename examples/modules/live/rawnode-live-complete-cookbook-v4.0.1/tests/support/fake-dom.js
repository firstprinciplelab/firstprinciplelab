'use strict';

export class FakeElement {
  constructor(tagName = 'div', attributes = {}) {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.attributes = new Map(Object.entries(attributes).map(([key, value]) => [key, String(value)]));
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
    this.isConnected = true;
    this.id = attributes.id || '';
    this.value = attributes.value || '';
    this.checked = attributes.checked === 'true' || attributes.checked === true;
    this.scrollTop = 0;
    this.scrollLeft = 0;
    this.classList = new FakeClassList(this);
    this.style = Object.create(null);
    this.textContent = '';
    this._listeners = new Map();
    this._innerHTML = '';
  }

  set innerHTML(value) {
    this._innerHTML = String(value ?? '');
    if (this._innerHTML === '') {
      for (const child of this.children) { child.parentElement = null; child.isConnected = false; }
      this.children.length = 0;
    }
  }
  get innerHTML() { return this._innerHTML; }

  get firstChild() { return this.children[0] || null; }
  get nextSibling() {
    if (!this.parentElement) return null;
    const index = this.parentElement.children.indexOf(this);
    return index >= 0 ? this.parentElement.children[index + 1] || null : null;
  }

  appendChild(child) { return this.insertBefore(child, null); }
  insertBefore(child, before) {
    child.remove?.();
    child.parentElement = this;
    child.ownerDocument = this.ownerDocument;
    child.isConnected = true;
    const index = before ? this.children.indexOf(before) : -1;
    if (index === -1) this.children.push(child); else this.children.splice(index, 0, child);
    return child;
  }
  replaceWith(next) {
    const parent = this.parentElement;
    if (!parent) return;
    const index = parent.children.indexOf(this);
    if (index !== -1) {
      next.parentElement = parent;
      next.ownerDocument = parent.ownerDocument;
      parent.children[index] = next;
      this.parentElement = null;
      this.isConnected = false;
    }
  }
  remove() {
    if (!this.parentElement) { this.isConnected = false; return; }
    const index = this.parentElement.children.indexOf(this);
    if (index !== -1) this.parentElement.children.splice(index, 1);
    this.parentElement = null;
    this.isConnected = false;
  }
  contains(node) { for (let cursor = node; cursor; cursor = cursor.parentElement) if (cursor === this) return true; return false; }

  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); if (name === 'id') this.id = String(value); }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  matches(selector) { return selector.split(',').some((part) => matchesOne(this, part.trim())); }
  closest(selector) { for (let cursor = this; cursor; cursor = cursor.parentElement) if (cursor.matches(selector)) return cursor; return null; }
  querySelectorAll(selector) { const output = []; walk(this, (node) => { if (node !== this && node.matches(selector)) output.push(node); }); return output; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(name, listener) { let set = this._listeners.get(name); if (!set) this._listeners.set(name, set = new Set()); set.add(listener); }
  removeEventListener(name, listener) { this._listeners.get(name)?.delete(listener); }
  dispatchEvent(event) { event.target ||= this; for (const listener of this._listeners.get(event.type) || []) listener(event); return true; }
}

class FakeClassList {
  constructor(element) { this.element = element; this.values = new Set(); }
  add(...values) { values.forEach((value) => this.values.add(String(value))); }
  remove(...values) { values.forEach((value) => this.values.delete(String(value))); }
  contains(value) { return this.values.has(String(value)); }
  toggle(value, force) { const next = force === undefined ? !this.contains(value) : !!force; if (next) this.add(value); else this.remove(value); return next; }
}

export class FakeDocument extends FakeElement {
  constructor() { super('document'); this.nodeType = 9; this.ownerDocument = this; this.activeElement = null; this.visibilityState = 'visible'; }
  createElement(tagName) {
    if (tagName === 'template') return new FakeTemplate(this);
    const element = new FakeElement(tagName); element.ownerDocument = this; return element;
  }
  getElementById(id) { return find(this, (node) => node.id === id); }
}

class FakeTemplate extends FakeElement {
  constructor(document) { super('template'); this.ownerDocument = document; this.content = { firstElementChild: null }; }
  set innerHTML(value) {
    const source = String(value || '').trim();
    const match = source.match(/^<([a-zA-Z0-9-]+)([^>]*)>([\s\S]*)<\/\1>$/) || source.match(/^<([a-zA-Z0-9-]+)([^>]*)\/>$/);
    if (!match) { this.content.firstElementChild = null; return; }
    const attrs = Object.create(null);
    for (const entry of match[2].matchAll(/([:\w-]+)=["']([^"']*)["']/g)) attrs[entry[1]] = entry[2];
    const node = new FakeElement(match[1], attrs); node.ownerDocument = this.ownerDocument; node.textContent = match[3] || '';
    this.content.firstElementChild = node;
  }
  get innerHTML() { return ''; }
}

export function append(parent, child) { parent.appendChild(child); return child; }

function walk(root, callback) { for (const child of root.children || []) { callback(child); walk(child, callback); } }
function find(root, predicate) { let found = null; walk(root, (node) => { if (!found && predicate(node)) found = node; }); return found; }
function matchesOne(node, selector) {
  if (!selector) return false;
  if (selector.startsWith('#')) return node.id === selector.slice(1);
  const attr = selector.match(/^\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]$/);
  if (attr) return attr[2] === undefined ? node.hasAttribute(attr[1]) : node.getAttribute(attr[1]) === attr[2];
  return node.tagName.toLowerCase() === selector.toLowerCase();
}
