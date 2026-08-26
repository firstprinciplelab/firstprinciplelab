'use strict';

import { assert, isMain, print, withLiveClient } from '../_shared.mjs';
import { MongoClient } from '#rawmongo';

export async function main() {
  return withLiveClient(async (client, db) => {
    const articles = db.collection('http_articles');
const request = { body: { title: 'RawMongo HTTP', body: 'Source-verified controller flow' }, params: {}, query: {} };
const create = async (req) => articles.insertOne({ ...req.body, created_at: new Date() });
const show = async (id) => articles.findOne({ _id: id });
const update = async (id, patch) => articles.findOneAndUpdate({ _id: id }, { $set: patch }, { returnDocument: 'after' });
const destroy = async (id) => articles.findOneAndDelete({ _id: id });
const inserted = await create(request);
const found = await show(inserted.insertedId);
const changed = await update(inserted.insertedId, { title: 'Updated' });
const deleted = await destroy(inserted.insertedId);
assert.equal(found.title, 'RawMongo HTTP');
assert.equal(changed.title, 'Updated');
assert.equal(String(deleted._id), String(inserted.insertedId));
print('http-crud-api', { statusFlow: [201, 200, 200, 204], id: String(inserted.insertedId) });
  }, { label: "http-crud-api", topology: "standalone-or-better" });
}

if (isMain(import.meta.url)) await main();
