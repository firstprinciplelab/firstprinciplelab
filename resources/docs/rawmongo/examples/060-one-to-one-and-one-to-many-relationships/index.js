'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Model, RelationDefinition } from '#rawmongo/orm';

export async function main() {
    assert.equal(typeof Model.prototype.hasOne, "function");
assert.equal(typeof Model.prototype.hasMany, "function");
assert.equal(typeof Model.prototype.belongsTo, "function");
assert.equal(typeof RelationDefinition.prototype.toPopulateConfig, "function");
print("one-to-one-and-one-to-many-relationships", { relations: ['hasOne', 'hasMany', 'belongsTo'], loading: ['load', 'loadMissing', 'populate'] });
  }

  if (isMain(import.meta.url)) await main();
