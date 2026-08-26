'use strict';

import { FakerServiceProvider, Fake } from '../src/index.js';

class MiniApp {
  constructor() {
    this.values = new Map([
      ['config', { get: (key) => key === 'faker' ? { seed: 'provider-example' } : undefined }],
    ]);
    this.factories = new Map();
  }

  singleton(key, factory) { this.factories.set(key, factory); }

  resolve(key) {
    if (this.values.has(key)) return this.values.get(key);
    if (!this.factories.has(key)) throw new Error(`Missing binding: ${key}`);
    const value = this.factories.get(key)();
    this.values.set(key, value);
    return value;
  }
}

const app = new MiniApp();
const provider = new FakerServiceProvider(app);
provider.register();
await provider.boot();

try {
  console.log(JSON.stringify({
    direct: app.faker().profile.user(),
    facade: Fake.commerce.product(),
  }, null, 2));
} finally {
  await provider.teardown();
}
