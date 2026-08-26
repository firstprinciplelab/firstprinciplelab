'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveStreamController } from '../../resources/assets/js/live/streams/LiveStreamController.js';
import { FakeDocument, FakeElement, append } from './helpers/fake-dom.js';

test('stream operations preserve keyed identity and reject stale sequences', async () => {
  const document = new FakeDocument();
  const root = append(document, new FakeElement('ul', { 'data-rn-live-stream': 'items' }));
  root.ownerDocument = document;
  const first = append(root, new FakeElement('li', { 'data-rn-stream-key': 'a' }));
  first.ownerDocument = document;
  const streams = new LiveStreamController({ ownership: { canMutate: () => true } });
  streams.register('items', root);
  const result = await streams.apply({ stream: 'items', sequence: 1, operations: [{ type: 'append', key: 'b', html: '<li>Beta</li>' }] });
  assert.equal(result.ok, true);
  assert.equal(root.children.length, 2);
  const stale = await streams.apply({ stream: 'items', sequence: 1, operations: [{ type: 'remove', key: 'a' }] });
  assert.equal(stale.skipped, true);
  await streams.apply({ stream: 'items', sequence: 2, operations: [{ type: 'remove', key: 'a' }] });
  assert.equal(root.children.length, 1);
  streams.close();
});
