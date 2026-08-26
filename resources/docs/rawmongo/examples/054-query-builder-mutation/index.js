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
        await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', visits: 1 });
    const result = await CookbookUser.query().where('email', 'ada@example.test').mutate().increment('visits', 2).set('active', false).execute();
    assert.equal(result.matchedCount, 1);
    const user = await CookbookUser.where('email', 'ada@example.test').first();
    assert.equal(user.get('visits'), 3);
    print('query-builder-mutation', { result, user: user.toObject() });
      });
    }

    if (isMain(import.meta.url)) await main();
