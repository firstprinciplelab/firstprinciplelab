'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';

import { LiveRuntime } from '../../src/live/src/server/LiveRuntime.js';
import { LiveComponent } from '../../src/live/src/components/LiveComponent.js';
import { action } from '../../src/live/src/components/ActionPolicy.js';
import { prop } from '../../src/live/src/components/LiveProps.js';

class FakeConnection {
  constructor(id, userId = 'user-1') {
    this._id = id;
    this.userId = userId;
    this.sent = [];
    this.rooms = new Set();
    this.transport = 'test';
    this.meta = { protocolVersion: 3, capabilities: new Set(['component-trees', 'typed-props', 'targeted-child-patches', 'signed-child-snapshots']) };
    this.clientSequence = 0;
    this.serverSequence = 0;
  }
  send(event, data) { this.serverSequence++; this.sent.push([event, data]); return true; }
  join(room) { this.rooms.add(room); }
  leave(room) { this.rooms.delete(room); }
  id() { return this._id; }
}

class ProjectStats extends LiveComponent {
  static key = 'project-stats';
  static rootTag = 'section';
  static explicitActions = true;
  static actions = { incrementLocal: action() };
  static props = {
    projectId: prop('string').required().immutable(),
    title: prop('string').default(''),
    serverToken: prop('string').required().sensitive(),
  };
  static unmounts = 0;
  static disposals = 0;

  async mount(props = {}) {
    await super.mount({ localClicks: 0 });
    this.state.localClicks = 0;
  }

  incrementLocal() { this.state.localClicks++; }
  async unmount() { ProjectStats.unmounts++; }
  async destroy() { ProjectStats.disposals++; }
  async renderInner() {
    return `<strong data-title="${this.props.title}">${this.props.projectId}:${this.state.localClicks}</strong>`;
  }
}

class ProjectDashboard extends LiveComponent {
  static key = 'project-dashboard';
  static rootTag = 'main';
  static explicitActions = true;
  static actions = { rename: action(), toggleStats: action() };
  static props = {
    projectId: prop('string').required().immutable(),
    serverToken: prop('string').required().sensitive(),
  };

  async mount(props = {}) {
    await super.mount({ title: 'Alpha', showStats: true });
    this.state.title = 'Alpha';
    this.state.showStats = true;
  }

  rename(title) { this.state.title = String(title); }
  toggleStats() { this.state.showStats = !this.state.showStats; }

  async renderInner() {
    const stats = this.state.showStats
      ? await this.child('project-stats', {
          projectId: this.props.projectId,
          title: this.state.title,
          serverToken: this.protectedProps.serverToken,
        }, { key: `stats:${this.props.projectId}` })
      : '';
    return `<h1>${this.state.title}</h1>${stats}`;
  }
}

function app() {
  return {
    resolve(key) {
      if (key === 'config') {
        return {
          get(name) {
            if (name === 'live') return {
              secret: 'nested-runtime-test-secret-123456789',
              actions: { explicit: true },
              tree: { enabled: true, strictKeys: true },
              props: { unknown: 'error' },
            };
            if (name === 'app.env') return 'test';
            return undefined;
          },
        };
      }
      if (key === 'view') return null;
      if (key === 'logger') return { debug() {}, info() {}, warn() {}, error() {} };
      return null;
    },
  };
}

function decode(value) {
  return String(value).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function wires(html) {
  const output = [];
  const rx = /<(?:main|section|div)\b([^>]*\braw-live\b[^>]*)>/g;
  for (const match of html.matchAll(rx)) {
    const attrs = match[1];
    const get = (name) => {
      const value = attrs.match(new RegExp(`${name}="([^"]*)"`));
      return value ? decode(value[1]) : null;
    };
    output.push({
      name: get('raw-name'),
      cid: get('data-rn-cid'),
      treeId: get('data-rn-tree-id'),
      data: JSON.parse(get('raw-data')),
      checksum: get('raw-checksum'),
      snapshot: JSON.parse(get('raw-snapshot')),
      signature: get('raw-signature'),
    });
  }
  return output;
}

function response(connection) {
  return connection.sent.findLast(([event]) => event === 'live_response')?.[1];
}

async function act(runtime, connection, wire, actionName, params, operationId, childSnapshots = []) {
  connection.sent.length = 0;
  const ok = await runtime.handleLiveAction(connection, {
    ...wire,
    name: wire.name,
    cid: wire.cid,
    action: actionName,
    params,
    operationId,
    renderId: `render:${operationId}`,
    baseRevision: wire.snapshot.rev,
    treeId: wire.snapshot.treeId,
    treeGeneration: wire.snapshot.treeGeneration,
    componentRevision: wire.snapshot.componentRevision,
    propsRevision: wire.snapshot.propsRevision,
    childSnapshots,
  });
  assert.equal(ok, true);
  return response(connection);
}

test('nested runtime preserves child state, patches affected children, and disposes removed children exactly once', async () => {
  ProjectStats.unmounts = 0;
  ProjectStats.disposals = 0;
  const runtime = new LiveRuntime(app(), {
    secret: 'nested-runtime-test-secret-123456789',
    identityResolver: ({ connection }) => ({ userId: connection?.userId || null, tenantId: 'tenant-1' }),
  });
  runtime.register('project-dashboard', ProjectDashboard);
  runtime.register('project-stats', ProjectStats);

  const initialHtml = await runtime.renderComponent('project-dashboard', {
    projectId: 'project-7',
    serverToken: 'never-send-this-to-browser',
  }, { cid: 'dashboard:7', treeId: 'tree:dashboard:7' });
  const initialWires = wires(initialHtml);
  assert.equal(initialWires.length, 2);
  const root = initialWires.find((entry) => entry.name === 'project-dashboard');
  const child = initialWires.find((entry) => entry.name === 'project-stats');
  assert.equal(root.snapshot.v, 3);
  assert.equal(child.snapshot.parentId, root.cid);
  assert.equal(child.snapshot.treeId, root.snapshot.treeId);
  assert.equal(JSON.stringify(root.snapshot).includes('never-send-this-to-browser'), false);
  assert.equal(JSON.stringify(child.snapshot).includes('never-send-this-to-browser'), false);

  const connection = new FakeConnection('nested-connection');
  const childResponse = await act(runtime, connection, child, 'incrementLocal', [], 'op:child:increment');
  assert.equal(childResponse.componentId, child.cid);
  assert.equal(childResponse.data.localClicks, 1);
  assert.deepEqual(childResponse.childOperations, []);
  const latestChild = {
    name: childResponse.componentName,
    cid: childResponse.componentId,
    data: childResponse.data,
    checksum: childResponse.checksum,
    snapshot: childResponse.snapshot,
    signature: childResponse.signature,
  };

  const parentResponse = await act(
    runtime,
    connection,
    root,
    'rename',
    ['Beta'],
    'op:parent:rename',
    [{ snapshot: latestChild.snapshot, signature: latestChild.signature }],
  );
  assert.equal(parentResponse.data.title, 'Beta');
  assert.equal(parentResponse.treeId, 'tree:dashboard:7');
  assert.equal(parentResponse.childOperations.length, 1);
  const targeted = parentResponse.childOperations[0];
  assert.equal(targeted.type, 'replace');
  assert.equal(targeted.componentId, child.cid);
  assert.equal(targeted.data.localClicks, 1);
  assert.match(targeted.html, /data-title="Beta"/);
  assert.match(targeted.html, /project-7:1/);

  const parentAfterRename = {
    name: parentResponse.componentName,
    cid: parentResponse.componentId,
    data: parentResponse.data,
    checksum: parentResponse.checksum,
    snapshot: parentResponse.snapshot,
    signature: parentResponse.signature,
  };
  const childAfterRename = {
    snapshot: targeted.snapshot,
    signature: targeted.signature,
  };
  const removalResponse = await act(
    runtime,
    connection,
    parentAfterRename,
    'toggleStats',
    [],
    'op:parent:remove-child',
    [childAfterRename],
  );
  assert.equal(removalResponse.data.showStats, false);
  assert.equal(removalResponse.childOperations.length, 1);
  assert.equal(removalResponse.childOperations[0].type, 'remove');
  assert.equal(removalResponse.childOperations[0].componentId, child.cid);
  assert.equal(ProjectStats.unmounts, 1);
  assert.equal(ProjectStats.disposals, 1);
  assert.equal(runtime.treeRegistry.getNode(child.cid), null);

  await runtime.close();
  assert.equal(ProjectStats.unmounts, 1);
  assert.equal(ProjectStats.disposals, 1);
});
