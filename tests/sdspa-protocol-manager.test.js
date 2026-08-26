'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  detectSdspaRequest,
  appendSdspaVary,
  toSdspaPayload,
} from '../src/http/sdspa/SdspaProtocol.js';
import { SdspaManager } from '../src/http/sdspa/SdspaManager.js';
import { SdspaManifest } from '../src/http/sdspa/SdspaManifest.js';

test('detectSdspaRequest supports RawNode and legacy RawPress headers', () => {
  assert.equal(detectSdspaRequest({ headers: { 'x-rawnode-sdspa': '1' } }).enabled, true);
  assert.equal(detectSdspaRequest({ headers: { 'x-rawpress-spa': '1' } }).legacy, true);
  assert.equal(detectSdspaRequest({ url: '/a?__rawnode_sdspa=1', headers: {} }).source, 'query');
});

test('appendSdspaVary preserves existing Vary values', () => {
  const headers = new Map([['vary', 'Accept-Encoding']]);
  const res = {
    raw: {
      getHeader(name) { return headers.get(String(name).toLowerCase()); },
      setHeader(name, value) { headers.set(String(name).toLowerCase(), value); },
    },
  };
  appendSdspaVary(res);
  const vary = headers.get('vary');
  assert.match(vary, /Accept-Encoding/);
  assert.match(vary, /X-RawNode-SDSPA/);
});

test('toSdspaPayload extracts head and body while preserving legacy template id', () => {
  const html = '<html><head><title>Hello</title></head><body><main id="app">World</main></body></html>';
  const payload = toSdspaPayload(html);
  assert.match(payload, /__RAWPRESS_SPA_HEAD__/);
  assert.match(payload, /<title>Hello<\/title>/);
  assert.match(payload, /<main id="app">World<\/main>/);
});

test('SdspaManager renders through live + response and updates manifest', async () => {
  class Counter { static key = 'counter'; static title = 'Counter'; }

  const manifest = new SdspaManifest();
  const app = {
    resolve(key) {
      if (key === 'live') return {
        register() {},
        async renderComponent(name, props) { return `<div id="counter">${name}:${props.count}</div>`; },
      };
      if (key === 'sdspa.manifest') return manifest;
      throw new Error('missing ' + key);
    },
  };

  const manager = new SdspaManager(app, { manifest, layout: 'layouts.app', target: '#app', layoutOnSpa: false });
  const req = {
    app,
    method: 'GET',
    url: '/counter?__rawnode_sdspa=1',
    headers: { 'x-rawnode-sdspa': '1' },
    input(key, fallback) { return key === '__rawnode_sdspa' ? '1' : fallback; },
    header(key, fallback) { return this.headers[String(key).toLowerCase()] || fallback; },
  };

  const headers = {};
  const res = {
    app,
    headersSent: false,
    raw: { headersSent: false, setHeader(k, v) { headers[String(k).toLowerCase()] = v; }, getHeader(k) { return headers[String(k).toLowerCase()]; } },
    header(k, v) { headers[String(k).toLowerCase()] = String(v); return this; },
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    send(value) { this.body = value; this.headersSent = true; return this; },
    async render() { throw new Error('should use component-only path'); },
  };

  await manager.renderRoute({ req, res, routePath: '/counter', ComponentClass: Counter, options: { props: { count: 3 } } });
  assert.equal(headers['x-rawnode-sdspa'], '1');
  assert.equal(headers['x-rawnode-sdspa-target'], '#app');
  assert.match(res.body, /counter:3/);
  assert.equal(manifest.get('/counter').component, 'counter');
});