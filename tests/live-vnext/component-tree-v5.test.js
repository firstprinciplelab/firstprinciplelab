'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LiveComponentTreeRegistry,
  LiveTreeError,
} from '../../src/live/src/components/LiveComponentTreeRegistry.js';
import { LivePropsResolver, prop } from '../../src/live/src/components/LiveProps.js';

class Root {}
class Child { static props = { id: prop('string').required(), title: prop('string').default('') }; }

const identity = Object.freeze({ userHash: 'user:1', tenantId: 'tenant:1' });
const props = new LivePropsResolver({ production: true, unknown: 'error' });

async function rootSession(registry, options = {}) {
  const session = registry.beginRender({ componentName: 'root', componentId: options.componentId || 'root-1', treeId: options.treeId || 'tree-1', identity, ...options });
  const node = session.mountTarget({ key: '@root', rootTag: 'main' });
  return { session, node };
}

async function childProps(id, title = '') {
  return await props.resolve(Child, { id, title });
}

test('root and child identities are stable across renders', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  const first = await rootSession(registry);
  const childA = first.session.resolveChild(first.node, 'child', await childProps('1'), { key: 'child:1' });
  first.session.markRendered(childA.node, { html: '<section>one</section>', state: { clicks: 0 } });
  first.session.markRendered(first.node, { html: '<main></main>', state: {} });
  const resultA = await first.session.complete();

  const second = await rootSession(registry);
  const childB = second.session.resolveChild(second.node, 'child', await childProps('1'), { key: 'child:1' });
  assert.equal(childB.node.id, childA.node.id);
  assert.equal(childB.canReuseHtml, true);
  assert.equal(second.session.reuseChild(childB.node), '<section>one</section>');
  second.session.markRendered(second.node, { html: '<main></main>', state: {} });
  const resultB = await second.session.complete();

  assert.equal(resultA.treeId, resultB.treeId);
  assert.equal(resultB.childOperations.length, 0);
  assert.equal(registry.snapshot().activeNodes, 2);
  await registry.close();
});

test('repeated children require explicit keys in strict mode', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  const { session, node } = await rootSession(registry);
  session.resolveChild(node, 'child', await childProps('1'));
  assert.throws(
    () => session.resolveChild(node, 'child', { revision: 'r2', publicRevision: 'p2', props: { id: '2' }, publicProps: { id: '2' }, protectedProps: {}, sensitive: [] }),
    (error) => error instanceof LiveTreeError && error.code === 'LIVE_CHILD_KEY_REQUIRED',
  );
  await registry.close();
});

test('development mode supplies a deterministic order key but records a warning metric', async () => {
  const warnings = [];
  const registry = new LiveComponentTreeRegistry({ strictKeys: false, logger: { warn: (message) => warnings.push(message) } });
  const { session, node } = await rootSession(registry);
  const first = session.resolveChild(node, 'child', await childProps('1'));
  const second = session.resolveChild(node, 'child', await childProps('2'));
  assert.equal(first.node.key, '@child');
  assert.equal(second.node.key, '@child:2');
  assert.equal(registry.snapshot().stats.implicitRepeatedKeys, 1);
  assert.equal(warnings.length, 1);
  await registry.close();
});

test('changed child props generate a targeted replace operation without remounting the child', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  const first = await rootSession(registry);
  const initial = first.session.resolveChild(first.node, 'child', await childProps('1', 'Before'), { key: 'child:1' });
  const instance = { id: 'instance' };
  first.session.markRendered(initial.node, { html: '<section>Before</section>', state: { local: 9 }, instance });
  first.session.markRendered(first.node, { html: '<main></main>', state: {} });
  await first.session.complete();

  const second = await rootSession(registry);
  const changed = second.session.resolveChild(second.node, 'child', await childProps('1', 'After'), { key: 'child:1' });
  assert.equal(changed.created, false);
  assert.equal(changed.propsChanged, true);
  assert.equal(changed.node.instance, instance);
  assert.deepEqual(changed.node.state, { local: 9 });
  second.session.markRendered(changed.node, { html: '<section>After</section>', state: { local: 9 }, instance }, { targeted: true });
  second.session.markRendered(second.node, { html: '<main></main>', state: {} });
  const result = await second.session.complete();

  assert.equal(result.childOperations.length, 1);
  assert.equal(result.childOperations[0].type, 'replace');
  assert.equal(result.childOperations[0].componentId, initial.node.id);
  assert.equal(result.childOperations[0].html, '<section>After</section>');
  assert.equal(registry.snapshot().stats.propUpdates, 1);
  await registry.close();
});

test('removed children are disposed exactly once and returned as explicit remove operations', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  let unmounts = 0;
  let disposals = 0;
  const instance = {
    async unmount() { unmounts++; },
    async dispose() { disposals++; },
  };
  const first = await rootSession(registry);
  const child = first.session.resolveChild(first.node, 'child', await childProps('1'), { key: 'child:1' });
  first.session.markRendered(child.node, { html: '<section></section>', state: {}, instance });
  first.session.markRendered(first.node, { html: '<main></main>', state: {} });
  await first.session.complete();

  const second = await rootSession(registry);
  second.session.markRendered(second.node, { html: '<main></main>', state: {} });
  const result = await second.session.complete();
  assert.deepEqual(result.childOperations.map((entry) => entry.type), ['remove']);
  assert.equal(unmounts, 1);
  assert.equal(disposals, 1);
  assert.equal(registry.getNode(child.node.id), null);
  assert.equal(await registry.disposeNode(child.node.id), false);
  assert.equal(unmounts, 1);
  await registry.close();
});

test('tree generation changes only for structural changes', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  const first = await rootSession(registry);
  const child = first.session.resolveChild(first.node, 'child', await childProps('1'), { key: 'child:1' });
  first.session.markRendered(child.node, { html: '<section></section>', state: {} });
  first.session.markRendered(first.node, { html: '<main></main>', state: {} });
  const initial = await first.session.complete();
  assert.equal(initial.treeGeneration, 2);

  const second = await rootSession(registry);
  const reused = second.session.resolveChild(second.node, 'child', await childProps('1'), { key: 'child:1' });
  second.session.reuseChild(reused.node);
  second.session.markRendered(second.node, { html: '<main></main>', state: {} });
  const stable = await second.session.complete();
  assert.equal(stable.treeGeneration, 2);
  await registry.close();
});

test('tenant and user scope substitution is rejected', async () => {
  const registry = new LiveComponentTreeRegistry();
  const first = registry.beginRender({ treeId: 'tree-scope', componentId: 'root', componentName: 'root', identity });
  first.mountTarget();
  await first.complete();
  assert.throws(
    () => registry.beginRender({ treeId: 'tree-scope', componentId: 'root', componentName: 'root', identity: { userHash: 'user:2', tenantId: 'tenant:1' } }),
    (error) => error.code === 'LIVE_TREE_USER_MISMATCH',
  );
  assert.throws(
    () => registry.beginRender({ treeId: 'tree-scope', componentId: 'root', componentName: 'root', identity: { userHash: 'user:1', tenantId: 'tenant:2' } }),
    (error) => error.code === 'LIVE_TREE_TENANT_MISMATCH',
  );
  await registry.close();
});

test('verified signed snapshot projections can reconstruct a server tree', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  const snapshot = {
    v: 3,
    component: 'child',
    cid: 'child-snapshot',
    treeId: 'tree-snapshot',
    rootId: 'root-snapshot',
    parentId: 'root-snapshot',
    componentKey: 'child:1',
    treePath: '/child[child:1]',
    depth: 1,
    treeGeneration: 3,
    componentRevision: 5,
    propsRevision: 'props-r',
    publicPropsRevision: 'public-r',
    stateRevision: 'state-r',
    renderRevision: 6,
    props: { id: '1' },
    data: { local: 4 },
    children: [],
  };
  const session = registry.beginRender({
    treeId: 'tree-snapshot',
    rootId: 'root-snapshot',
    componentName: 'root',
    componentId: 'root-snapshot',
    identity,
    childSnapshots: [{ snapshot, signature: 'k.signature' }],
  });
  session.mountTarget();
  const child = registry.getNode('child-snapshot', 'tree-snapshot');
  assert.equal(child.parentId, 'root-snapshot');
  assert.equal(child.componentRevision, 5);
  assert.deepEqual(child.state, { local: 4 });
  assert.deepEqual(child.publicProps, { id: '1' });
  await registry.close();
});

test('snapshot tree substitution is rejected', () => {
  const registry = new LiveComponentTreeRegistry();
  assert.throws(
    () => registry.beginRender({
      treeId: 'expected-tree',
      componentName: 'root',
      componentId: 'root',
      identity,
      childSnapshots: [{ snapshot: { v: 3, treeId: 'other-tree', rootId: 'root', cid: 'child', parentId: 'root', component: 'child' }, signature: 'x' }],
    }),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_TREE_MISMATCH',
  );
});

test('tree depth is bounded', async () => {
  const registry = new LiveComponentTreeRegistry({ maxDepth: 1, strictKeys: true });
  const { session, node } = await rootSession(registry);
  const child = session.resolveChild(node, 'child', await childProps('1'), { key: 'child:1' });
  assert.throws(
    () => session.resolveChild(child.node, 'grandchild', { revision: 'r', publicRevision: 'p', props: {}, publicProps: {}, protectedProps: {}, sensitive: [] }, { key: 'grandchild:1' }),
    (error) => error.code === 'LIVE_TREE_DEPTH_LIMIT',
  );
  await registry.close();
});

test('children per component are bounded', async () => {
  const registry = new LiveComponentTreeRegistry({ maxChildrenPerComponent: 1, strictKeys: true });
  const { session, node } = await rootSession(registry);
  session.resolveChild(node, 'child', await childProps('1'), { key: 'child:1' });
  assert.throws(
    () => session.resolveChild(node, 'child', { revision: 'r2', publicRevision: 'p2', props: { id: '2' }, publicProps: { id: '2' }, protectedProps: {}, sensitive: [] }, { key: 'child:2' }),
    (error) => error.code === 'LIVE_TREE_CHILD_LIMIT',
  );
  await registry.close();
});

test('total nodes per tree are bounded', async () => {
  const registry = new LiveComponentTreeRegistry({ maxNodesPerTree: 2, strictKeys: true });
  const { session, node } = await rootSession(registry);
  session.resolveChild(node, 'child', await childProps('1'), { key: 'child:1' });
  assert.throws(
    () => session.resolveChild(node, 'child', { revision: 'r2', publicRevision: 'p2', props: { id: '2' }, publicProps: { id: '2' }, protectedProps: {}, sensitive: [] }, { key: 'child:2' }),
    (error) => error.code === 'LIVE_TREE_NODE_LIMIT',
  );
  await registry.close();
});

test('child snapshot count and byte limits are bounded', () => {
  const registry = new LiveComponentTreeRegistry({ maxSnapshotNodes: 1, maxSnapshotBytes: 128 });
  assert.throws(
    () => registry.beginRender({ treeId: 'tree', componentName: 'root', componentId: 'root', identity, childSnapshots: [{ snapshot: {} }, { snapshot: {} }] }),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_NODE_LIMIT',
  );
  assert.throws(
    () => registry.beginRender({ treeId: 'tree2', componentName: 'root', componentId: 'root2', identity, childSnapshots: [{ snapshot: { v: 3, treeId: 'tree2', rootId: 'root2', parentId: 'root2', cid: 'child', component: 'child', data: { huge: 'x'.repeat(1000) } }, signature: 'k.signature' }] }),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_BYTES_LIMIT',
  );
});

test('expired trees are pruned and disposed', async () => {
  let now = 1_000;
  const registry = new LiveComponentTreeRegistry({ ttlMs: 1_000, clock: () => now });
  const { session, node } = await rootSession(registry, { treeId: 'expiring' });
  session.markRendered(node, { html: '<main></main>', state: {} });
  await session.complete();
  now = 2_001;
  assert.equal(registry.prune(now), 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(registry.getTree('expiring'), null);
  await registry.close();
});

test('tree diagnostics are bounded and exclude component state by default', async () => {
  const registry = new LiveComponentTreeRegistry();
  const { session, node } = await rootSession(registry);
  session.markRendered(node, { html: '<main>secret</main>', state: { secret: true } });
  await session.complete();
  const snapshot = registry.snapshot();
  assert.equal(snapshot.trees.length, 1);
  assert.equal(Object.hasOwn(snapshot.trees[0], 'components'), false);
  assert.equal(JSON.stringify(snapshot).includes('secret'), false);
  await registry.close();
});

test('tree capacity is a hard admission bound rather than an asynchronous oversubscription', async () => {
  const registry = new LiveComponentTreeRegistry({ maxTrees: 1 });
  const first = await rootSession(registry, { treeId: 'tree:capacity:one', componentId: 'root:capacity:one' });
  first.session.markRendered(first.node, { html: '<main></main>', state: {} });
  await first.session.complete();
  assert.throws(
    () => registry.beginRender({ treeId: 'tree:capacity:two', componentId: 'root:capacity:two', componentName: 'root', identity }),
    (error) => error.code === 'LIVE_TREE_CAPACITY',
  );
  assert.equal(registry.snapshot().activeTrees, 1);
  await registry.close();
});

test('expired trees release admission capacity before asynchronous component cleanup completes', async () => {
  let now = 1_000;
  let releaseUnmount;
  const waiting = new Promise((resolve) => { releaseUnmount = resolve; });
  const registry = new LiveComponentTreeRegistry({ maxTrees: 1, ttlMs: 1_000, clock: () => now });
  const first = await rootSession(registry, { treeId: 'tree:slow-expiry', componentId: 'root:slow-expiry' });
  first.session.markRendered(first.node, {
    html: '<main></main>',
    state: {},
    instance: { async unmount() { await waiting; } },
  });
  await first.session.complete();

  now = 2_001;
  assert.equal(registry.prune(now), 1);
  assert.equal(registry.getTree('tree:slow-expiry'), null);

  const second = registry.beginRender({
    treeId: 'tree:replacement',
    componentId: 'root:replacement',
    componentName: 'root',
    identity,
  });
  second.mountTarget();
  await second.complete();
  assert.equal(registry.getTree('tree:replacement')?.id, 'tree:replacement');

  releaseUnmount();
  await registry.close();
});

test('an active tree cannot resurrect a removed component from an old signed snapshot', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  const first = await rootSession(registry, { treeId: 'tree:no-resurrection', componentId: 'root:no-resurrection' });
  const child = first.session.resolveChild(first.node, 'child', await childProps('1'), { key: 'child:1' });
  first.session.markRendered(child.node, { html: '<section></section>', state: {} });
  first.session.markRendered(first.node, { html: '<main></main>', state: {} });
  await first.session.complete();

  const oldSnapshot = {
    v: 3,
    component: child.node.name,
    cid: child.node.id,
    treeId: child.node.treeId,
    rootId: child.node.rootId,
    parentId: child.node.parentId,
    componentKey: child.node.key,
    treePath: child.node.path,
    depth: child.node.depth,
    treeGeneration: child.node.generation,
    componentRevision: child.node.componentRevision,
    propsRevision: child.node.propsRevision,
    publicPropsRevision: child.node.publicPropsRevision,
    stateRevision: child.node.stateRevision,
    renderRevision: child.node.renderRevision,
    props: child.node.publicProps,
    data: child.node.state,
    children: [],
  };

  const second = await rootSession(registry, { treeId: 'tree:no-resurrection', componentId: 'root:no-resurrection' });
  second.session.markRendered(second.node, { html: '<main></main>', state: {} });
  await second.session.complete();
  assert.equal(registry.getNode(child.node.id), null);

  assert.throws(
    () => registry.beginRender({
      treeId: 'tree:no-resurrection',
      componentId: 'root:no-resurrection',
      componentName: 'root',
      identity,
      childSnapshots: [{ snapshot: oldSnapshot, signature: 'verified-by-runtime' }],
    }),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_TARGET_REMOVED',
  );
  await registry.close();
});

test('active tree snapshot identity binds key, path, and depth', async () => {
  const registry = new LiveComponentTreeRegistry({ strictKeys: true });
  const first = await rootSession(registry, { treeId: 'tree:identity', componentId: 'root:identity' });
  const child = first.session.resolveChild(first.node, 'child', await childProps('1'), { key: 'child:1' });
  first.session.markRendered(child.node, { html: '<section></section>', state: {} });
  first.session.markRendered(first.node, { html: '<main></main>', state: {} });
  await first.session.complete();

  const base = {
    v: 3,
    component: child.node.name,
    cid: child.node.id,
    treeId: child.node.treeId,
    rootId: child.node.rootId,
    parentId: child.node.parentId,
    componentKey: child.node.key,
    treePath: child.node.path,
    depth: child.node.depth,
    treeGeneration: child.node.generation,
    componentRevision: child.node.componentRevision,
    propsRevision: child.node.propsRevision,
    publicPropsRevision: child.node.publicPropsRevision,
    stateRevision: child.node.stateRevision,
    renderRevision: child.node.renderRevision,
    props: child.node.publicProps,
    data: child.node.state,
    children: [],
  };

  for (const mutation of [
    { componentKey: 'child:substituted' },
    { treePath: '/child[substituted]' },
    { depth: 2 },
  ]) {
    assert.throws(
      () => registry.beginRender({
        treeId: child.node.treeId,
        componentId: child.node.rootId,
        componentName: 'root',
        identity,
        childSnapshots: [{ snapshot: { ...base, ...mutation }, signature: 'verified-by-runtime' }],
      }),
      (error) => error.code === 'LIVE_TREE_SNAPSHOT_IDENTITY_MISMATCH',
    );
  }
  await registry.close();
});

test('verified tree snapshots reject invalid depth and generation instead of clamping', () => {
  const registry = new LiveComponentTreeRegistry({ maxDepth: 4 });
  const base = {
    v: 3,
    component: 'child',
    cid: 'child:structure',
    treeId: 'tree:structure',
    rootId: 'root:structure',
    parentId: 'root:structure',
    componentKey: 'child:structure',
    treePath: '/child[child:structure]',
    depth: 1,
    treeGeneration: 1,
    componentRevision: 0,
    renderRevision: 0,
    props: {},
    data: {},
    children: [],
  };
  for (const mutation of [{ depth: 99 }, { depth: -1 }, { treeGeneration: 0 }, { treeGeneration: 'invalid' }]) {
    assert.throws(
      () => registry.beginRender({
        treeId: base.treeId,
        rootId: base.rootId,
        componentId: base.rootId,
        componentName: 'root',
        identity,
        childSnapshots: [{ snapshot: { ...base, ...mutation }, signature: 'verified-by-runtime' }],
      }),
      (error) => error.code === 'LIVE_TREE_SNAPSHOT_STRUCTURE_INVALID',
    );
  }
});
