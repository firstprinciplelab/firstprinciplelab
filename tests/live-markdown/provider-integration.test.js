'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import LiveServiceProvider from '../../src/live/src/LiveServiceProvider.js';


test('canonical provider binds Live view registry, renderer, helpers, and finite commands', async () => {
  const factories = new Map();
  const instances = new Map();
  const tags = new Map();
  const view = {
    async render() { return ''; },
    async compileMarkdown() { return { html: '', markdown: '', toc: [], meta: {} }; },
    async renderDocs() { return ''; },
    async renderComponent() { return ''; },
    helper() {},
    directive() {},
  };
  const config = {
    get(key) {
      if (key === 'app.env') return 'test';
      if (key === 'live') return {
        secret: 'provider-markdown-secret-123456789',
        components: { autoRegister: false },
        transports: { ws: false, tcp: false },
        views: { markdown: { enabled: true } },
        pages: { client: {} },
      };
      if (key === 'ws.path') return '/realtime';
      return undefined;
    },
  };
  const app = {
    rootPath: process.cwd(),
    container: { has(key) { return factories.has(key) || instances.has(key) || ['config', 'view', 'logger'].includes(key); } },
    singleton(key, factory) { factories.set(key, factory); return this; },
    tag(key, tag) { const set = tags.get(tag) || new Set(); set.add(key); tags.set(tag, set); return this; },
    resolve(key) {
      if (key === 'config') return config;
      if (key === 'view') return view;
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      if (instances.has(key)) return instances.get(key);
      const factory = factories.get(key);
      if (!factory) return null;
      const value = factory();
      instances.set(key, value);
      return value;
    },
  };

  const provider = new LiveServiceProvider(app);
  provider.register();
  for (const binding of ['live.viewFormats', 'live.views', 'live.viewRenderer', 'command.live.views.doctor', 'command.make.live.markdown']) {
    assert.equal(factories.has(binding), true, `missing ${binding}`);
  }
  assert.equal(typeof app.liveViews, 'function');
  assert.equal(tags.get('console.command').has('command.live.views.doctor'), true);
  assert.equal(tags.get('console.command').has('command.make.live.markdown'), true);
  const renderer = app.resolve('live.views');
  assert.equal(renderer.health().ok, true);
  const runtime = app.resolve('live');
  assert.equal(runtime.viewRenderer, renderer);
  assert.equal(runtime.manifest().views.liveViews, 'rawnode-live-views');
  await provider.teardown();
  assert.equal(renderer.health().closed, true);
});
