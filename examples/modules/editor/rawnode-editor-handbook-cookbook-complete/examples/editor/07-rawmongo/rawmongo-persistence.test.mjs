'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RawMongoEditorHistoryRepository,
  RawMongoEditorOutboxRepository,
  RawMongoEditorRepository,
} from 'rawnode/editor';

test('RawMongo repository constructors preserve configured collection contracts without connecting', () => {
  const documents = new RawMongoEditorRepository({ collection: 'editor_documents', database: 'content' });
  const history = new RawMongoEditorHistoryRepository({ operationsCollection: 'editor_operations', revisionsCollection: 'editor_revisions', database: 'content' });
  const outbox = new RawMongoEditorOutboxRepository({ collection: 'editor_outbox', database: 'content' });
  assert.equal(documents.collectionName, 'editor_documents');
  assert.equal(history.operationsCollection, 'editor_operations');
  assert.equal(history.revisionsCollection, 'editor_revisions');
  assert.equal(outbox.collectionName, 'editor_outbox');
});
