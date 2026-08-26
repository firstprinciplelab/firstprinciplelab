'use strict';

import { createHash, randomUUID } from 'node:crypto';
import { cloneJson, isPlainObject, parseBytes } from '../security/payload.js';
import { stableStringify } from '../util/stableStringify.js';

const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ID_PATTERN = /^[A-Za-z0-9_.:@/-]{1,512}$/;
const KEY_PATTERN = /^[^\u0000-\u001f\u007f]{1,512}$/;

export const LIVE_TREE_NODE_STATUS = Object.freeze({
  MOUNTING: 'mounting',
  MOUNTED: 'mounted',
  RENDERING: 'rendering',
  ERROR: 'error',
  DISPOSING: 'disposing',
  DISPOSED: 'disposed',
});

export class LiveTreeError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = options.name || 'LiveTreeError';
    this.code = options.code || 'LIVE_TREE_ERROR';
    this.status = Number(options.status || 422);
    this.retryable = options.retryable === true;
    this.details = options.details || null;
  }
}

/**
 * Bounded server-side component tree registry.
 *
 * The registry stores serializable component projections and the latest
 * same-process instance. Signed snapshots remain the cross-request authority;
 * the instance is only an optimization and a deterministic disposal owner.
 */
export class LiveComponentTreeRegistry {
  constructor(options = {}) {
    this.maxTrees = boundedInteger(options.maxTrees, 10_000, 1, 1_000_000);
    this.maxNodesPerTree = boundedInteger(options.maxNodesPerTree, 1_024, 1, 100_000);
    this.maxChildrenPerComponent = boundedInteger(options.maxChildrenPerComponent, 256, 1, 10_000);
    this.maxDepth = boundedInteger(options.maxDepth, 32, 1, 256);
    this.maxSnapshotNodes = boundedInteger(options.maxSnapshotNodes, 512, 0, 10_000);
    this.maxSnapshotBytes = parseBytes(options.maxSnapshotBytes, 512 * 1024);
    this.ttlMs = boundedInteger(options.ttlMs, 30 * 60_000, 1_000, 7 * 24 * 60 * 60_000);
    this.strictKeys = options.strictKeys === true;
    this.logger = options.logger || console;
    this.metrics = options.metrics || null;
    this.clock = typeof options.clock === 'function' ? options.clock : Date.now;
    this.trees = new Map();
    this.nodes = new Map();
    this.pendingDisposals = new Set();
    this.closed = false;
    this.stats = {
      treesCreated: 0,
      treesDisposed: 0,
      nodesMounted: 0,
      nodesDisposed: 0,
      propUpdates: 0,
      duplicateKeys: 0,
      implicitRepeatedKeys: 0,
      staleRenders: 0,
      prunedTrees: 0,
    };
  }

  beginRender(input = {}) {
    this.assertOpen();
    this.prune();
    const rootSnapshot = isPlainObject(input.snapshot) ? input.snapshot : null;
    const snapshotTreeId = rootSnapshot?.treeId || rootSnapshot?.tree?.id || null;
    const treeId = normalizeId(input.treeId || snapshotTreeId || createId('tree'), 'tree ID');
    const identity = normalizeIdentity(input.identity);
    let tree = this.trees.get(treeId);
    const treeWasActive = !!tree;

    if (!tree) {
      this.ensureTreeCapacity();
      tree = createTreeRecord(treeId, identity, this.clock(), input.rootId || rootSnapshot?.rootId || null);
      this.trees.set(treeId, tree);
      tree.expiresAt = this.clock() + this.ttlMs;
      this.stats.treesCreated++;
      this.metrics?.inc?.('component_trees_created_total');
      this.metrics?.gauge?.('component_trees_active', this.trees.size);
    } else {
      assertTreeScope(tree, identity);
      tree.expiresAt = this.clock() + this.ttlMs;
      tree.updatedAt = this.clock();
    }

    const verifiedSnapshots = normalizeVerifiedSnapshots(input.childSnapshots, {
      maxNodes: this.maxSnapshotNodes,
      maxBytes: this.maxSnapshotBytes,
    });
    if (rootSnapshot?.v >= 3) verifiedSnapshots.set(String(rootSnapshot.cid || input.componentId || ''), {
      snapshot: rootSnapshot,
      signature: input.signature || null,
    });

    for (const record of verifiedSnapshots.values()) {
      this.adoptVerifiedSnapshot(record.snapshot, {
        signature: record.signature,
        identity,
        expectedTreeId: treeId,
        // A missing process may reconstruct a signed tree. Once a tree is
        // active, an unknown signed node is stale or removed and must not be
        // resurrected by a browser replay.
        allowNewNodes: !treeWasActive,
      });
    }

    return new LiveTreeRenderSession(this, tree, {
      ...input,
      identity,
      verifiedSnapshots,
    });
  }

  getTree(treeId) {
    return this.trees.get(String(treeId || '')) || null;
  }

  getNode(componentId, treeId = null) {
    const node = this.nodes.get(String(componentId || '')) || null;
    if (!node) return null;
    if (treeId != null && node.treeId !== String(treeId)) return null;
    return node;
  }

  find(componentId) { return this.getNode(componentId); }

  adoptVerifiedSnapshot(snapshot, options = {}) {
    if (!isPlainObject(snapshot) || Number(snapshot.v || 0) < 3) return null;
    const treeId = normalizeId(snapshot.treeId || snapshot.tree?.id, 'tree ID');
    if (options.expectedTreeId && treeId !== String(options.expectedTreeId)) {
      throw treeError('Verified child snapshot belongs to another component tree.', 'LIVE_TREE_SNAPSHOT_TREE_MISMATCH', 419);
    }
    const identity = normalizeIdentity(options.identity);
    let tree = this.trees.get(treeId);
    if (!tree) {
      this.ensureTreeCapacity();
      tree = createTreeRecord(treeId, identity, this.clock(), snapshot.rootId || null);
      this.trees.set(treeId, tree);
      this.stats.treesCreated++;
    } else assertTreeScope(tree, identity);

    const id = normalizeId(snapshot.cid, 'component ID');
    const parentId = nullableId(snapshot.parentId, 'parent component ID');
    const rootId = normalizeId(snapshot.rootId || (parentId ? tree.rootId : id), 'root component ID');
    const name = normalizeName(snapshot.component, 'component name');
    const key = normalizeKey(snapshot.componentKey || snapshot.key || (parentId ? `@${name}` : '@root'));
    const depth = requiredBoundedInteger(snapshot.depth, 'snapshot depth', 0, this.maxDepth);
    const generation = requiredBoundedInteger(snapshot.treeGeneration, 'tree generation', 1, Number.MAX_SAFE_INTEGER);
    const path = normalizePath(snapshot.treePath || snapshot.path || (parentId ? `/${name}[${key}]` : '/'));

    if (tree.rootId && tree.rootId !== rootId) {
      throw treeError('Verified component snapshot root identity conflicts with the active tree.', 'LIVE_TREE_SNAPSHOT_ROOT_MISMATCH', 419, {
        treeId,
        expectedRootId: tree.rootId,
        receivedRootId: rootId,
      });
    }

    let node = this.nodes.get(id);
    if (node) {
      if (
        node.treeId !== treeId
        || node.name !== name
        || node.parentId !== parentId
        || node.rootId !== rootId
        || node.key !== key
        || node.path !== path
        || node.depth !== depth
      ) {
        throw treeError('Verified component snapshot identity conflicts with the active tree.', 'LIVE_TREE_SNAPSHOT_IDENTITY_MISMATCH', 419);
      }
      const incomingComponentRevision = finiteInteger(snapshot.componentRevision, 0);
      const incomingRenderRevision = finiteInteger(snapshot.renderRevision, 0);
      if (node.componentRevision > incomingComponentRevision || node.renderRevision > incomingRenderRevision) {
        this.stats.staleRenders++;
        throw treeError('Verified component snapshot is older than the active server projection.', 'LIVE_TREE_SNAPSHOT_STALE', 409, {
          componentId: id,
          serverComponentRevision: node.componentRevision,
          snapshotComponentRevision: incomingComponentRevision,
          serverRenderRevision: node.renderRevision,
          snapshotRenderRevision: incomingRenderRevision,
        });
      }
      if (node.componentRevision === incomingComponentRevision && node.stateRevision && snapshot.stateRevision && node.stateRevision !== String(snapshot.stateRevision)) {
        throw treeError('Verified component snapshot state revision conflicts with the active server projection.', 'LIVE_TREE_SNAPSHOT_STATE_CONFLICT', 409, { componentId: id });
      }
    } else {
      if (options.allowNewNodes !== true && tree.nodes.size > 0) {
        this.stats.staleRenders++;
        throw treeError('Verified component snapshot targets a component that is no longer mounted.', 'LIVE_TREE_SNAPSHOT_TARGET_REMOVED', 409, {
          componentId: id,
          treeId,
          retryable: true,
        });
      }
      this.ensureNodeCapacity(tree);
      node = createNodeRecord({
        id,
        treeId,
        rootId,
        parentId,
        name,
        key,
        path,
        depth,
        rootTag: snapshot.rootTag || 'div',
        now: this.clock(),
      });
      tree.nodes.set(id, node);
      this.nodes.set(id, node);
      this.stats.nodesMounted++;
    }

    // A component snapshot may have been emitted before an unrelated branch
    // changed the global tree generation. Component identity and per-node
    // revisions decide staleness; never downgrade the active generation.
    node.generation = Math.max(node.generation, generation);
    node.componentRevision = finiteInteger(snapshot.componentRevision, node.componentRevision);
    node.propsRevision = nullableString(snapshot.propsRevision) || node.propsRevision;
    node.publicPropsRevision = nullableString(snapshot.publicPropsRevision) || node.publicPropsRevision;
    node.stateRevision = nullableString(snapshot.stateRevision) || node.stateRevision;
    node.renderRevision = finiteInteger(snapshot.renderRevision, node.renderRevision);
    node.props = mergeSnapshotProps(node.props, snapshot.props);
    node.publicProps = isPlainObject(snapshot.props) ? cloneJson(snapshot.props) : node.publicProps;
    node.state = snapshot.data == null ? node.state : cloneJson(snapshot.data);
    node.snapshot = cloneJson(snapshot);
    node.signature = options.signature || node.signature;
    node.rootTag = normalizeTag(snapshot.rootTag || node.rootTag);
    node.updatedAt = this.clock();
    node.expiresAt = node.updatedAt + this.ttlMs;
    node.status = LIVE_TREE_NODE_STATUS.MOUNTED;
    node.childIds = new Set(normalizeChildManifest(snapshot.children).map((child) => child.id));
    if (!tree.rootId) tree.rootId = rootId;
    tree.generation = Math.max(tree.generation, node.generation);
    tree.updatedAt = node.updatedAt;
    tree.expiresAt = node.expiresAt;
    return node;
  }

  async disposeNode(componentId, reason = 'component-removed', options = {}) {
    const node = this.nodes.get(String(componentId || ''));
    if (!node) return false;
    const tree = this.trees.get(node.treeId) || options.tree || null;
    const disposed = await this._disposeNodeRecord(node, tree, reason);
    if (
      disposed
      && tree
      && tree.nodes.size === 0
      && options.keepEmptyTree !== true
      && this.trees.get(tree.id) === tree
      && !tree.disposing
    ) {
      await this.disposeTree(tree.id, reason);
    }
    return disposed;
  }

  async _disposeNodeRecord(node, tree, reason) {
    if (!node || node.status === LIVE_TREE_NODE_STATUS.DISPOSED || node.status === LIVE_TREE_NODE_STATUS.DISPOSING) return false;
    node.status = LIVE_TREE_NODE_STATUS.DISPOSING;

    for (const childId of Array.from(node.childIds)) {
      const child = this.nodes.get(childId) || tree?.nodes?.get?.(childId) || null;
      if (child) await this._disposeNodeRecord(child, tree, reason);
    }

    const parent = this.nodes.get(node.parentId) || tree?.nodes?.get?.(node.parentId) || null;
    parent?.childIds?.delete?.(node.id);
    tree?.nodes?.delete?.(node.id);
    this.nodes.delete(node.id);

    // Detach first so reentrant teardown cannot dispose the same component
    // twice. User cleanup then runs without retaining the tree in admission
    // maps or blocking expired-tree capacity reclamation.
    const instance = node.instance;
    node.instance = null;
    node.status = LIVE_TREE_NODE_STATUS.DISPOSED;
    node.disposedAt = this.clock();
    node.disposeReason = String(reason || 'component-removed');

    if (instance) {
      const context = { reason, componentId: node.id, treeId: node.treeId, component: instance };
      try { await instance.unmount?.(context); } catch (error) { this.logger?.warn?.('[RawNode Live] component unmount failed:', error?.message || error); }
      try { await instance.dispose?.(context); }
      catch (error) {
        try { await instance.destroy?.(context); }
        catch (failure) { this.logger?.warn?.('[RawNode Live] component disposal failed:', failure?.message || error?.message || failure || error); }
      }
    }

    this.stats.nodesDisposed++;
    this.metrics?.inc?.('child_unmounts_total', 1, { component: metricLabel(node.name) });
    this.metrics?.gauge?.('components_active', this.nodes.size);
    return true;
  }

  async disposeTree(treeId, reason = 'tree-disposed') {
    const tree = this.trees.get(String(treeId || ''));
    if (!tree || tree.disposing) return false;
    tree.disposing = true;
    this.trees.delete(tree.id);
    this.metrics?.gauge?.('component_trees_active', this.trees.size);
    return await this._scheduleTreeDisposal(tree, reason);
  }

  _scheduleTreeDisposal(tree, reason) {
    const task = this._disposeTreeRecord(tree, reason)
      .catch((error) => {
        this.logger?.warn?.('[RawNode Live] component tree disposal failed:', error?.message || error);
        return false;
      })
      .finally(() => this.pendingDisposals.delete(task));
    this.pendingDisposals.add(task);
    return task;
  }

  async _disposeTreeRecord(tree, reason) {
    const ordered = Array.from(tree.nodes.values()).sort((left, right) => right.depth - left.depth);
    for (const node of ordered) await this._disposeNodeRecord(node, tree, reason);
    tree.nodes.clear();
    tree.disposed = true;
    tree.disposedAt = this.clock();
    tree.disposeReason = String(reason || 'tree-disposed');
    this.stats.treesDisposed++;
    this.metrics?.inc?.('component_trees_disposed_total');
    return true;
  }

  prune(now = this.clock()) {
    const expired = [];
    for (const tree of this.trees.values()) {
      if (tree.expiresAt <= now && !tree.disposing) expired.push(tree);
    }
    for (const tree of expired) {
      tree.disposing = true;
      this.trees.delete(tree.id);
      this.stats.prunedTrees++;
      this.metrics?.gauge?.('component_trees_active', this.trees.size);
      void this._scheduleTreeDisposal(tree, 'tree-expired');
    }
    return expired.length;
  }

  snapshot(options = {}) {
    const includeNodes = options.includeNodes === true;
    const maxTrees = boundedInteger(options.maxTrees, 256, 1, 10_000);
    const maxNodes = boundedInteger(options.maxNodes, 1_024, 1, 100_000);
    const trees = [];
    let nodeCount = 0;
    for (const tree of this.trees.values()) {
      if (trees.length >= maxTrees) break;
      const record = {
        id: tree.id,
        rootId: tree.rootId,
        generation: tree.generation,
        nodes: tree.nodes.size,
        createdAt: tree.createdAt,
        updatedAt: tree.updatedAt,
        expiresAt: tree.expiresAt,
      };
      if (includeNodes) {
        record.components = [];
        for (const node of tree.nodes.values()) {
          if (nodeCount++ >= maxNodes) break;
          record.components.push(publicNode(node));
        }
      }
      trees.push(record);
    }
    return Object.freeze({
      activeTrees: this.trees.size,
      activeNodes: this.nodes.size,
      limits: Object.freeze({
        maxTrees: this.maxTrees,
        maxNodesPerTree: this.maxNodesPerTree,
        maxChildrenPerComponent: this.maxChildrenPerComponent,
        maxDepth: this.maxDepth,
        maxSnapshotNodes: this.maxSnapshotNodes,
        maxSnapshotBytes: this.maxSnapshotBytes,
        ttlMs: this.ttlMs,
        strictKeys: this.strictKeys,
      }),
      stats: Object.freeze({ ...this.stats }),
      trees: Object.freeze(trees),
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const treeId of Array.from(this.trees.keys())) await this.disposeTree(treeId, 'registry-closed');
    if (this.pendingDisposals.size) await Promise.allSettled(Array.from(this.pendingDisposals));
  }

  assertOpen() {
    if (this.closed) throw treeError('Live component tree registry is closed.', 'LIVE_TREE_REGISTRY_CLOSED', 503);
  }

  ensureTreeCapacity() {
    if (this.trees.size < this.maxTrees) return;
    throw treeError('Live component tree capacity has been reached.', 'LIVE_TREE_CAPACITY', 503, {
      count: this.trees.size,
      max: this.maxTrees,
    });
  }

  ensureNodeCapacity(tree) {
    if (tree.nodes.size >= this.maxNodesPerTree) {
      throw treeError('Live component tree node limit exceeded.', 'LIVE_TREE_NODE_LIMIT', 413, {
        treeId: tree.id,
        count: tree.nodes.size,
        max: this.maxNodesPerTree,
      });
    }
  }
}

export class LiveTreeRenderSession {
  constructor(registry, tree, options = {}) {
    this.registry = registry;
    this.tree = tree;
    this.identity = options.identity || Object.freeze({ userHash: null, tenantId: null });
    this.verifiedSnapshots = options.verifiedSnapshots || new Map();
    this.targetName = normalizeName(options.componentName || options.name || options.snapshot?.component, 'component name');
    this.targetId = normalizeId(options.componentId || options.cid || options.snapshot?.cid || tree.rootId || createId('component'), 'component ID');
    this.targetSnapshot = options.snapshot || this.verifiedSnapshots.get(this.targetId)?.snapshot || null;
    this.targetSignature = options.signature || this.verifiedSnapshots.get(this.targetId)?.signature || null;
    this.baseGeneration = tree.generation;
    this.seenChildren = new Map();
    this.previousChildren = new Map();
    this.occurrences = new Map();
    this.rendered = new Set();
    this.operations = new Map();
    this.created = new Set();
    this.closed = false;
    this.structuralChanged = false;
    this.targetNode = null;
  }

  mountTarget(options = {}) {
    if (this.targetNode) return this.targetNode;
    let node = this.registry.getNode(this.targetId, this.tree.id);
    if (!node && this.targetSnapshot?.v >= 3) {
      node = this.registry.adoptVerifiedSnapshot(this.targetSnapshot, {
        signature: this.targetSignature,
        identity: this.identity,
        expectedTreeId: this.tree.id,
      });
    }
    if (!node) {
      this.registry.ensureNodeCapacity(this.tree);
      const parentId = nullableId(options.parentId || this.targetSnapshot?.parentId, 'parent component ID');
      const rootId = normalizeId(options.rootId || this.targetSnapshot?.rootId || (parentId ? this.tree.rootId : this.targetId), 'root component ID');
      node = createNodeRecord({
        id: this.targetId,
        treeId: this.tree.id,
        rootId,
        parentId,
        name: this.targetName,
        key: normalizeKey(options.key || this.targetSnapshot?.componentKey || (parentId ? `@${this.targetName}` : '@root')),
        path: normalizePath(options.path || this.targetSnapshot?.treePath || (parentId ? `/${this.targetName}` : '/')),
        depth: boundedInteger(options.depth ?? this.targetSnapshot?.depth, parentId ? 1 : 0, 0, this.registry.maxDepth),
        rootTag: options.rootTag || this.targetSnapshot?.rootTag || 'div',
        now: this.registry.clock(),
      });
      this.tree.nodes.set(node.id, node);
      this.registry.nodes.set(node.id, node);
      this.created.add(node.id);
      this.registry.stats.nodesMounted++;
      this.registry.metrics?.inc?.('child_mounts_total', 1, { component: metricLabel(node.name) });
    }
    assertTreeScope(this.tree, this.identity);
    this.targetNode = node;
    if (!this.tree.rootId) this.tree.rootId = node.rootId;
    this.beginNode(node);
    return node;
  }

  beginNode(node) {
    if (!node) throw treeError('Cannot render an unknown Live component node.', 'LIVE_TREE_NODE_REQUIRED');
    if (node.depth > this.registry.maxDepth) {
      throw treeError('Live component tree depth limit exceeded.', 'LIVE_TREE_DEPTH_LIMIT', 413, {
        componentId: node.id,
        depth: node.depth,
        max: this.registry.maxDepth,
      });
    }
    if (!this.previousChildren.has(node.id)) this.previousChildren.set(node.id, new Set(node.childIds));
    if (!this.seenChildren.has(node.id)) this.seenChildren.set(node.id, new Set());
    node.status = LIVE_TREE_NODE_STATUS.RENDERING;
    node.updatedAt = this.registry.clock();
    return node;
  }

  resolveChild(parent, name, propsResult, options = {}) {
    if (this.closed) throw treeError('Live tree render session is closed.', 'LIVE_TREE_RENDER_CLOSED', 409);
    if (!parent || parent.treeId !== this.tree.id) throw treeError('Live child parent does not belong to the active tree.', 'LIVE_TREE_PARENT_MISMATCH', 409);
    this.beginNode(parent);
    const componentName = normalizeName(name, 'component name');
    const childDepth = parent.depth + 1;
    if (childDepth > this.registry.maxDepth) {
      throw treeError('Live component tree depth limit exceeded.', 'LIVE_TREE_DEPTH_LIMIT', 413, {
        parentId: parent.id,
        depth: childDepth,
        max: this.registry.maxDepth,
      });
    }

    const occurrenceKey = `${parent.id}\u0000${componentName}`;
    const occurrence = (this.occurrences.get(occurrenceKey) || 0) + 1;
    this.occurrences.set(occurrenceKey, occurrence);
    const explicit = options.key != null && String(options.key).trim() !== '';
    let key = explicit ? normalizeKey(options.key) : `@${componentName}`;
    if (!explicit && occurrence > 1) {
      if (this.registry.strictKeys || options.strictKey === true) {
        this.registry.stats.duplicateKeys++;
        throw treeError(`Repeated Live child ${componentName} requires an explicit stable key.`, 'LIVE_CHILD_KEY_REQUIRED', 422, {
          parentId: parent.id,
          component: componentName,
          occurrence,
        });
      }
      key = `@${componentName}:${occurrence}`;
      this.registry.stats.implicitRepeatedKeys++;
      this.registry.logger?.warn?.(`[RawNode Live] Repeated child ${componentName} under ${parent.name} is using an implicit order key. Add { key: ... } before production.`);
    }

    const seen = this.seenChildren.get(parent.id);
    if (seen.size >= this.registry.maxChildrenPerComponent) {
      throw treeError('Live component child limit exceeded.', 'LIVE_TREE_CHILD_LIMIT', 413, {
        parentId: parent.id,
        max: this.registry.maxChildrenPerComponent,
      });
    }

    const id = normalizeId(options.componentId || options.cid || deterministicChildId(this.tree.id, parent.id, componentName, key), 'component ID');
    if (seen.has(id)) {
      this.registry.stats.duplicateKeys++;
      throw treeError(`Duplicate Live child key under ${parent.name}: ${key}`, 'LIVE_CHILD_KEY_DUPLICATE', 409, {
        parentId: parent.id,
        componentId: id,
        key,
      });
    }
    seen.add(id);

    let node = this.registry.getNode(id, this.tree.id);
    const verified = this.verifiedSnapshots.get(id);
    if (!node && verified?.snapshot) {
      node = this.registry.adoptVerifiedSnapshot(verified.snapshot, {
        signature: verified.signature,
        identity: this.identity,
        expectedTreeId: this.tree.id,
      });
    }
    let created = false;
    if (!node) {
      this.registry.ensureNodeCapacity(this.tree);
      node = createNodeRecord({
        id,
        treeId: this.tree.id,
        rootId: parent.rootId,
        parentId: parent.id,
        name: componentName,
        key,
        path: childPath(parent.path, componentName, key),
        depth: childDepth,
        rootTag: options.rootTag || 'div',
        now: this.registry.clock(),
      });
      this.tree.nodes.set(id, node);
      this.registry.nodes.set(id, node);
      this.created.add(id);
      this.registry.stats.nodesMounted++;
      this.registry.metrics?.inc?.('child_mounts_total', 1, { component: metricLabel(componentName) });
      created = true;
      this.structuralChanged = true;
    } else if (node.parentId !== parent.id || node.name !== componentName || node.key !== key) {
      throw treeError('Live child identity conflicts with the active component tree.', 'LIVE_CHILD_IDENTITY_CONFLICT', 409, {
        componentId: id,
        expectedParentId: parent.id,
        actualParentId: node.parentId,
        expectedName: componentName,
        actualName: node.name,
        expectedKey: key,
        actualKey: node.key,
      });
    }

    const previousPropsRevision = node.propsRevision;
    const previousProps = cloneJson(node.props || {});
    const previousPublicProps = cloneJson(node.publicProps || {});
    const previousProtectedProps = cloneJson(node.protectedProps || {});
    const previousSensitiveProps = Array.from(node.sensitiveProps || []);
    const propsChanged = previousPropsRevision != null && previousPropsRevision !== propsResult.revision;
    node.rootTag = normalizeTag(options.rootTag || node.rootTag || 'div');
    node.updatedAt = this.registry.clock();
    node.expiresAt = node.updatedAt + this.registry.ttlMs;
    parent.childIds.add(id);

    const relationship = {
      node,
      created,
      propsChanged,
      previousPropsRevision,
      previousProps,
      previousPublicProps,
      previousProtectedProps,
      previousSensitiveProps,
      canReuseHtml: !created && !propsChanged && options.refresh !== true && typeof node.html === 'string' && node.html.length > 0,
      snapshot: verified?.snapshot || node.snapshot || null,
      signature: verified?.signature || node.signature || null,
      committed: false,
    };
    if (options.deferProps !== true) this.commitChildProps(relationship, propsResult);
    return relationship;
  }

  commitChildProps(relationship, propsResult) {
    if (!relationship?.node || relationship.committed) return relationship;
    const node = relationship.node;
    node.props = cloneJson(propsResult.props);
    node.publicProps = cloneJson(propsResult.publicProps);
    node.protectedProps = cloneJson(propsResult.protectedProps);
    node.propsRevision = propsResult.revision;
    node.publicPropsRevision = propsResult.publicRevision;
    node.sensitiveProps = Array.from(propsResult.sensitive || []);
    relationship.committed = true;
    if (relationship.propsChanged) {
      this.registry.stats.propUpdates++;
      this.registry.metrics?.inc?.('prop_updates_total', 1, { component: metricLabel(node.name) });
    }
    return relationship;
  }

  markRendered(node, result = {}, options = {}) {
    if (!node) return null;
    this.rendered.add(node.id);
    node.instance = result.instance || node.instance;
    if (options.finalizeOnly !== true) {
      node.state = cloneJson(result.state ?? node.state ?? null);
      node.rootTag = normalizeTag(result.rootTag || node.rootTag || 'div');
      node.componentRevision = Math.max(0, finiteInteger(result.componentRevision, node.componentRevision + 1));
      node.stateRevision = nullableString(result.stateRevision) || revisionOf(node.state);
      node.renderRevision = Math.max(0, finiteInteger(result.renderRevision, node.renderRevision + 1));
      node.generation = this.structuralChanged ? this.baseGeneration + 1 : this.tree.generation;
    }
    node.html = typeof result.html === 'string' ? result.html : node.html;
    node.snapshot = result.snapshot ? cloneJson(result.snapshot) : node.snapshot;
    node.signature = result.signature || node.signature;
    node.checksum = result.checksum || node.checksum;
    node.status = LIVE_TREE_NODE_STATUS.MOUNTED;
    node.updatedAt = this.registry.clock();
    node.expiresAt = node.updatedAt + this.registry.ttlMs;
    this.tree.updatedAt = node.updatedAt;
    this.tree.expiresAt = node.expiresAt;

    if (node.id !== this.targetNode?.id && options.targeted === true) {
      this.operations.set(node.id, Object.freeze({
        type: 'replace',
        treeId: node.treeId,
        treeGeneration: this.structuralChanged ? Math.max(this.tree.generation, this.baseGeneration + 1) : this.tree.generation,
        componentId: node.id,
        componentName: node.name,
        componentKey: node.key,
        parentId: node.parentId,
        revision: node.componentRevision,
        propsRevision: node.propsRevision,
        stateRevision: node.stateRevision,
        renderRevision: node.renderRevision,
        html: node.html,
        data: cloneJson(node.state),
        snapshot: cloneJson(node.snapshot),
        signature: node.signature,
        checksum: node.checksum,
      }));
    }
    return node;
  }

  reuseChild(node) {
    this.rendered.add(node.id);
    node.status = LIVE_TREE_NODE_STATUS.MOUNTED;
    node.updatedAt = this.registry.clock();
    node.expiresAt = node.updatedAt + this.registry.ttlMs;
    return node.html || childPlaceholder(node);
  }

  async abort(reason = 'render-aborted') {
    if (this.closed) return false;
    this.closed = true;
    for (const [parentId, previous] of this.previousChildren.entries()) {
      const parent = this.registry.getNode(parentId, this.tree.id);
      if (parent) parent.childIds = new Set(previous);
    }
    const created = Array.from(this.created)
      .map((id) => this.registry.getNode(id, this.tree.id))
      .filter(Boolean)
      .sort((left, right) => right.depth - left.depth);
    for (const node of created) await this.registry.disposeNode(node.id, reason, { keepEmptyTree: true });
    for (const node of this.tree.nodes.values()) {
      if (node.status === LIVE_TREE_NODE_STATUS.RENDERING) node.status = LIVE_TREE_NODE_STATUS.MOUNTED;
    }
    if (this.tree.nodes.size === 0) await this.registry.disposeTree(this.tree.id, reason);
    return true;
  }

  async complete() {
    if (this.closed) return this.result();
    this.closed = true;
    const removals = [];
    for (const [parentId, previous] of this.previousChildren.entries()) {
      const next = this.seenChildren.get(parentId) || new Set();
      const parent = this.registry.getNode(parentId, this.tree.id);
      if (parent) parent.childIds = new Set(next);
      for (const childId of previous) {
        if (next.has(childId)) continue;
        const child = this.registry.getNode(childId, this.tree.id);
        if (!child) continue;
        collectRemovalOperations(this.registry, child, removals);
        this.structuralChanged = true;
      }
    }

    for (const operation of removals.sort((left, right) => right.depth - left.depth)) {
      this.operations.delete(operation.componentId);
      this.operations.set(operation.componentId, Object.freeze({
        type: 'remove',
        treeId: operation.treeId,
        componentId: operation.componentId,
        componentName: operation.componentName,
        componentKey: operation.componentKey,
        parentId: operation.parentId,
        depth: operation.depth,
      }));
      await this.registry.disposeNode(operation.componentId, 'parent-render-removed-child', { keepEmptyTree: true });
    }

    if (this.structuralChanged) {
      this.tree.generation++;
      for (const node of this.tree.nodes.values()) node.generation = this.tree.generation;
    }
    this.tree.updatedAt = this.registry.clock();
    this.tree.expiresAt = this.tree.updatedAt + this.registry.ttlMs;
    return this.result();
  }

  result() {
    const operations = Array.from(this.operations.values()).sort(compareOperations);
    return Object.freeze({
      treeId: this.tree.id,
      rootId: this.tree.rootId,
      treeGeneration: this.structuralChanged ? Math.max(this.tree.generation, this.baseGeneration + 1) : this.tree.generation,
      componentId: this.targetNode?.id || this.targetId,
      childOperations: Object.freeze(operations),
      manifest: Object.freeze(treeManifest(this.tree, this.registry.maxSnapshotNodes)),
    });
  }
}

function createTreeRecord(id, identity, now, rootId = null) {
  return {
    id,
    rootId: rootId ? String(rootId) : null,
    generation: 1,
    userHash: identity.userHash,
    tenantId: identity.tenantId,
    nodes: new Map(),
    createdAt: now,
    updatedAt: now,
    expiresAt: now,
    disposing: false,
  };
}

function createNodeRecord({ id, treeId, rootId, parentId, name, key, path, depth, rootTag, now }) {
  return {
    id,
    treeId,
    rootId,
    parentId,
    name,
    key,
    path,
    depth,
    rootTag: normalizeTag(rootTag || 'div'),
    generation: 1,
    componentRevision: 0,
    propsRevision: null,
    publicPropsRevision: null,
    stateRevision: null,
    renderRevision: 0,
    childIds: new Set(),
    props: Object.create(null),
    publicProps: Object.create(null),
    protectedProps: Object.create(null),
    sensitiveProps: [],
    state: null,
    html: null,
    checksum: null,
    snapshot: null,
    signature: null,
    instance: null,
    status: LIVE_TREE_NODE_STATUS.MOUNTING,
    createdAt: now,
    updatedAt: now,
    expiresAt: now,
    disposedAt: null,
    disposeReason: null,
  };
}

function normalizeVerifiedSnapshots(value, limits) {
  const output = new Map();
  if (value == null) return output;
  const input = Array.isArray(value) ? value : [];
  if (input.length > limits.maxNodes) {
    throw treeError('Live child snapshot count exceeds the configured limit.', 'LIVE_TREE_SNAPSHOT_NODE_LIMIT', 413, {
      count: input.length,
      max: limits.maxNodes,
    });
  }
  let bytes = 0;
  for (const entry of input) {
    if (!isPlainObject(entry) || !isPlainObject(entry.snapshot) || typeof entry.signature !== 'string') {
      throw treeError('Live child snapshot bundle is invalid.', 'LIVE_TREE_SNAPSHOT_BUNDLE_INVALID', 422);
    }
    bytes += Buffer.byteLength(stableStringify(entry), 'utf8');
    if (bytes > limits.maxBytes) {
      throw treeError('Live child snapshot bundle exceeds the configured byte limit.', 'LIVE_TREE_SNAPSHOT_BYTES_LIMIT', 413, {
        bytes,
        max: limits.maxBytes,
      });
    }
    const id = normalizeId(entry.snapshot.cid, 'component ID');
    if (output.has(id)) throw treeError(`Duplicate child snapshot for component ${id}.`, 'LIVE_TREE_SNAPSHOT_DUPLICATE', 409);
    output.set(id, { snapshot: cloneJson(entry.snapshot), signature: String(entry.signature) });
  }
  return output;
}

function normalizeChildManifest(value) {
  if (!Array.isArray(value)) return [];
  const output = [];
  for (const entry of value) {
    if (!isPlainObject(entry) || !entry.id) continue;
    output.push({
      id: normalizeId(entry.id, 'child component ID'),
      name: entry.name ? normalizeName(entry.name, 'component name') : null,
      key: entry.key ? normalizeKey(entry.key) : null,
      propsRevision: nullableString(entry.propsRevision),
      componentRevision: finiteInteger(entry.componentRevision, 0),
    });
  }
  return output;
}

function treeManifest(tree, maxNodes) {
  const nodes = [];
  for (const node of tree.nodes.values()) {
    if (nodes.length >= maxNodes) break;
    nodes.push(publicNode(node));
  }
  return {
    id: tree.id,
    rootId: tree.rootId,
    generation: tree.generation,
    nodes,
  };
}

function publicNode(node) {
  return Object.freeze({
    id: node.id,
    treeId: node.treeId,
    rootId: node.rootId,
    parentId: node.parentId,
    name: node.name,
    key: node.key,
    path: node.path,
    depth: node.depth,
    generation: node.generation,
    componentRevision: node.componentRevision,
    propsRevision: node.propsRevision,
    publicPropsRevision: node.publicPropsRevision,
    stateRevision: node.stateRevision,
    renderRevision: node.renderRevision,
    rootTag: node.rootTag,
    childIds: Array.from(node.childIds),
    status: node.status,
  });
}

function collectRemovalOperations(registry, node, output) {
  for (const childId of node.childIds) {
    const child = registry.getNode(childId, node.treeId);
    if (child) collectRemovalOperations(registry, child, output);
  }
  output.push({
    type: 'remove',
    treeId: node.treeId,
    componentId: node.id,
    componentName: node.name,
    componentKey: node.key,
    parentId: node.parentId,
    depth: node.depth,
  });
}

function childPlaceholder(node) {
  const attrs = {
    'raw-live': '',
    'raw-name': node.name,
    'data-rn-cid': node.id,
    'data-rn-tree-id': node.treeId,
    'data-rn-root-id': node.rootId,
    'data-rn-parent-id': node.parentId,
    'data-rn-component-key': node.key,
    'data-rn-tree-path': node.path,
    'data-rn-tree-generation': node.generation,
    'data-rn-live-placeholder': 'true',
  };
  const text = Object.entries(attrs)
    .filter(([, value]) => value != null)
    .map(([key, value]) => value === '' ? ` ${key}` : ` ${key}="${escapeAttr(value)}"`)
    .join('');
  return `<${node.rootTag}${text}></${node.rootTag}>`;
}

function mergeSnapshotProps(existing, publicProps) {
  if (!isPlainObject(publicProps)) return existing || Object.create(null);
  return { ...(isPlainObject(existing) ? existing : {}), ...cloneJson(publicProps) };
}

function normalizeIdentity(value) {
  return Object.freeze({
    userHash: value?.userHash == null ? null : String(value.userHash),
    tenantId: value?.tenantId == null ? null : String(value.tenantId),
  });
}

function assertTreeScope(tree, identity) {
  if (tree.userHash != null && tree.userHash !== identity.userHash) throw treeError('Live component tree user scope mismatch.', 'LIVE_TREE_USER_MISMATCH', 403);
  if (tree.tenantId != null && tree.tenantId !== identity.tenantId) throw treeError('Live component tree tenant scope mismatch.', 'LIVE_TREE_TENANT_MISMATCH', 403);
  if (tree.userHash == null && identity.userHash != null) tree.userHash = identity.userHash;
  if (tree.tenantId == null && identity.tenantId != null) tree.tenantId = identity.tenantId;
}

function deterministicChildId(treeId, parentId, name, key) {
  const hash = createHash('sha256').update(`${treeId}\u0000${parentId}\u0000${name}\u0000${key}`).digest('base64url').slice(0, 32);
  return `component:${hash}`;
}

function createId(prefix) {
  try { return `${prefix}:${randomUUID()}`; }
  catch { return `${prefix}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2)}`; }
}

function childPath(parentPath, name, key) {
  const base = parentPath === '/' ? '' : String(parentPath || '').replace(/\/+$/, '');
  return normalizePath(`${base}/${encodeURIComponent(name)}[${encodeURIComponent(key)}]`);
}

function normalizeId(value, label) {
  const id = String(value || '').trim();
  if (!ID_PATTERN.test(id) || BLOCKED_KEYS.has(id)) throw treeError(`Invalid Live ${label}: ${id || '(empty)'}`, 'LIVE_TREE_ID_INVALID', 422);
  return id;
}

function nullableId(value, label) {
  if (value == null || value === '') return null;
  return normalizeId(value, label);
}

function normalizeName(value, label) {
  const name = String(value || '').trim();
  if (!name || name.length > 512 || BLOCKED_KEYS.has(name) || /[\u0000-\u001f\u007f]/.test(name)) {
    throw treeError(`Invalid Live ${label}: ${name || '(empty)'}`, 'LIVE_TREE_NAME_INVALID', 422);
  }
  return name;
}

function normalizeKey(value) {
  const key = String(value || '').trim();
  if (!KEY_PATTERN.test(key) || BLOCKED_KEYS.has(key)) throw treeError(`Invalid Live component key: ${key || '(empty)'}`, 'LIVE_CHILD_KEY_INVALID', 422);
  return key;
}

function normalizePath(value) {
  const path = String(value || '/');
  if (!path.startsWith('/') || path.length > 4_096 || /[\u0000-\u001f\u007f]/.test(path)) throw treeError('Invalid Live component tree path.', 'LIVE_TREE_PATH_INVALID', 422);
  return path;
}

function normalizeTag(value) {
  const tag = String(value || 'div').trim().toLowerCase();
  return /^[a-z][a-z0-9-]{0,63}$/.test(tag) ? tag : 'div';
}

function compareOperations(left, right) {
  if (left.type === 'remove' && right.type !== 'remove') return 1;
  if (right.type === 'remove' && left.type !== 'remove') return -1;
  return Number(left.depth || 0) - Number(right.depth || 0);
}

function revisionOf(value) {
  return createHash('sha256').update(stableStringify(value ?? null)).digest('base64url').slice(0, 32);
}

function metricLabel(value) {
  return String(value || 'unknown').replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 96);
}

function nullableString(value) { return value == null ? null : String(value); }
function finiteInteger(value, fallback = 0) { const number = Number(value); return Number.isSafeInteger(number) && number >= 0 ? number : fallback; }
function requiredBoundedInteger(value, label, min, max) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) {
    throw treeError(`Invalid Live ${label}.`, 'LIVE_TREE_SNAPSHOT_STRUCTURE_INVALID', 419, {
      field: String(label),
      received: value ?? null,
      min,
      max,
    });
  }
  return number;
}

function boundedInteger(value, fallback, min, max) { const number = Number(value); return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback; }
function escapeAttr(value) { return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function treeError(message, code, status = 422, details = null) { return new LiveTreeError(message, { code, status, details }); }

export default LiveComponentTreeRegistry;
