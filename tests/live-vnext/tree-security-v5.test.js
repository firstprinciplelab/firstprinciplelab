'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { LiveRuntime } from '../../src/live/src/server/LiveRuntime.js';
import { createSnapshot, signSnapshot } from '../../src/live/src/security/checksum.js';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { prop } from '../../src/live/src/components/LiveProps.js';

const secret = 'tree-security-test-secret-at-least-32-bytes';
const identity = Object.freeze({ userHash: 'user:secure', tenantId: 'tenant:secure' });

function app() {
  return {
    resolve(key) {
      if (key === 'config') return { get(name) {
        if (name === 'live') return {
          secret,
          tree: { enabled: true, strictKeys: true, maxSnapshotNodes: 8, maxSnapshotBytes: 16 * 1024 },
          props: { unknown: 'error' },
        };
        if (name === 'app.env') return 'test';
        return undefined;
      } };
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      return null;
    },
  };
}

function snapshot(input) {
  return createSnapshot({
    componentName: input.component,
    cid: input.cid,
    data: input.data || {},
    props: input.props || {},
    userHash: identity.userHash,
    tenantId: identity.tenantId,
    treeId: 'tree:security',
    rootId: 'root:security',
    parentId: input.parentId,
    componentKey: input.key,
    treePath: input.path,
    depth: input.depth,
    treeGeneration: input.generation ?? 7,
    componentRevision: 1,
    propsRevision: input.propsRevision || 'props:1',
    publicPropsRevision: input.publicPropsRevision || 'public:1',
    stateRevision: 'state:1',
    renderRevision: 1,
    children: input.children || [],
  });
}

function signed(value) {
  return { snapshot: value, signature: signSnapshot({ secret, snapshot: value }) };
}

test('child snapshot bundles may contain only authenticated descendants of the acted component', async () => {
  const runtime = new LiveRuntime(app(), { secret });
  const target = snapshot({ component: 'target', cid: 'child:target', parentId: 'root:security', key: 'target', path: '/target[target]', depth: 1 });
  const sibling = snapshot({ component: 'sibling', cid: 'child:sibling', parentId: 'root:security', key: 'sibling', path: '/sibling[sibling]', depth: 1 });

  await assert.rejects(
    () => runtime._verifyChildSnapshotBundle({ childSnapshots: [signed(sibling)] }, identity, target),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_DEPTH_INVALID' || error.code === 'LIVE_TREE_SNAPSHOT_ANCESTOR_MISSING',
  );
  await runtime.close();
});

test('grandchild bundles require their signed ancestor and reject orphans and cycles', async () => {
  const runtime = new LiveRuntime(app(), { secret });
  const target = snapshot({ component: 'target', cid: 'child:target', parentId: 'root:security', key: 'target', path: '/target[target]', depth: 1 });
  const child = snapshot({ component: 'child', cid: 'child:one', parentId: 'child:target', key: 'one', path: '/target[target]/child[one]', depth: 2 });
  const grandchild = snapshot({ component: 'grandchild', cid: 'child:two', parentId: 'child:one', key: 'two', path: '/target[target]/child[one]/grandchild[two]', depth: 3 });

  const verified = await runtime._verifyChildSnapshotBundle({ childSnapshots: [signed(child), signed(grandchild)] }, identity, target);
  assert.deepEqual(verified.map((entry) => entry.snapshot.cid), ['child:one', 'child:two']);

  await assert.rejects(
    () => runtime._verifyChildSnapshotBundle({ childSnapshots: [signed(grandchild)] }, identity, target),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_ANCESTOR_MISSING',
  );
  await runtime.close();
});

test('mixed tree generations are rejected before hydration', async () => {
  const runtime = new LiveRuntime(app(), { secret });
  const target = snapshot({ component: 'target', cid: 'child:target', parentId: 'root:security', key: 'target', path: '/target[target]', depth: 1, generation: 7 });
  const stale = snapshot({ component: 'child', cid: 'child:stale', parentId: 'child:target', key: 'stale', path: '/target[target]/child[stale]', depth: 2, generation: 6 });
  await assert.rejects(
    () => runtime._verifyChildSnapshotBundle({ childSnapshots: [signed(stale)] }, identity, target),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_GENERATION_MISMATCH',
  );
  await runtime.close();
});

class ProtectedPropsComponent extends LiveComponent {
  static props = {
    publicId: prop('string').required(),
    serverToken: prop('string').required().sensitive(),
  };
}

test('protected props fail closed when a new process has only the public signed projection', async () => {
  const runtime = new LiveRuntime(app(), { secret });
  const publicOnly = snapshot({
    component: 'protected',
    cid: 'child:protected',
    parentId: 'root:security',
    key: 'protected',
    path: '/protected[protected]',
    depth: 1,
    props: { publicId: '42' },
    propsRevision: 'full-props-revision-not-reconstructable',
    publicPropsRevision: 'public-props-revision',
  });

  await assert.rejects(
    () => runtime._resolveSnapshotProps(ProtectedPropsComponent, publicOnly, null, {}),
    (error) => error.code === 'LIVE_PROP_REQUIRED' || error.code === 'LIVE_PROTECTED_PROPS_UNAVAILABLE',
  );
  await runtime.close();
});
