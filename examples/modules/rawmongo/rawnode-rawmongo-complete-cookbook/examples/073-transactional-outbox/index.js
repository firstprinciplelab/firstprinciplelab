'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { OutboxDispatcher } from '#rawmongo/orm';

export async function main() {
    const rows = [{ _id: 'e1', event: 'article.published', status: 'pending', attempts: 0, available_at: new Date(0) }];
const collection = {
  async findOneAndUpdate(filter, update) {
    const row = rows.find((item) => item.status === 'pending');
    if (!row) return null;
    Object.assign(row, update.$set || {});
    return structuredClone(row);
  },
  async updateOne(filter, update) { const row = rows.find((item) => item._id === filter._id); if (!row) return { matchedCount: 0 }; Object.assign(row, update.$set || {}); return { matchedCount: 1, modifiedCount: 1 }; },
};
const delivered = [];
const dispatcher = new OutboxDispatcher(collection, async (record) => delivered.push(record.event), { owner: 'cookbook', leaseMS: 1000, maxAttempts: 3 });
const result = await dispatcher.workOne();
assert.deepEqual(delivered, ['article.published']);
assert.equal(result.ok, true);
print('transactional-outbox', { result, snapshot: dispatcher.snapshot() });
  }

  if (isMain(import.meta.url)) await main();
