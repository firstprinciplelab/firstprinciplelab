'use strict';

import {
  EditorServiceProvider,
  createEditorConfig,
} from 'rawnode/editor';

class DemoApplication {
  constructor() {
    this.factories = new Map();
    this.instances = new Map();
    this.tags = new Map();
  }
  singleton(key, factory) {
    this.factories.set(key, factory);
    return this;
  }
  resolve(key) {
    if (this.instances.has(key)) return this.instances.get(key);
    if (!this.factories.has(key)) return null;
    const value = this.factories.get(key)();
    this.instances.set(key, value);
    return value;
  }
  tag(key, ...tags) {
    this.tags.set(key, tags);
  }
}

const app = new DemoApplication();
const config = createEditorConfig({
  profile: 'testing',
  cache: { enabled: false },
  realtime: { enabled: false },
  outbox: { enabled: false, worker: false },
});
const provider = new EditorServiceProvider(app, {
  config,
  prevalidated: true,
  source: 'example',
});
provider.register();

process.stdout.write(`${JSON.stringify({
  bindings: Array.from(app.factories.keys()).sort(),
  profile: app.resolve('editor.config').profile,
  helperInstalled: typeof app.editor === 'function',
}, null, 2)}\n`);
await provider.teardown();
