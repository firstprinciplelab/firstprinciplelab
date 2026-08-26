'use strict';

import { assert, isMain, print, withMemory } from '../_shared.mjs';
import { Model, TenantMongoRepository } from '#rawmongo';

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
        const repository = new TenantMongoRepository(CookbookUser, 'tenant-a');
    await repository.create({ name: 'Ada', email: 'ada@example.test' });
    const query = repository.query();
    const ast = query.toAst().toJSON();
    assert.equal(ast.predicate.tenant_id, 'tenant-a');
    print('tenant-repository', { predicate: ast.predicate, security: ast.security });
      });
    }

    if (isMain(import.meta.url)) await main();
