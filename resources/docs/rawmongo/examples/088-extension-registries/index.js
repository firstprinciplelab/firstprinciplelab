'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoExtensions } from '#rawmongo/extensions';

export async function main() {
    const extensions = new RawMongoExtensions();
extensions.commandMiddleware.register('audit', async (context, next) => next(context));
extensions.resultCodecs.register('uuid-view', (value) => value);
extensions.validators.register('slug', (value) => /^[a-z0-9-]+$/.test(value));
assert.equal(extensions.commandMiddleware.has('audit'), true);
extensions.freeze();
assert.throws(() => extensions.validators.register('late', () => true), /frozen/i);
print('extension-registries', extensions.snapshot());
  }

  if (isMain(import.meta.url)) await main();
