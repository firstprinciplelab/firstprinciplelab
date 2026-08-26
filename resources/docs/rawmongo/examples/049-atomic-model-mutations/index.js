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
        const user = await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', visits: 1, tags: ['core'] });
    user.increment('visits', 2).addToSet('tags', 'enterprise').push('tags', 'driver').pull('tags', 'core').unset('active');
    await user.save();
    const refreshed = await CookbookUser.query().where('_id', user.id).first();
    assert.equal(refreshed.get('visits'), 3);
    assert.deepEqual([...refreshed.get('tags')].sort(), ['driver', 'enterprise']);
    print('atomic-model-mutations', refreshed.toObject());
      });
    }

    if (isMain(import.meta.url)) await main();
