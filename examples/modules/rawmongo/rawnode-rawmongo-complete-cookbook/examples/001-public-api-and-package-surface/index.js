'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import * as RawMongo from '#rawmongo';
import * as Driver from '#rawmongo/driver';
import * as ORM from '#rawmongo/orm';
import * as Enterprise from '#rawmongo/enterprise';

export async function main() {
    assert.equal(typeof RawMongo.MongoClient, "function");
assert.equal(typeof Driver.Collection, "function");
assert.equal(typeof ORM.Model, "function");
assert.equal(typeof Enterprise.RawMongoResourceBudgets, "function");
print("public-api-and-package-surface", { root: Object.keys(RawMongo).length, driver: Object.keys(Driver).length, orm: Object.keys(ORM).length, enterprise: Object.keys(Enterprise).length });
  }

  if (isMain(import.meta.url)) await main();
