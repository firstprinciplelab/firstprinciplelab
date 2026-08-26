'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Collection } from '#rawmongo/driver';

export async function main() {
    assert.equal(typeof Collection.prototype.createSearchIndex, "function");
assert.equal(typeof Collection.prototype.createSearchIndexes, "function");
assert.equal(typeof Collection.prototype.listSearchIndexes, "function");
assert.equal(typeof Collection.prototype.updateSearchIndex, "function");
assert.equal(typeof Collection.prototype.dropSearchIndex, "function");
print("search-index-apis", { methods: ['createSearchIndex', 'createSearchIndexes', 'listSearchIndexes', 'updateSearchIndex', 'dropSearchIndex'], topology: 'MongoDB deployment supporting search-index commands' });
  }

  if (isMain(import.meta.url)) await main();
