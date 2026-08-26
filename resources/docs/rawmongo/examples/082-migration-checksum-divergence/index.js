'use strict';

import { createHash } from 'node:crypto';
import { assert, isMain, print } from '../_shared.mjs';
import { Migrator, RawMongoMigrationError } from '#rawmongo';

export async function main() {
    const expected = createHash('sha256').update('export default class Migration {}').digest('hex');
const changed = createHash('sha256').update('export default class Migration { async up() {} }').digest('hex');
assert.notEqual(expected, changed);
const migrator = Object.create(Migrator.prototype);
migrator.status = async () => [{ migration: 'create_users', ran: true, checksum: changed, checksumChanged: true }];
await assert.rejects(migrator.validateChecksums(), (error) => error instanceof RawMongoMigrationError && error.phase === 'migrationChecksum');
const report = await migrator.validateChecksums({ throw: false });
assert.equal(report.ok, false);
print('migration-checksum-divergence', { expected, actual: changed, report });
  }

  if (isMain(import.meta.url)) await main();
