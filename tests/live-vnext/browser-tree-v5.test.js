'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveComponentGraph } from '../../resources/assets/js/live/ownership/LiveComponentGraph.js';
import { LiveBrowserControlPlane, RAWNODE_LIVE_BROWSER_VERSION } from '../../resources/assets/js/live/browser/index.js';
import { FakeDocument, FakeElement, append } from './helpers/fake-dom.js';

function component(id, name, tree, root, parent = null, key = '@root', snapshot = {}) {
  const attributes = {
    'raw-live': '',
    'raw-name': name,
    'data-rn-cid': id,
    'data-rn-component-id': id,
    'data-rn-component': name,
    'data-rn-owner': 'live',
    'data-rn-tree-id': tree,
    'data-rn-root-id': root,
    'data-rn-component-key': key,
    'data-rn-key': key,
    'data-rn-tree-path': parent ? `/${name}:${key}` : '/',
    'data-rn-tree-depth': parent ? '1' : '0',
    'data-rn-tree-generation': '4',
    'data-rn-component-revision': '7',
    'data-rn-props-revision': `props:${id}`,
    'data-rn-public-props-revision': `public:${id}`,
    'data-rn-state-revision': `state:${id}`,
    'data-rn-render-revision': '8',
    'raw-snapshot': JSON.stringify({
      v: 3,
      component: name,
      cid: id,
      treeId: tree,
      rootId: root,
      parentId: parent,
      componentKey: key,
      treePath: parent ? `/${name}:${key}` : '/',
      depth: parent ? 1 : 0,
      treeGeneration: 4,
      componentRevision: 7,
      propsRevision: `props:${id}`,
      publicPropsRevision: `public:${id}`,
      stateRevision: `state:${id}`,
      renderRevision: 8,
      ...snapshot,
    }),
    'raw-signature': `signature:${id}`,
  };
  if (parent) attributes['data-rn-parent-id'] = parent;
  return new FakeElement('section', attributes);
}

test('browser component graph uses explicit server tree metadata and builds bounded descendant snapshot bundles', async () => {
  const document = new FakeDocument();
  const root = append(document, component('root', 'Dashboard', 'tree-1', 'root'));
  const child = append(root, component('child', 'Panel', 'tree-1', 'root', 'root', 'panel'));
  const grandchild = append(child, component('grandchild', 'Counter', 'tree-1', 'root', 'child', 'counter'));
  root.setAttribute('data-rn-child-ids', JSON.stringify(['child']));
  child.setAttribute('data-rn-child-ids', JSON.stringify(['grandchild']));

  const graph = new LiveComponentGraph({ maxSnapshotNodes: 8, maxSnapshotBytes: 64 * 1024 });
  graph.scan(document);

  assert.equal(graph.get('root').treeId, 'tree-1');
  assert.equal(graph.get('child').parentId, 'root');
  assert.equal(graph.get('grandchild').parentId, 'child');
  assert.deepEqual(Array.from(graph.get('root').children), ['child']);
  assert.deepEqual(Array.from(graph.get('child').children), ['grandchild']);

  const rootPayload = graph.actionMetadata(root);
  assert.equal(rootPayload.treeId, 'tree-1');
  assert.equal(rootPayload.rootId, 'root');
  assert.equal(rootPayload.componentRevision, 7);
  assert.deepEqual(rootPayload.childSnapshots.map((entry) => entry.snapshot.cid), ['child', 'grandchild']);

  const childPayload = graph.actionMetadata(child);
  assert.deepEqual(childPayload.childSnapshots.map((entry) => entry.snapshot.cid), ['grandchild']);

  await graph.close();
});

test('browser control plane applies targeted child replacements and exact recursive removals', async () => {
  const originalDocument = globalThis.document;
  const document = new FakeDocument();
  globalThis.document = document;
  const root = append(document, component('root', 'Dashboard', 'tree-2', 'root'));
  const child = append(root, component('child', 'Panel', 'tree-2', 'root', 'root', 'panel'));
  const grandchild = append(child, component('grandchild', 'Counter', 'tree-2', 'root', 'child', 'counter'));

  const plane = new LiveBrowserControlPlane({
    engine: { config: { browser: { tree: { maxChildOperations: 8 } } }, ws: { capabilities: ['component-trees'] } },
  });
  plane.graph.scan(document);
  plane.transitions.leave = async () => true;
  plane.reactive.project = () => true;
  const patched = [];
  plane.patches.apply = async (input) => {
    patched.push(input.componentId);
    input.root.setAttribute('data-rn-component-revision', String(input.revision));
    return { root: input.root, componentId: input.componentId, revision: input.revision };
  };

  const replacement = await plane.applyChildOperation({
    type: 'replace',
    componentId: 'child',
    treeId: 'tree-2',
    rootId: 'root',
    parentId: 'root',
    componentKey: 'panel',
    treeGeneration: 5,
    componentRevision: 9,
    propsRevision: 'props:child:2',
    stateRevision: 'state:child:2',
    renderRevision: 10,
    html: '<section></section>',
  }, { response: { responseSequence: 15 } });

  assert.equal(replacement.replaced, true);
  assert.deepEqual(patched, ['child']);
  assert.equal(plane.graph.get('child').componentRevision, 9);
  assert.equal(plane.graph.get('child').treeGeneration, 5);

  const removed = await plane.applyChildOperation({ type: 'remove', componentId: 'child', parentId: 'root' });
  assert.equal(removed.removed, true);
  assert.equal(plane.graph.get('child'), null);
  assert.equal(plane.graph.get('grandchild'), null);
  assert.equal(child.isConnected, false);
  assert.deepEqual(Array.from(plane.graph.get('root').children), []);
  assert.equal(RAWNODE_LIVE_BROWSER_VERSION, '5.0.0');

  await plane.close();
  globalThis.document = originalDocument;
});

test('browser response side effects are committed exactly once for the same response object', async () => {
  const plane = new LiveBrowserControlPlane({ engine: { config: { browser: {} }, ws: { capabilities: [] } } });
  let commits = 0;
  plane.optimistic.commit = async () => { commits++; return true; };
  plane.tabs.release = () => true;
  plane.offline.remove = () => true;
  const response = { operationId: 'operation-1', status: 'acknowledged', events: [] };
  await plane.processResponse(response);
  await plane.processResponse(response);
  assert.equal(commits, 1);
  await plane.close();
});

test('browser component graph enforces node, child, depth, and stable identity bounds', async () => {
  const document = new FakeDocument();
  const root = append(document, component('bounded-root', 'Dashboard', 'tree-bounded', 'bounded-root'));
  const child = append(root, component('bounded-child', 'Panel', 'tree-bounded', 'bounded-root', 'bounded-root', 'panel'));

  const limitedNodes = new LiveComponentGraph({ maxNodes: 1 });
  assert.throws(
    () => limitedNodes.scan(document),
    (error) => error.code === 'LIVE_BROWSER_TREE_NODE_LIMIT',
  );
  await limitedNodes.close();

  const limitedChildren = new LiveComponentGraph({ maxChildrenPerComponent: 1 });
  limitedChildren.scan(document);
  const secondChild = append(root, component('bounded-child-2', 'Panel', 'tree-bounded', 'bounded-root', 'bounded-root', 'panel-2'));
  assert.throws(
    () => limitedChildren.scan(secondChild),
    (error) => error.code === 'LIVE_BROWSER_TREE_CHILD_LIMIT',
  );
  await limitedChildren.close();

  const tooDeep = component('deep-child', 'Deep', 'tree-deep', 'deep-root', 'deep-root', 'deep');
  tooDeep.setAttribute('data-rn-tree-depth', '9');
  const depthGraph = new LiveComponentGraph({ maxTreeDepth: 2 });
  assert.throws(() => depthGraph.adopt(tooDeep), (error) => error.code === 'LIVE_BROWSER_TREE_DEPTH_LIMIT');
  await depthGraph.close();

  const identityGraph = new LiveComponentGraph();
  identityGraph.adopt(child);
  const substituted = component('bounded-child', 'Panel', 'other-tree', 'bounded-root', 'bounded-root', 'panel');
  assert.throws(
    () => identityGraph.adopt(substituted),
    (error) => error.code === 'LIVE_BROWSER_TREE_IDENTITY_MISMATCH',
  );
  await identityGraph.close();
});

test('browser snapshot collection fails closed instead of silently truncating or skipping descendants', async () => {
  const document = new FakeDocument();
  const root = append(document, component('bundle-root', 'Dashboard', 'tree-bundle', 'bundle-root'));
  const child = append(root, component('bundle-child', 'Panel', 'tree-bundle', 'bundle-root', 'bundle-root', 'panel'));
  const grandchild = append(child, component('bundle-grandchild', 'Counter', 'tree-bundle', 'bundle-root', 'bundle-child', 'counter'));
  root.setAttribute('data-rn-child-ids', JSON.stringify(['bundle-child']));
  child.setAttribute('data-rn-child-ids', JSON.stringify(['bundle-grandchild']));

  const graph = new LiveComponentGraph({ maxSnapshotNodes: 1, maxSnapshotBytes: 64 * 1024 });
  graph.scan(document);
  assert.throws(
    () => graph.actionMetadata(root),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_NODE_LIMIT',
  );

  const completeGraph = new LiveComponentGraph({ maxSnapshotNodes: 8, maxSnapshotBytes: 64 * 1024 });
  completeGraph.scan(document);
  grandchild.removeAttribute('raw-signature');
  assert.throws(
    () => completeGraph.actionMetadata(root),
    (error) => error.code === 'LIVE_TREE_SNAPSHOT_BUNDLE_INCOMPLETE' && error.details?.missingComponentId === 'bundle-grandchild',
  );
  await graph.close();
  await completeGraph.close();
});

test('independently mounted Live roots may be DOM-nested without becoming one server tree', async () => {
  const document = new FakeDocument();
  const outer = append(document, component('outer-root', 'Outer', 'tree-outer', 'outer-root'));
  const inner = append(outer, component('inner-root', 'Inner', 'tree-inner', 'inner-root'));
  const graph = new LiveComponentGraph({ maxSnapshotNodes: 8 });
  graph.scan(document);
  assert.equal(graph.get('inner-root').parentId, null);
  assert.deepEqual(Array.from(graph.get('outer-root').children), []);
  assert.deepEqual(graph.actionMetadata(outer).childSnapshots, []);
  await graph.close();
});
