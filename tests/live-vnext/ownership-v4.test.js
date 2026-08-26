'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveOwnershipRegistry } from '../../resources/assets/js/live/ownership/LiveOwnershipRegistry.js';
import { LiveComponentGraph } from '../../resources/assets/js/live/ownership/LiveComponentGraph.js';
import { FakeDocument, FakeElement, append } from './helpers/fake-dom.js';

test('nested ownership prevents parent Live patches from crossing reactive and child boundaries', async () => {
  const document = new FakeDocument();
  const parent = append(document, new FakeElement('section', { 'data-rn-live-component': '', 'data-rn-component-id': 'parent', 'data-rn-owner': 'live' }));
  const reactive = append(parent, new FakeElement('div', { 'data-rn-owner': 'reactive' }));
  const child = append(parent, new FakeElement('article', { 'data-rn-live-component': '', 'data-rn-component-id': 'child', 'data-rn-owner': 'live' }));
  const ownership = new LiveOwnershipRegistry();
  ownership.scan(document);
  assert.equal(ownership.canMutate(parent, { actorRoot: parent, actorOwner: 'live' }), true);
  assert.equal(ownership.canMutate(reactive, { actorRoot: parent, actorOwner: 'live' }), false);
  assert.equal(ownership.isOpaque(child, parent), true);
  const graph = new LiveComponentGraph({ ownership });
  graph.scan(document);
  assert.equal(graph.get('child').parentId, 'parent');
  assert.deepEqual(Array.from(graph.get('parent').children), ['child']);
  await graph.close(); ownership.close();
});
