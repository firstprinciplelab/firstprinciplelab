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
        CookbookUser.appends = Object.freeze(['display_name']);
CookbookUser.virtual('display_name').get(function displayName() {
  return `${this.get('name')} <${this.get('email')}>`;
});
    const user = await CookbookUser.create({ name: 'Ada', email: 'ada@example.test' });
    user.set('internal_note', 'hidden');
    const serialized = user.toJSON();
    assert.equal(serialized.internal_note, undefined);
    assert.equal(serialized.display_name, 'Ada <ada@example.test>');
    print('model-attributes-and-serialization', serialized);
      });
    }

    if (isMain(import.meta.url)) await main();
