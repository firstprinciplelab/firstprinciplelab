'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

class MiniEventTarget {
  constructor() { this.listeners = new Map(); }
  addEventListener(event, handler) {
    const set = this.listeners.get(String(event)) || new Set();
    set.add(handler);
    this.listeners.set(String(event), set);
  }
  removeEventListener(event, handler) { this.listeners.get(String(event))?.delete(handler); }
  dispatchEvent(event) {
    for (const handler of this.listeners.get(String(event?.type || event)) || []) handler(event);
    return true;
  }
}

class FakeClassList {
  constructor() { this.values = new Set(); }
  add(value) { this.values.add(String(value)); }
  remove(value) { this.values.delete(String(value)); }
  contains(value) { return this.values.has(String(value)); }
}

class FakeElement extends MiniEventTarget {
  constructor(tagName = 'DIV', attributes = {}) {
    super();
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.attributes = new Map(Object.entries(attributes).map(([key, value]) => [String(key), String(value)]));
    this.classList = new FakeClassList();
    this.style = Object.create(null);
    this.hidden = false;
    this.isConnected = true;
    this.parentElement = null;
  }
  append(child) { child.parentElement = this; return child; }
  getAttribute(name) { return this.attributes.get(String(name)) ?? null; }
  setAttribute(name, value = '') { this.attributes.set(String(name), String(value)); }
  removeAttribute(name) { this.attributes.delete(String(name)); }
  hasAttribute(name) { return this.attributes.has(String(name)); }
  querySelectorAll() { return []; }
  matches(selector) {
    return String(selector).split(',').some((part) => matchOne(this, part.trim()));
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    return null;
  }
}

class FakeDocument extends MiniEventTarget {
  constructor() {
    super();
    this.nodeType = 9;
    this.visibilityState = 'visible';
    this.hidden = false;
    this.cookie = '';
    this.baseURI = 'http://localhost:3000/workshop/contact';
    this.readyState = 'complete';
    this.activeElement = null;
    this.documentElement = new FakeElement('HTML');
    this.head = new FakeElement('HEAD');
    this.body = new FakeElement('BODY');
  }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  getElementById() { return null; }
  createElement(tag) { return new FakeElement(tag); }
}

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.bufferedAmount = 0;
    queueMicrotask(() => {
      if (this.readyState !== FakeWebSocket.CONNECTING) return;
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.({ target: this });
    });
  }
  send() { return true; }
  close(code = 1000, reason = '') { this.readyState = FakeWebSocket.CLOSED; this.onclose?.({ code, reason, wasClean: true }); }
}

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.get(String(key)) ?? null; }
  setItem(key, value) { this.map.set(String(key), String(value)); }
  removeItem(key) { this.map.delete(String(key)); }
}

test('clicking an input inside rn-submit does not dispatch; the canonical submit event dispatches exactly once', async () => {
  const originals = new Map();
  const install = (key, value) => {
    if (!originals.has(key)) originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, enumerable: true, writable: true, value });
  };
  const restore = () => {
    for (const [key, descriptor] of [...originals].reverse()) {
      try { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } catch {}
    }
  };

  const windowEvents = new MiniEventTarget();
  const document = new FakeDocument();
  install('window', globalThis);
  install('document', document);
  install('location', {
    protocol: 'http:', hostname: 'localhost', host: 'localhost:3000', port: '3000',
    origin: 'http://localhost:3000', pathname: '/workshop/contact', search: '', hash: '',
    href: 'http://localhost:3000/workshop/contact',
  });
  install('history', { pushState() {}, replaceState() {} });
  install('navigator', { onLine: true });
  install('CustomEvent', class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } });
  install('WebSocket', FakeWebSocket);
  install('sessionStorage', new MemoryStorage());
  install('addEventListener', windowEvents.addEventListener.bind(windowEvents));
  install('removeEventListener', windowEvents.removeEventListener.bind(windowEvents));
  install('dispatchEvent', windowEvents.dispatchEvent.bind(windowEvents));
  install('RawNode', {
    live: {
      url: 'ws://localhost:3000/',
      heartbeat: { enabled: false },
      reconnect: { maxAttempts: 0, intervalMs: 1 },
      diagnostics: { enabled: false },
      spa: { enabled: false },
    },
  });
  delete globalThis.RawNodeInitialized;
  delete globalThis[Symbol.for('RawNode.Live.BootState')];

  try {
    await import(`../../resources/assets/js/live.js?form-submit-regression=${Date.now()}`);
    const engine = globalThis.RawNode.Live;
    assert.ok(engine);

    const component = new FakeElement('SECTION', { 'raw-live': '', 'raw-name': 'workshop-contact-form', 'data-rn-cid': 'contact-cid' });
    const form = component.append(new FakeElement('FORM', { 'rn-submit': 'submit' }));
    const input = form.append(new FakeElement('INPUT', { name: 'name' }));
    const calls = [];
    engine._dispatchAction = (...args) => { calls.push(args); return { admitted: true }; };

    const clickEvent = event('click', input);
    engine._onDocumentClick(clickEvent);
    assert.equal(calls.length, 0, 'an input click must never be treated as a form submit');
    assert.equal(clickEvent.defaultPrevented, false);

    const submitEvent = event('submit', form);
    engine._onDocumentSubmit(submitEvent);
    assert.equal(calls.length, 1, 'the form submit event must dispatch exactly once');
    assert.equal(calls[0][2].method, 'submit');
    assert.equal(submitEvent.defaultPrevented, true);

    engine.destroy('form-submit-regression-complete');
  } finally {
    try { globalThis.RawNode?.Live?.destroy?.('form-submit-regression-cleanup'); } catch {}
    delete globalThis.RawNodeInitialized;
    delete globalThis[Symbol.for('RawNode.Live.BootState')];
    restore();
  }
});

function event(type, target) {
  return {
    type,
    target,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
    stopPropagation() { this.propagationStopped = true; },
  };
}

function matchOne(element, rawSelector) {
  const selector = String(rawSelector || '').replace(/\\:/g, ':').trim();
  if (!selector) return false;
  const match = selector.match(/^([a-zA-Z0-9-]+)?(?:\[([^\]=]+)(?:=["']?([^"'\]]+)["']?)?\])?$/);
  if (!match) return false;
  const [, tag, attribute, expected] = match;
  if (tag && element.tagName !== tag.toUpperCase()) return false;
  if (!attribute) return !!tag;
  if (!element.hasAttribute(attribute)) return false;
  return expected === undefined || element.getAttribute(attribute) === expected;
}
