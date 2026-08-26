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
        await CookbookUser.create({ name: 'Ada', email: 'ada@example.test', active: true });
    await CookbookUser.create({ name: 'Grace', email: 'grace@example.test', active: false });
    const query = CookbookUser.query().withCount('posts').withExists('profile');
    const ast = query.toAst().toJSON();
    assert.equal(Array.isArray(ast.relationAggregates), true);
    print('relation-counts-and-existence', ast.relationAggregates);
      });
    }

    if (isMain(import.meta.url)) await main();
