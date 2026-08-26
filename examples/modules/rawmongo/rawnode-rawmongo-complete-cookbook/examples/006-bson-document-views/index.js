'use strict';

import { assert, isMain, print } from '../_shared.mjs';
import { createBSON } from '#bson';
import { BsonDocumentView } from '#bson/document';

export async function main() {
    const runtime = createBSON({ profile: 'production', toBSONAllowlist: [] });
const bytes = runtime.serialize({ name: 'Ada', age: 37, profile: { role: 'architect' } });
const view = new BsonDocumentView(runtime, bytes, { owned: true });
assert.equal(view.has('name'), true);
assert.equal(view.getString('name'), 'Ada');
assert.equal(view.getInt32('age'), 37);
assert.deepEqual(view.select(['name', 'age']), { name: 'Ada', age: 37 });
const profile = view.getView('profile');
assert.equal(profile.getString('role'), 'architect');
view.release();
assert.throws(() => view.keys(), (error) => error.code === 'BSON_VIEW_RELEASED');
await runtime.close();
print('bson-document-views', { lazy: true, released: true });
  }

  if (isMain(import.meta.url)) await main();
