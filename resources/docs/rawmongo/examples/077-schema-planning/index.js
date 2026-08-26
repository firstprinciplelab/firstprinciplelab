'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { SchemaManifest } from '#rawmongo/migrations';

export async function main() {
    const current = SchemaManifest.compile({ application: 'cookbook', database: 'app', collections: [{ name: 'users', indexes: [{ key: { email: 1 }, options: { name: 'users_email' } }] }] });
const desired = SchemaManifest.compile({ application: 'cookbook', database: 'app', collections: [{ name: 'users', indexes: [{ key: { tenant_id: 1, email: 1 }, options: { name: 'tenant_email', unique: true } }] }] });
const diff = current.diff(desired);
assert.equal(diff.ok, false);
assert.equal(diff.changes.length > 0, true);
print('schema-planning', diff);
  }

  if (isMain(import.meta.url)) await main();
