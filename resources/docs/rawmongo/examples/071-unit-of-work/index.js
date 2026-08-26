'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { Model, UnitOfWork } from '#rawmongo/orm';
import { MemoryMongoClient } from '#rawmongo/testing';

class AggregateUser extends Model {
  static collectionName = 'uow_users';
  static schema = Object.freeze({
    name: Object.freeze({ type: String, required: true }),
    email: Object.freeze({ type: String, required: true, lowercase: true }),
  });
  static fillable = Object.freeze(['name', 'email']);
}

export async function main() {
  const client = new MemoryMongoClient({ defaultDb: 'cookbook' });
  await client.connect();
  try {
    AggregateUser.setClient(client);
    AggregateUser.setDatabase('cookbook');
    const uow = new UnitOfWork(client, { outbox: false, audit: false, maxEntities: 10 });
    const aggregate = new AggregateUser({ name: 'Ada', email: 'ada@example.test' });
    uow.persist(aggregate);
    const report = await uow.flush({ outbox: false });
    assert.equal(report.inserted, 1);
    assert.equal(aggregate.isNew, false);
    print('unit-of-work', {
      report,
      snapshot: uow.snapshot(),
      aggregate: aggregate.toObject(),
    });
  } finally {
    await client.close();
  }
}

if (isMain(import.meta.url)) await main();
