'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const users = db.collection('transaction_users');
const ledger = db.collection('transaction_ledger');
const result = await client.withTransaction(async (session) => {
  const user = await users.insertOne({ cookbook: true, balance: 10 }, { session });
  await ledger.insertOne({ cookbook: true, user_id: user.insertedId, delta: 10 }, { session });
  session.afterCommit(() => print('transactions-post-commit', { userId: String(user.insertedId) }));
  return { userId: user.insertedId };
}, { maxAttempts: 3 });
assert.equal(Boolean(result.userId), true);
print('transactions', { committed: true, userId: String(result.userId) });
  }, { label: "transactions", topology: "replica-set-or-sharded", capability: "transactions" });
}

if (isMain(import.meta.url)) await main();
