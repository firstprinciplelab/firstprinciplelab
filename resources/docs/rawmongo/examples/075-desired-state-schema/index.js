'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Blueprint } from '#rawmongo/migrations';

export async function main() {
    const blueprint = new Blueprint('users');
blueprint.string('name').index();
blueprint.string('email').unique({ name: 'users_email_unique' });
blueprint.date('expires_at').ttl(0);
blueprint.validator({ $jsonSchema: { bsonType: 'object', required: ['name', 'email'] } });
const desired = blueprint.export();
assert.equal(blueprint.collectionName, 'users');
assert.equal(desired.some((index) => index.options.name === 'users_email_unique'), true);
print('desired-state-schema', desired);
  }

  if (isMain(import.meta.url)) await main();
