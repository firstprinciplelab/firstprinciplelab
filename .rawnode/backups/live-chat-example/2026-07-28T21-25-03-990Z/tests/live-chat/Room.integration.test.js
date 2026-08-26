'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import Room from '../../app/Http/Live/Chat/Room.js';

function matches(document, filter = {}) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = document[key];
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$gt' in expected) return actual > expected.$gt;
    }
    return actual === expected;
  });
}

class FakeCursor {
  constructor(documents) {
    this.documents = [...documents];
    this.limitValue = Infinity;
  }

  sort(spec = {}) {
    const [[key, direction]] = Object.entries(spec);
    this.documents.sort((a, b) => {
      const left = a[key] instanceof Date ? a[key].getTime() : a[key];
      const right = b[key] instanceof Date ? b[key].getTime() : b[key];
      return left === right ? 0 : (left > right ? 1 : -1) * Number(direction || 1);
    });
    return this;
  }

  limit(value) {
    this.limitValue = Number(value);
    return this;
  }

  async toArray() {
    return this.documents.slice(0, this.limitValue).map((item) => ({ ...item }));
  }
}

class FakeCollection {
  constructor() {
    this.documents = [];
  }

  async findOne(filter) {
    return this.documents.find((document) => matches(document, filter)) || null;
  }

  find(filter) {
    return new FakeCursor(this.documents.filter((document) => matches(document, filter)));
  }

  async countDocuments(filter) {
    return this.documents.filter((document) => matches(document, filter)).length;
  }

  async insertOne(document) {
    if (this.documents.some((item) => item.id === document.id)) {
      const error = new Error('duplicate key');
      error.code = 11000;
      throw error;
    }
    this.documents.push({ ...document, _id: `mongo-${this.documents.length + 1}` });
    return { insertedId: this.documents.at(-1)._id };
  }

  async updateOne(filter, update) {
    const document = this.documents.find((item) => matches(item, filter));
    if (!document) return { matchedCount: 0, modifiedCount: 0 };
    if (update?.$set) Object.assign(document, update.$set);
    return { matchedCount: 1, modifiedCount: 1 };
  }
}

function fixture() {
  const collection = new FakeCollection();
  const app = {
    collection() { return collection; },
    resolve(key) {
      if (key === 'config') return { get() { return {}; } };
      return null;
    },
  };
  return { app, collection };
}

test('sends, deduplicates, broadcasts, and deletes chat messages', async () => {
  const { app, collection } = fixture();
  const room = new Room({ app, room: 'public.chat.general', logger: { warn() {} } });

  await room.mount({ room: 'public.chat.general', limit: 50 });
  assert.equal(room.state.messages.length, 0);

  const first = await room.sendMessage(
    'Hello from RawNode Live',
    'Ada Lovelace',
    'client-12345678',
    'message-12345678',
  );

  assert.equal(first.ok, true);
  assert.equal(collection.documents.length, 1);
  assert.equal(room.state.messages.length, 1);
  assert.equal(room.state.messages[0].body, 'Hello from RawNode Live');
  assert.equal(room.getBroadcastRoom('fallback'), 'public.chat.general');

  const duplicate = await room.sendMessage(
    'Hello from RawNode Live',
    'Ada Lovelace',
    'client-12345678',
    'message-12345678',
  );

  assert.equal(duplicate.ok, true);
  assert.equal(collection.documents.length, 1);

  const forbidden = await room.deleteMessage('message-12345678', 'client-87654321');
  assert.equal(forbidden.ok, false);
  assert.match(room.state.error, /only delete/i);
  assert.equal(room.getBroadcastRoom('fallback'), null);

  const removed = await room.deleteMessage('message-12345678', 'client-12345678');
  assert.equal(removed.ok, true);
  assert.equal(room.state.messages.length, 0);
  assert.equal(collection.documents[0].deleted_at instanceof Date, true);
});
