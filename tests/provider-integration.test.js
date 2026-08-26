'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import importMapConfig from '../config/importmap.js';
import { ViewServiceProvider } from '../src/foundation/providers/ViewServiceProvider.js';

function deepGet(object, key) {
  let cursor = object;
  for (const segment of String(key).split('.')) cursor = cursor?.[segment];
  return cursor;
}

function createApplication() {
  const bindings = new Map();
  const instances = new Map();
  const configuration = {
    app: {
      name: 'ImportMap Test',
      url: 'https://rawnode.test',
    },
    view: {
      root: 'resources/views',
      compiler: 'ir',
      watch: false,
      manifest: { enabled: false },
      warm: { enabled: false },
      boot: { summary: false, failFast: true },
      endpoints: {
        hydration: { enabled: false },
        source: { enabled: false },
        metrics: { enabled: false },
      },
      security: {
        requireTrustedHtmlForRaw: true,
      },
    },
    importmap: importMapConfig,
    assets: {},
    docs: {},
  };

  const config = {
    get(key) {
      return deepGet(configuration, key);
    },
  };

  const app = {
    rootPath: path.resolve('/tmp/rawnode-importmap-provider-test'),
    container: null,
    singleton(key, factory) {
      bindings.set(key, factory);
      return this;
    },
    has(key) {
      return instances.has(key) || bindings.has(key) || key === 'config' || key === 'logger';
    },
    resolve(key) {
      if (key === 'config') return config;
      if (key === 'logger') return { info() {}, warn() {}, error() {} };
      if (key === 'events') return { dispatch() {} };
      if (key === 'request') return { cspNonce: 'provider-test-nonce' };
      if (key === 'response') return null;
      if (instances.has(key)) return instances.get(key);
      if (!bindings.has(key)) return null;
      const value = bindings.get(key)();
      instances.set(key, value);
      return value;
    },
  };
  app.container = app;
  return app;
}

test('foundation ViewServiceProvider exposes enterprise import-map services and trusted helper output', async () => {
  const app = createApplication();
  const provider = new ViewServiceProvider(app);

  provider.register();

  const manager = app.resolve('view.importmap');
  assert.equal(manager.resolve('#ws'), '/assets/js/rawnode-ws/client/index.js');
  assert.equal(app.importmap(), manager);

  const view = app.resolve('view');
  assert.equal(view.importmap, manager);
  assert.equal(typeof view.helpers.importmap, 'function');
  assert.equal(typeof view.helpers.importmap_preload, 'function');

  const state = { include() {} };
  const rendered = view.helpers.importmap(null, state);
  const html = String(rendered);

  assert.equal(rendered.__rnSafeHtml, 1);
  assert.match(html, /type="importmap"/);
  assert.match(html, /nonce="provider-test-nonce"/);
  assert.match(html, /"#ws"/);
  assert.equal(String(view.helpers.importmap(null, state)), '');

  await provider.teardown();
});
