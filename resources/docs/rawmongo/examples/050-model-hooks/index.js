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
        const events = [];
    CookbookUser.pre('save', async function beforeSave() { events.push(`pre:${this.get('name')}`); });
    CookbookUser.post('save', async function afterSave() { events.push(`post:${this.get('name')}`); });
    await CookbookUser.create({ name: 'Ada', email: 'ada@example.test' });
    assert.deepEqual(events, ['pre:Ada', 'post:Ada']);
    print('model-hooks', events);
      });
    }

    if (isMain(import.meta.url)) await main();
