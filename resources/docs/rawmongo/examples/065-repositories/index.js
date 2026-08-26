'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model, MongoRepository } from '#rawmongo';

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
        const repository = new MongoRepository(CookbookUser);
    await repository.create({ name: 'Ada', email: 'ada@example.test' });
    const user = await repository.firstWhere('email', 'ada@example.test');
    assert.equal(user.get('name'), 'Ada');
    const page = await repository.paginate(10);
    print('repositories', { user: user.toObject(), page });
      });
    }

    if (isMain(import.meta.url)) await main();
