'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { FindCursor } from '#rawmongo/driver';

export async function main() {
    const client = new FakeClient();
client.executeCommand = async (_db, command) => command.find
  ? { cursor: { id: 0, firstBatch: Array.from({ length: 6 }, (_, index) => ({ index })) } }
  : { ok: 1 };
const cursor = new FindCursor(client, 'cookbook.items', {}, { maxDocuments: 5, maxBytes: 1024 });
await assert.rejects(cursor.toArraySafe(), (error) => /maximum|limit|documents/i.test(error.message));
await cursor.close();
print('bounded-array-collection', { rejected: true, limit: 5 });

function FakeClient() {
  this.options = { profile: 'strict' };
  this._openCursors = new Set();
  this.emit = () => false;
}
  }

  if (isMain(import.meta.url)) await main();
