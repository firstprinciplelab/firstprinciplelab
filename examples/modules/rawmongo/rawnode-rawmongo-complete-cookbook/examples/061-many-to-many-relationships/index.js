'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Model } from '#rawmongo/orm';

export async function main() {
    assert.equal(typeof Model.prototype.belongsToMany, "function");
assert.equal(typeof Model.prototype.belongsToManyRelation, "function");
assert.equal(typeof Model.prototype.belongsToManyInverse, "function");
print("many-to-many-relationships", { relations: ['belongsToMany', 'belongsToManyRelation', 'belongsToManyInverse'] });
  }

  if (isMain(import.meta.url)) await main();
