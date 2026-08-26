'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { FactoryPreviewManager } from '#rawmongo/studio';

export async function main() {
    const factory = { async make({ count, seed }) { return Array.from({ length: count }, (_, index) => ({ id: `${seed}-${index}`, synthetic: true })); } };
const bridge = { async preview(input, options) { return input.make({ count: options.count, seed: options.seed }); } };
const manager = new FactoryPreviewManager({ bridge, max: 10 });
const first = await manager.preview(factory, { count: 3, seed: 'cookbook' });
const second = await manager.preview(factory, { count: 3, seed: 'cookbook' });
assert.deepEqual(first.records, second.records);
print('factory-preview-and-deterministic-seeds', first);
  }

  if (isMain(import.meta.url)) await main();
