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
        const user = new CookbookUser();
    user.fill({ name: 'Ada', email: 'ada@example.test', internal_note: 'blocked', unknown: 'blocked' });
    assert.equal(user.get('name'), 'Ada');
    assert.equal(user.get('internal_note'), undefined);
    assert.equal(user.get('unknown'), undefined);
    print('mass-assignment', user.toObject());
      });
    }

    if (isMain(import.meta.url)) await main();
