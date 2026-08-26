'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { EventBus } from './fixtures/browser-sdspa/support/EventBus.js';
import { NavigationExperience } from './fixtures/browser-sdspa/experience/NavigationExperience.js';
import { SdspaClient } from './fixtures/browser-sdspa/client/SdspaClient.js';

class ClassList {
  constructor() { this.values = new Set(); }
  toggle(name, enabled) { enabled ? this.values.add(name) : this.values.delete(name); }
  contains(name) { return this.values.has(name); }
}

class ElementStub extends EventTarget {
  constructor() {
    super();
    this.dataset = {};
    this.attributes = new Map();
    this.hidden = false;
    this.textContent = '';
    this.isConnected = true;
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  hasAttribute(name) { return this.attributes.has(name); }
  querySelector() { return null; }
  addEventListener(...args) { return super.addEventListener(...args); }
}

class DocumentStub extends EventTarget {
  constructor() {
    super();
    this.documentElement = { dataset: {}, classList: new ClassList() };
    this.target = new ElementStub();
    this.progress = new ElementStub();
    this.announcer = new ElementStub();
    this.body = { appendChild() {} };
  }
  querySelector(selector) {
    if (selector === '#app') return this.target;
    if (selector === '[data-rn-sdspa-feedback]') return null;
    return null;
  }
  querySelectorAll(selector) {
    if (selector.includes('rn-sdspa-progress')) return [this.progress];
    if (selector === '[data-rn-sdspa-pending]') return [];
    return [];
  }
  getElementById(id) { return id === 'rn-sdspa-announcer' ? this.announcer : null; }
  createElement() { return new ElementStub(); }
}

class WindowStub extends EventTarget {
  constructor() {
    super();
    this.navigator = { onLine: true };
    this.location = { href: 'http://localhost/current', origin: 'http://localhost', assign() {} };
    this.history = {};
    this.confirm = () => true;
    this.setTimeout = globalThis.setTimeout.bind(globalThis);
    this.clearTimeout = globalThis.clearTimeout.bind(globalThis);
  }
}

test('navigation feedback acknowledges a click and clears pending state at ready', async () => {
  const document = new DocumentStub();
  const window = new WindowStub();
  const events = new EventBus({ document });
  const trigger = new ElementStub();
  const experience = new NavigationExperience({
    document,
    window,
    events,
    client: { config: { target: '#app' }, currentPage: null },
    config: { feedback: { delayMs: 0, minimumVisibleMs: 0 } },
  }).start();

  events.emit('sdspa:navigation:intercepted', {
    navigation: { metadata: { sourceElement: trigger } },
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(trigger.dataset.rnSdspaPending, 'true');
  assert.equal(document.target.attributes.get('aria-busy'), 'true');
  assert.equal(document.documentElement.dataset.rnSdspaState, 'pending');

  events.emit('sdspa:navigation:ready', { page: { title: 'Ready' } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(document.target.attributes.has('aria-busy'), false);
  assert.equal(document.documentElement.dataset.rnSdspaState, 'ready');
  assert.equal(document.announcer.textContent, 'Ready loaded');
  experience.destroy();
});

test('duplicate active navigation returns the existing promise instead of issuing another fetch', async () => {
  const document = new DocumentStub();
  const window = new WindowStub();
  const existing = Promise.resolve({ id: 'existing' });
  const client = new SdspaClient({
    document,
    window,
    fetch: async () => { throw new Error('fetch must not run'); },
    events: new EventBus({ document }),
    parser: {},
    cache: { get() { return null; }, snapshot() { return {}; } },
    historyManager: {},
    dom: {},
    head: {},
    focus: {},
    integrations: {},
    assetRuntime: {},
  });
  client.started = true;
  client.activeNavigation = {
    navigation: { metadata: { url: 'http://localhost/next', method: 'GET' } },
    promise: existing,
    controller: new AbortController(),
  };

  const result = await client.navigate('http://localhost/next');
  assert.deepEqual(result, { id: 'existing' });
});
