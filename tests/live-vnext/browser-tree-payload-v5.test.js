'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeDocument, FakeElement, append } from './helpers/fake-dom.js';

class MiniEventTarget {
  constructor() { this.listeners = new Map(); }
  addEventListener(event, handler) { const set = this.listeners.get(String(event)) || new Set(); set.add(handler); this.listeners.set(String(event), set); }
  removeEventListener(event, handler) { this.listeners.get(String(event))?.delete(handler); }
  dispatchEvent(event) { for (const handler of this.listeners.get(String(event?.type || event)) || []) handler(event); return true; }
}

class FakeWebSocket {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  constructor(url) { this.url = url; this.readyState = 0; this.bufferedAmount = 0; queueMicrotask(() => { this.readyState = 1; this.onopen?.({ target: this }); }); }
  send() { return true; }
  close(code = 1000, reason = '') { this.readyState = 3; this.onclose?.({ code, reason, wasClean: true }); }
}
class MemoryStorage { constructor() { this.map = new Map(); } getItem(key) { return this.map.get(String(key)) ?? null; } setItem(key, value) { this.map.set(String(key), String(value)); } removeItem(key) { this.map.delete(String(key)); } }

function liveRoot(id, name, treeId, rootId, parentId = null, key = '@root') {
  const snapshot = {
    v: 3,
    component: name,
    cid: id,
    data: { count: id === 'child' ? 3 : 1 },
    props: {},
    treeId,
    rootId,
    parentId,
    componentKey: key,
    treePath: parentId ? `/${name}:${key}` : '/',
    depth: parentId ? 1 : 0,
    treeGeneration: 2,
    componentRevision: 4,
    propsRevision: `props:${id}`,
    publicPropsRevision: `public:${id}`,
    stateRevision: `state:${id}`,
    renderRevision: 5,
  };
  const attrs = {
    'raw-live': '', 'raw-name': name, 'raw-data': JSON.stringify(snapshot.data),
    'raw-checksum': `checksum:${id}`, 'raw-snapshot': JSON.stringify(snapshot), 'raw-signature': `signature:${id}`,
    'data-rn-cid': id, 'data-rn-component-id': id, 'data-rn-component': name,
    'data-rn-tree-id': treeId, 'data-rn-root-id': rootId,
    'data-rn-component-key': key, 'data-rn-key': key,
    'data-rn-tree-path': snapshot.treePath, 'data-rn-tree-depth': String(snapshot.depth),
    'data-rn-tree-generation': '2', 'data-rn-component-revision': '4',
    'data-rn-props-revision': `props:${id}`, 'data-rn-public-props-revision': `public:${id}`,
    'data-rn-state-revision': `state:${id}`, 'data-rn-render-revision': '5',
  };
  if (parentId) attrs['data-rn-parent-id'] = parentId;
  return new FakeElement('section', attrs);
}

test('canonical live.js sends explicit tree metadata and signed descendant snapshots with actions', async () => {
  const originals = new Map();
  const install = (key, value) => { if (!originals.has(key)) originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, enumerable: true, value }); };
  const restore = () => { for (const [key, descriptor] of [...originals].reverse()) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } };

  const document = new FakeDocument();
  document.hidden = false; document.cookie = ''; document.baseURI = 'http://localhost:3000/tree'; document.readyState = 'complete';
  document.documentElement = new FakeElement('html'); document.head = new FakeElement('head'); document.body = new FakeElement('body');
  const root = append(document, liveRoot('root', 'Dashboard', 'tree-browser', 'root'));
  const child = append(root, liveRoot('child', 'Counter', 'tree-browser', 'root', 'root', 'counter'));
  root.setAttribute('data-rn-child-ids', JSON.stringify(['child']));

  const windowEvents = new MiniEventTarget();
  install('window', globalThis);
  install('document', document);
  install('location', { protocol: 'http:', hostname: 'localhost', host: 'localhost:3000', port: '3000', origin: 'http://localhost:3000', pathname: '/tree', search: '', hash: '', href: 'http://localhost:3000/tree' });
  install('history', { pushState() {}, replaceState() {} });
  install('navigator', { onLine: true });
  install('CustomEvent', class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } });
  install('WebSocket', FakeWebSocket);
  install('sessionStorage', new MemoryStorage());
  install('localStorage', new MemoryStorage());
  install('addEventListener', windowEvents.addEventListener.bind(windowEvents));
  install('removeEventListener', windowEvents.removeEventListener.bind(windowEvents));
  install('dispatchEvent', windowEvents.dispatchEvent.bind(windowEvents));
  install('RawNode', { live: { url: 'ws://localhost:3000/', heartbeat: { enabled: false }, reconnect: { maxAttempts: 0, intervalMs: 1 }, diagnostics: { enabled: false }, actionTimeoutMs: 1000 } });
  delete globalThis.RawNodeInitialized;
  delete globalThis[Symbol.for('RawNode.Live.BootState')];

  try {
    await import(`../../resources/assets/js/live.js?browser-tree-payload=${Date.now()}`);
    const engine = globalThis.RawNode.Live;
    assert.ok(engine);
    const packets = [];
    engine._send = (packet) => { packets.push(packet); return true; };
    engine._connectionState = 'connected';
    engine.Browser.graph.scan(document);

    const result = engine._dispatchAction(root, null, { method: 'refresh', params: [] }, { isInput: true, silent: true, extraParams: [] });
    assert.equal(result.admitted, true);
    const [event, payload] = packets.at(-1);
    assert.equal(event, 'live_action');
    assert.equal(payload.treeId, 'tree-browser');
    assert.equal(payload.rootId, 'root');
    assert.equal(payload.parentId, null);
    assert.equal(payload.componentKey, '@root');
    assert.equal(payload.treeGeneration, 2);
    assert.equal(payload.componentRevision, 4);
    assert.deepEqual(payload.childSnapshots.map((entry) => entry.snapshot.cid), ['child']);
    assert.equal(payload.childSnapshots[0].signature, 'signature:child');

    engine._expirePending(result.renderId, 'test-complete');
    engine.destroy('browser-tree-payload-test');
  } finally {
    try { globalThis.RawNode?.Live?.destroy?.('cleanup'); } catch {}
    delete globalThis.RawNodeInitialized;
    delete globalThis[Symbol.for('RawNode.Live.BootState')];
    restore();
  }
});
