'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import ServiceContainer from '../../src/foundation/ServiceContainer.js';
import { EditorServiceProvider } from '../../src/foundation/providers/EditorServiceProvider.js';
import {
  MemoryEditorRepository,
  MemoryEditorHistoryRepository,
  MemoryEditorOutboxRepository,
} from '#editor';

function deepGet(value, path) {
  let current = value;
  for (const key of String(path).split('.')) current = current?.[key];
  return current;
}

function deepSet(value, path, next) {
  const keys = String(path).split('.');
  let current = value;
  for (let index = 0; index < keys.length - 1; index++) current = current[keys[index]] ||= {};
  current[keys.at(-1)] = next;
}

class ConfigService {
  constructor(editor) { this.items = { editor }; }
  get(key) { return deepGet(this.items, key); }
  set(key, value) { deepSet(this.items, key, value); return this; }
}

class ApplicationHarness {
  constructor(editor, profile = 'v1') {
    this.container = new ServiceContainer({ profile });
    for (const method of [
      'bind', 'singleton', 'instance', 'constant', 'alias',
      'tag', 'has', 'bound', 'resolve', 'tagged',
    ]) this[method] = this.container[method].bind(this.container);

    this.instance('config', new ConfigService(editor));
    this.instance('logger', {
      info() {}, warn() {}, error() {}, log() {},
      health: () => ({ ok: true, status: 'ready' }),
    });
  }
}

async function withCleanEditorEnvironment(callback) {
  const previous = new Map();
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('EDITOR_')) previous.set(key, value);
  }
  for (const key of Object.keys(process.env)) if (key.startsWith('EDITOR_')) delete process.env[key];

  try { return await callback(); }
  finally {
    for (const key of Object.keys(process.env)) if (key.startsWith('EDITOR_')) delete process.env[key];
    for (const [key, value] of previous) process.env[key] = value;
  }
}

function editorConfiguration() {
  return {
    profile: 'compat',
    bindings: {
      repository: new MemoryEditorRepository(),
      history: new MemoryEditorHistoryRepository(),
      outbox: new MemoryEditorOutboxRepository(),
    },
    routes: { enabled: false },
    realtime: { enabled: false },
    cache: { enabled: false },
    outbox: { enabled: true, worker: false },
    security: { defaultAuthorization: 'allow', requireAuthentication: false },
    provider: {
      failFast: true,
      healthCheckOnBoot: true,
      requiredHealthChecks: ['repository', 'history', 'outbox', 'schema'],
    },
  };
}

for (const containerProfile of ['v1', 'production']) {
  test(`EditorServiceProvider integrates with ServiceContainer profile ${containerProfile}`, async () => {
    await withCleanEditorEnvironment(async () => {
      const app = new ApplicationHarness(editorConfiguration(), containerProfile);
      const provider = new EditorServiceProvider(app);

      provider.register();
      assert.equal(app.resolve('editor.provider'), provider);
      assert.equal(app.resolve('editor.engine'), app.resolve('editor'));
      assert.equal(app.resolve('editor.manager').engine, app.resolve('editor'));
      assert.ok(app.container.keysTagged('console.command').includes('command.editor.providerDoctor'));

      const report = await provider.boot({ startBackground: false });
      assert.equal(report.status, 'ready', JSON.stringify(report));

      const runtime = app.resolve('editor.runtime');
      const document = await runtime.create({
        id: `provider-${containerProfile}`,
        title: 'Editor provider integration',
        blocks: [{
          id: 'paragraph-1',
          type: 'paragraph',
          children: [{ text: 'RawNode ServiceContainer integration' }],
        }],
      }, { actorId: 'provider-test' });

      assert.equal(document.id, `provider-${containerProfile}`);
      assert.match(
        String(await runtime.render(document, 'html')),
        /RawNode ServiceContainer integration/,
      );

      const readiness = await app.resolve('editor.readiness')({ retries: 0, cacheMs: 0 });
      assert.equal(readiness.ok, true, JSON.stringify(readiness));
      assert.equal(app.resolve('editor.startup')().ok, true);
      assert.equal(app.resolve('editor.liveness')().ok, true);

      const closed = await provider.teardown();
      assert.equal(closed.ok, true);
    });
  });
}
