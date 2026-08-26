'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model } from '#rawmongo';

class CookbookUser extends Model {
  static collectionName = 'cookbook_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
    active: Object.freeze({ type: Boolean, default: true }),
    visits: Object.freeze({ type: Number, default: 0 }),
    tags: Object.freeze({ type: [String], default: () => [] }),
    tenant_id: Object.freeze({ type: String, required: false }),
  });
  static fillable = Object.freeze(['name', 'email', 'active', 'visits', 'tags', 'tenant_id']);
  static hidden = Object.freeze(['internal_note']);
}

    export async function main() {
      return withMemory(async (client) => {
        CookbookUser.setClient(client);
        CookbookUser.setDatabase('rawmongo_cookbook');
        const base = CookbookUser.query().immutable().where('active', true);
    const one = base.fork().where('visits', '>', 1);
    const two = base.fork().where('visits', '<=', 1);
    assert.notEqual(one, base);
    assert.notEqual(two, base);
    assert.notEqual(one.fingerprint(), two.fingerprint());
    print('immutable-query-builders', { base: base.toAst().toJSON(), one: one.toAst().toJSON(), two: two.toAst().toJSON() });
      });
    }

    if (isMain(import.meta.url)) await main();
