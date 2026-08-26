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
        CookbookUser.defineScope('popular', (query, minimum = 10) => query.where('visits', '>=', minimum));
    await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', visits: 12 });
    await CookbookUser.create({ name: 'Grace', email: 'grace@example.test', visits: 3 });
    const users = await CookbookUser.scope('popular', 10).get();
    assert.deepEqual(users.map((user) => user.get('name')), ['Ada']);
    print('scopes', users.map((user) => user.toObject()));
      });
    }

    if (isMain(import.meta.url)) await main();
