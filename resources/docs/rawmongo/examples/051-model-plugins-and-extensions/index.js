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
        const plugin = (ModelClass) => {
      ModelClass.defineScope('activeOnly', (query) => query.where('active', true));
      ModelClass.appends = Object.freeze(['label']);
  ModelClass.virtual('label').get(function label() {
    return `${this.get('name')}:${this.get('active')}`;
  });
    };
    CookbookUser.plugin(plugin);
    await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', active: true });
    const user = await CookbookUser.scope('activeOnly').first();
    assert.equal(user.get('label'), 'Ada:true');
    print('model-plugins-and-extensions', user.toJSON());
      });
    }

    if (isMain(import.meta.url)) await main();
