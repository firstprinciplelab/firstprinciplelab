'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import rawnodeHttp, {
  createApp, App, Router, mime, json, urlencoded, text, raw, ndjson, multipart,
  serveStatic, compress, FileResponder, BodyReader, RequestContextManager,
  HttpMetrics, HookRegistry, HttpError, secureHeaders, RawRequest, RawResponse,
  RouteLayer, Diagnostics, EventLoopMonitor, FileMetadataCache, parseMultipart,
  attachAdapterLifecycle,
} from '../../src/index.js';

test('v1 default export and static middleware surface remain available', () => {
  assert.equal(typeof rawnodeHttp, 'function');
  assert.equal(rawnodeHttp.Router, Router);
  assert.equal(rawnodeHttp.mime, mime);
  assert.equal(rawnodeHttp.json, json);
  assert.equal(rawnodeHttp.urlencoded, urlencoded);
  assert.equal(rawnodeHttp.text, text);
  assert.equal(rawnodeHttp.raw, raw);
  assert.equal(rawnodeHttp.static, serveStatic);
  assert.equal(rawnodeHttp.compress, compress);
});

test('enterprise exports are additive and zero-dependency primitives', () => {
  for (const value of [
    ndjson, multipart, FileResponder, BodyReader, RequestContextManager, HttpMetrics,
    HookRegistry, HttpError, secureHeaders, RawRequest, RawResponse, RouteLayer,
    Diagnostics, EventLoopMonitor, FileMetadataCache, parseMultipart, attachAdapterLifecycle,
  ]) {
    assert.ok(value, 'expected additive export');
  }
  assert.equal(typeof rawnodeHttp.security, 'object');
  assert.equal(typeof rawnodeHttp.errors, 'object');
  assert.equal(rawnodeHttp.attachAdapterLifecycle, attachAdapterLifecycle);
});

test('createApp and App return callable applications with chain-compatible methods', () => {
  const one = createApp();
  const two = new App();
  for (const app of [one, two]) {
    assert.equal(typeof app, 'function');
    for (const method of ['use', 'get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'all', 'param', 'route', 'listen']) {
      assert.equal(typeof app[method], 'function', method);
    }
    assert.equal(app.get('/x', (_req, res) => res.end('x')), app);
  }
});
