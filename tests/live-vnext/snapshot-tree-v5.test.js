'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import {
  canonicalSnapshot,
  createSnapshot,
  signSnapshot,
  verifySnapshot,
  checksumContract,
} from '../../src/live/src/security/checksum.js';
import { stableStringify } from '../../src/live/src/util/stableStringify.js';

const secret = 'test-secret-with-enough-entropy-1234567890';

function legacySignature(snapshot) {
  const canonical = {
    v: Number(snapshot.v || 2),
    component: String(snapshot.component || ''),
    cid: snapshot.cid == null ? null : String(snapshot.cid),
    data: snapshot.data ?? null,
    props: snapshot.props ?? null,
    userHash: snapshot.userHash == null ? null : String(snapshot.userHash),
    tenantId: snapshot.tenantId == null ? null : String(snapshot.tenantId),
    issuedAt: Number(snapshot.issuedAt || 0),
    expiresAt: Number(snapshot.expiresAt || 0),
    nonce: snapshot.nonce == null ? null : String(snapshot.nonce),
    rev: Number.isFinite(Number(snapshot.rev)) ? Number(snapshot.rev) : null,
    allowedActions: Array.isArray(snapshot.allowedActions) ? snapshot.allowedActions.map(String).sort() : null,
  };
  const digest = createHmac('sha256', secret).update(stableStringify(canonical)).digest('base64url');
  return `default.${digest}`;
}

test('version 2 snapshot canonicalization and signature remain byte-compatible', () => {
  const snapshot = {
    v: 2,
    component: 'counter',
    cid: 'counter:1',
    data: { count: 2 },
    props: { step: 1 },
    userHash: 'u',
    tenantId: 't',
    issuedAt: 100,
    expiresAt: 200,
    nonce: 'nonce',
    rev: 7,
    allowedActions: ['reset', 'increment'],
    treeId: 'must-not-affect-v2',
  };
  const expected = legacySignature(snapshot);
  assert.equal(signSnapshot({ secret, snapshot }), expected);
  const result = verifySnapshot({ secret, snapshot, signature: expected, now: 150, componentName: 'counter', cid: 'counter:1', userHash: 'u', tenantId: 't' });
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(result.snapshot, 'treeId'), false);
});

test('version 3 snapshots sign explicit component-tree identity', () => {
  const snapshot = {
    v: 3,
    component: 'task-row',
    cid: 'task:1',
    data: { done: false },
    props: { taskId: '1' },
    userHash: 'u',
    tenantId: 't',
    issuedAt: 100,
    expiresAt: 500,
    nonce: 'nonce',
    rev: 1,
    allowedActions: ['toggle'],
    treeId: 'tree:1',
    rootId: 'dashboard:1',
    parentId: 'tasks:1',
    componentKey: 'task:1',
    treePath: '/tasks[active]/task[task:1]',
    depth: 2,
    treeGeneration: 5,
    componentRevision: 3,
    propsRevision: 'props-r',
    publicPropsRevision: 'public-r',
    stateRevision: 'state-r',
    renderRevision: 8,
    rootTag: 'li',
    children: [
      { id: 'child:b', name: 'badge', key: 'b' },
      { id: 'child:a', name: 'badge', key: 'a' },
    ],
  };
  const signature = signSnapshot({ secret, snapshot });
  const verified = verifySnapshot({
    secret,
    snapshot,
    signature,
    now: 200,
    componentName: 'task-row',
    cid: 'task:1',
    userHash: 'u',
    tenantId: 't',
    treeId: 'tree:1',
    rootId: 'dashboard:1',
    parentId: 'tasks:1',
  });
  assert.equal(verified.ok, true);
  assert.equal(verified.snapshot.treeGeneration, 5);
  assert.deepEqual(verified.snapshot.children.map((child) => child.id), ['child:a', 'child:b']);
});

test('tree, root, and parent substitution fail verification', () => {
  const snapshot = createSnapshot({
    componentName: 'child',
    cid: 'child:1',
    data: {},
    treeId: 'tree:1',
    rootId: 'root:1',
    parentId: 'parent:1',
    componentKey: 'child:1',
    treeGeneration: 1,
  });
  const signature = signSnapshot({ secret, snapshot });
  assert.equal(verifySnapshot({ secret, snapshot, signature, treeId: 'tree:2' }).reason, 'tree_mismatch');
  assert.equal(verifySnapshot({ secret, snapshot, signature, rootId: 'root:2' }).reason, 'root_component_mismatch');
  assert.equal(verifySnapshot({ secret, snapshot, signature, parentId: 'parent:2' }).reason, 'parent_component_mismatch');
});

test('tree metadata mutation invalidates the signature', () => {
  const snapshot = createSnapshot({
    componentName: 'child',
    cid: 'child:1',
    data: { value: 1 },
    treeId: 'tree:1',
    rootId: 'root:1',
    parentId: 'root:1',
    componentKey: 'child:1',
    treeGeneration: 1,
    propsRevision: 'p1',
  });
  const signature = signSnapshot({ secret, snapshot });
  const tampered = { ...snapshot, parentId: 'other' };
  assert.equal(verifySnapshot({ secret, snapshot: tampered, signature }).reason, 'signature_mismatch');
});

test('createSnapshot selects v2 for flat components and v3 for tree components', () => {
  const flat = createSnapshot({ componentName: 'flat', data: {} });
  const nested = createSnapshot({ componentName: 'nested', cid: 'child', data: {}, treeId: 'tree', rootId: 'root', parentId: 'root' });
  assert.equal(flat.v, 2);
  assert.equal(nested.v, 3);
  assert.equal(canonicalSnapshot(nested).treeId, 'tree');
});

test('checksum contract declares additive v3 tree snapshots and legacy readability', () => {
  const contract = checksumContract();
  assert.equal(contract.snapshotFormatVersion, 3);
  assert.equal(contract.signedComponentTree, true);
  assert.deepEqual(contract.readableSnapshotVersions, [3, 2, 1]);
  assert.equal(contract.legacyChecksum, true);
});
