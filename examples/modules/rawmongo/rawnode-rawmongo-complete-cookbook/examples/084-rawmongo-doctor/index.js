'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { RawMongoDoctorCommand } from '#rawmongo/observability';
import { MemoryMongoClient } from '#rawmongo/testing';

export async function main() {
    const client = new MemoryMongoClient();
await client.connect();
const doctor = new RawMongoDoctorCommand(client);
const report = await doctor.handle({ quiet: true }, { log() {} });
assert.equal(typeof report.ok, 'boolean');
print('rawmongo-doctor', report);
await client.close();
  }

  if (isMain(import.meta.url)) await main();
