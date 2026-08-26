'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');

async function source(relative) {
  return readFile(path.join(root, relative), 'utf8');
}

test('Live constructs RawFetch WebSocketClient without confusing options for subprotocols', async () => {
  let code = await source('resources/assets/js/live.js');
  assert.doesNotMatch(code, /new\s+WebSocketClient\(this\.config\.url\s*,\s*\{/u);
  assert.match(code, /new\s+WebSocketClient\(this\.config\.url\)/u);

  const calls = [];
  class FakeWebSocketClient {
    constructor(...args) {
      calls.push(args);
      this.handlers = new Map();
      this.ws = { readyState: 0, close() { this.readyState = 3; } };
      this.shouldReconnect = true;
      this.reconnectInterval = 0;
      this.maxReconnectAttempts = 0;
      this.maxQueueLength = 0;
    }
    on(event, listener) { this.handlers.set(event, listener); return this; }
    connect() {
      this.ws.readyState = 1;
      this.handlers.get('open')?.({ type: 'open' });
      return this;
    }
  }

  const listeners = new Map();
  const document = {
    nodeType: 9,
    visibilityState: 'visible',
    hidden: false,
    cookie: '',
    title: '',
    head: { querySelectorAll: () => [], appendChild() {} },
    body: { nodeType: 1, querySelectorAll: () => [] },
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: () => null,
    addEventListener(event, listener) { listeners.set(event, listener); },
    removeEventListener(event) { listeners.delete(event); },
    dispatchEvent() { return true; },
    createElement() {
      return {
        content: { querySelector: () => null, children: [] },
        innerHTML: '',
        querySelectorAll: () => [],
      };
    },
  };

  class CustomEvent {
    constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
  }

  const context = {
    console: { log() {}, warn() {}, error() {} },
    document,
    location: { protocol: 'http:', hostname: 'localhost', host: 'localhost:3000', port: '3000', href: 'http://localhost:3000/' },
    history: { pushState() {} },
    navigator: {},
    URL,
    Blob,
    TextEncoder,
    TextDecoder,
    CustomEvent,
    WebSocket: { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    __WebSocketClient: FakeWebSocketClient,
    RawNode: {
      live: {
        heartbeat: { enabled: false },
        spa: { enabled: false },
        poll: { enabled: false },
      },
    },
  };
  context.window = context;
  context.globalThis = context;

  code = code.replace(
    'import { WebSocketClient } from "./rawFetch.js";',
    'const WebSocketClient = globalThis.__WebSocketClient;',
  );

  vm.runInNewContext(code, context, { filename: 'live.js' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 1);
  assert.equal(calls[0][0], 'ws://localhost:3000');
  context.RawNode.stopLive?.('test-complete');
});

test('Live page client path inherits the canonical WebSocket mount', async () => {
  const moduleUrl = `${pathToFileURL(path.join(root, 'src/live/src/pages/LivePageRenderer.js')).href}?test=${Date.now()}`;
  const { LivePageRenderer } = await import(moduleUrl);
  const config = {
    get(key) {
      if (key === 'live') return { pages: { client: { wsPath: '' } } };
      if (key === 'ws.path') return '/realtime';
      return undefined;
    },
  };
  const app = { resolve(key) { if (key === 'config') return config; throw new Error(`missing ${key}`); } };
  const renderer = new LivePageRenderer(app);
  assert.equal(renderer.settings().client.wsPath, '/realtime');
});


test('Foundation Live provider and config publish the same WebSocket path fallback', async () => {
  const provider = await source('src/foundation/providers/LiveServiceProvider.js');
  const config = await source('config/live.js');
  assert.match(provider, /cfgGet\(config, 'ws\.path'/u);
  assert.match(provider, /wsPath:\s*clientWsPath/u);
  assert.match(config, /process\.env\.LIVE_CLIENT_WS_PATH\s*\|\|\s*process\.env\.WS_PATH\s*\|\|\s*'\/'/u);
});

test('Reactive defers to the Live page transport instead of opening a competing socket', async () => {
  const code = await source('resources/assets/js/rawnode-reactive.js');
  assert.match(code, /shareLiveTransport:\s*true/u);
  assert.match(code, /liveOwnsRealtimeTransport\(\)/u);
  assert.match(code, /getElementById\('rn-live-page-config'\)/u);
  assert.match(code, /CONFIG\.ws\.shareLiveTransport\s*!==\s*false/u);
});

test('Live teardown disables wrapper reconnect before closing the native socket', async () => {
  const code = await source('resources/assets/js/live.js');
  const disable = code.indexOf('socket.shouldReconnect = false');
  const close = code.indexOf('typeof socket.disconnect === "function"');
  assert.ok(disable !== -1);
  assert.ok(close !== -1);
  assert.ok(disable < close);
});
