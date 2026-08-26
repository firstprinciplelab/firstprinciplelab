'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { installDataStudio } from '#rawmongo/studio';

export async function main() {
    const bindings = new Map();
const app = { rootPath: process.cwd(), singleton(key, factory) { bindings.set(key, factory); }, bind(key, factory) { bindings.set(key, factory); }, resolve(key) { const factory = bindings.get(key); return typeof factory === 'function' ? factory() : null; } };
const studio = installDataStudio(app, { config: { enabled: false } });
assert.equal(typeof studio.discover, 'function');
assert.equal(bindings.has('data.studio'), true);
await studio.close();
print('data-studio-installation', { bindings: [...bindings.keys()].filter((key) => key.startsWith('data.')).sort() });
  }

  if (isMain(import.meta.url)) await main();
