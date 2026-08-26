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
        await CookbookUser.create({ name: 'A', email: 'a@example.test', visits: 1 });
    await CookbookUser.create({ name: 'B', email: 'b@example.test', visits: 2 });
    await CookbookUser.create({ name: 'C', email: 'c@example.test', visits: 3 });
    const page = await CookbookUser.query().orderBy('visits', 'asc').cursorPaginate(2);
    assert.equal(page.data.length, 2);
    print('pagination', page);
      });
    }

    if (isMain(import.meta.url)) await main();
