'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { normalizeReadPreference, CommandDescriptorRegistry } from '#rawmongo/core';

export async function main() {
    const read = normalizeReadPreference({ mode: 'secondaryPreferred', tags: [{ region: 'east' }], maxStalenessSeconds: 120 });
assert.equal(read.mode, 'secondaryPreferred');
const registry = new CommandDescriptorRegistry({ profile: 'enterprise' });
const command = registry.resolve('find');
assert.equal(command.category, 'read');
print('topology-and-server-selection', { readPreference: read, descriptor: command.toJSON() });
  }

  if (isMain(import.meta.url)) await main();
