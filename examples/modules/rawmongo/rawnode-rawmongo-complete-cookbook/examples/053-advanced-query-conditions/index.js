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
        await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', active: true, visits: 5, tags: ['core'] });
    await CookbookUser.create({ name: 'Grace', email: 'grace@example.test', active: false, visits: 1, tags: ['language'] });
    const rows = await CookbookUser.query()
      .whereGroup((query) => query.where('active', true).orWhere('visits', '>', 3))
      .whereIn('tags', ['core', 'database'])
      .whereNotNull('email')
      .get();
    assert.equal(rows.length, 1);
    print('advanced-query-conditions', rows.map((row) => row.toObject()));
      });
    }

    if (isMain(import.meta.url)) await main();
