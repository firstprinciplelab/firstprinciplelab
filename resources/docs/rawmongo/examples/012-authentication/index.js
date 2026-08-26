'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const ping = await db.command({ ping: 1 });
assert.equal(ping.ok, 1);
print('authentication', { ok: true, database: db.databaseName, mechanism: client.options.authMechanism || 'server-negotiated' });
  }, { label: "authentication", topology: "authenticated-standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
