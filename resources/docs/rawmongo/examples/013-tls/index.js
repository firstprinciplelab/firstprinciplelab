'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const report = client.diagnostics();
assert.equal(client.options.tls, true);
print('tls', { state: report.state, tls: true, rejectUnauthorized: client.options.rejectUnauthorized !== false });
  }, { label: "tls", topology: "tls-enabled-standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
