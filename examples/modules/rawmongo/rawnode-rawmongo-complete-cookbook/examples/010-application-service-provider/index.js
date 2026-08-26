'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoServiceProvider } from '#rawmongo/integrations';
import { MemoryMongoClient } from '#rawmongo/testing';

export async function main() {
    const bindings = new Map();
const app = {
  singleton(key, factory) { bindings.set(key, { factory, value: undefined }); },
  bind(key, factory) { this.singleton(key, factory); },
  has(key) { return bindings.has(key); },
  resolve(key) {
    if (key === 'config') return { get(path) { if (path === 'rawmongo') return { enabled: true, database: 'cookbook', commands: false }; if (path === 'database.connections') return { mongodb: { host: '127.0.0.1', port: 27017, database: 'cookbook' } }; } };
    const entry = bindings.get(key);
    if (!entry) return null;
    if (entry.value === undefined) entry.value = entry.factory();
    return entry.value;
  },
};
const client = new MemoryMongoClient({ defaultDb: 'cookbook' });
const provider = new RawMongoServiceProvider(app, { client, commands: false });
provider.register();
assert.equal(app.resolve('rawmongo.client'), client);
assert.equal(typeof app.resolve('rawmongo.unitOfWork'), 'function');
await provider.boot();
await provider.teardown();
print('application-service-provider', { bindings: [...bindings.keys()].sort() });
  }

  if (isMain(import.meta.url)) await main();
