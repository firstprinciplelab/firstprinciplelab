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
  toggle(value, force) {
    if (force === true) { this.add(value); return true; }
    if (force === false) { this.remove(value); return false; }
    if (this.contains(value)) { this.remove(value); return false; }
    this.add(value); return true;
  }
}

class FakeElement extends MiniEventTarget {
  constructor(tagName = 'DIV') {
    super();
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.attributes = new Map();
    this.classList = new FakeClassList();
    this.style = Object.create(null);
    this.hidden = false;
    this.isConnected = true;
    this.parent = null;
    this.loadingTarget = null;
  }
  getAttribute(name) { return this.attributes.has(String(name)) ? this.attributes.get(String(name)) : null; }
  setAttribute(name, value = '') { this.attributes.set(String(name), String(value)); }
  removeAttribute(name) { this.attributes.delete(String(name)); }
  hasAttribute(name) { return this.attributes.has(String(name)); }
  toggleAttribute(name, force) {
    if (force) this.setAttribute(name, '');
    else this.removeAttribute(name);
  }
  matches(selector) { return selector === '[raw-live]' ? this.hasAttribute('raw-live') : false; }
  closest(selector) {
    if (selector === '[raw-ignore]') return null;
    if (selector === '[raw-live]') return this.hasAttribute('raw-live') ? this : this.parent?.closest?.(selector) || null;
    return null;
  }
  querySelectorAll(selector) {
    const target = this.loadingTarget;
    if (!target) return [];
    if (selector.includes('loading.attr') && target.hasAttribute('rn-loading.attr')) return [target];
    if (selector.startsWith('.') && target.classList.contains(selector.slice(1))) return [target];
    return [];
  }
}

class FakeDocument extends MiniEventTarget {
  constructor() {
    super();
    this.nodeType = 9;
    this.visibilityState = 'visible';
    this.hidden = false;
    this.cookie = '';
    this.baseURI = 'http://localhost:3000/examples/live-vnext-counter';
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
    this.sent = [];
    queueMicrotask(() => {
      if (this.readyState !== FakeWebSocket.CONNECTING) return;
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.({ target: this });
    });
  }
  send(packet) { this.sent.push(packet); return true; }
  close(code = 1000, reason = '') {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason, wasClean: true });
  }
}

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.get(String(key)) ?? null; }
  setItem(key, value) { this.map.set(String(key), String(value)); }
  removeItem(key) { this.map.delete(String(key)); }
}

test('expired actions release the exact clicked target and component loading state', async () => {
  const originals = new Map();
  const installGlobal = (key, value) => {
    if (!originals.has(key)) originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      enumerable: true,
      writable: true,
      value,
    });
  };

  const restoreGlobals = () => {
    for (const [key, descriptor] of [...originals].reverse()) {
      try {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      } catch {}
    }
  };

  const windowEvents = new MiniEventTarget();
  const document = new FakeDocument();
  installGlobal('window', globalThis);
  installGlobal('document', document);
  installGlobal('location', {
    protocol: 'http:', hostname: 'localhost', host: 'localhost:3000', port: '3000',
    origin: 'http://localhost:3000', pathname: '/examples/live-vnext-counter',
    search: '', hash: '', href: 'http://localhost:3000/examples/live-vnext-counter',
  });
  installGlobal('history', { pushState() {}, replaceState() {} });
  installGlobal('navigator', { onLine: true });
  installGlobal('CustomEvent', class CustomEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
  });
  installGlobal('WebSocket', FakeWebSocket);
  installGlobal('sessionStorage', new MemoryStorage());
  installGlobal('addEventListener', windowEvents.addEventListener.bind(windowEvents));
  installGlobal('removeEventListener', windowEvents.removeEventListener.bind(windowEvents));
  installGlobal('dispatchEvent', windowEvents.dispatchEvent.bind(windowEvents));
  installGlobal('RawNode', {
    live: {
      url: 'ws://localhost:3000/',
      heartbeat: { enabled: false },
      reconnect: { maxAttempts: 0, intervalMs: 1 },
      actionTimeoutMs: 25,
      loading: { disableTargets: true, className: 'rn-loading', attr: 'aria-busy' },
      diagnostics: { enabled: false },
    },
  });

  delete globalThis.RawNodeInitialized;
  delete globalThis[Symbol.for('RawNode.Live.BootState')];

  try {
    await import(`../../resources/assets/js/live.js?browser-loading-test=${Date.now()}`);
    const engine = globalThis.RawNode.Live;
    assert.ok(engine, 'Live browser engine did not boot');

    const component = new FakeElement('SECTION');
    component.setAttribute('raw-live', '');
    component.setAttribute('data-rn-cid', 'counter-test-cid');
    const target = new FakeElement('BUTTON');
    target.parent = component;
    target.setAttribute('rn-loading.attr', 'aria-busy');
    component.loadingTarget = target;

    engine._setLoading(component, target, true);
    assert.equal(component.style.opacity, '0.6');
    assert.equal(component.style.pointerEvents, 'none');
    assert.equal(target.hasAttribute('disabled'), true);
    assert.equal(target.classList.contains('rn-loading'), true);

    const timer = setTimeout(() => {}, 10_000);
    engine.pendingOrder.set('counter-test-cid', ['render-timeout-test']);
    engine.pending.set('render-timeout-test', {
      cid: 'counter-test-cid',
      renderId: 'render-timeout-test',
      operationId: 'operation-timeout-test',
      timer,
      loading: true,
      component,
      target,
    });

    engine._expirePending('render-timeout-test', 'test-timeout');

    assert.equal(component.style.opacity, '1');
    assert.equal(component.style.pointerEvents, 'auto');
    assert.equal(component.hasAttribute('data-rn-loading'), false);
    assert.equal(target.hasAttribute('disabled'), false);
    assert.equal(target.hasAttribute('aria-disabled'), false);
    assert.equal(target.hasAttribute('aria-busy'), false);
    assert.equal(target.classList.contains('rn-loading'), false);
    assert.equal(engine.loadingCount.has('counter-test-cid'), false);
    assert.equal(engine.pending.has('render-timeout-test'), false);

    engine.destroy('browser-loading-test-complete');
  } finally {
    try { globalThis.RawNode?.Live?.destroy?.('browser-loading-test-cleanup'); } catch {}
    delete globalThis.RawNodeInitialized;
    delete globalThis[Symbol.for('RawNode.Live.BootState')];
    restoreGlobals();
  }
});
