'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Model } from '#rawmongo/orm';

export async function main() {
    assert.equal(typeof Model.prototype.hasManyThrough, "function");
assert.equal(typeof Model.prototype.morphMany, "function");
assert.equal(typeof Model.prototype.morphTo, "function");
print("through-and-polymorphic-relationships", { relations: ['hasManyThrough', 'morphMany', 'morphTo'] });
  }

  if (isMain(import.meta.url)) await main();
