'use strict';

import { LiveComponentScope } from '../runtime/LiveComponentScope.js';
import { readComponentId, readKey } from './LiveOwnershipRegistry.js';

const COMPONENT_SELECTOR = '[raw-live], [data-rn-live-component], [data-rn-component-id]';

export class LiveComponentGraph {
  constructor(options = {}) {
    this.ownership = options.ownership || null;
    this.lifecycle = options.lifecycle || null;
    this.nodes = new Map();
    this.byRoot = new WeakMap();
    this.rootScope = options.rootScope || new LiveComponentScope({ id: 'live-browser-root' });
    this.closed = false;
  }

  scan(root = globalThis.document) {
    if (!root || this.closed) return [];
    const elements = [];
    if (root.nodeType === 1 && root.matches?.(COMPONENT_SELECTOR)) elements.push(root);
    root.querySelectorAll?.(COMPONENT_SELECTOR)?.forEach?.((element) => elements.push(element));
    return elements.map((element) => this.adopt(element)).filter(Boolean);
  }

  adopt(root, options = {}) {
    if (!root || root.nodeType !== 1) return null;
    let id = options.id || readComponentId(root);
    if (!id) {
      id = `component:${Math.random().toString(36).slice(2, 12)}`;
      try { root.setAttribute('data-rn-cid', id); } catch {}
    }
    const existing = this.nodes.get(id);
    if (existing) {
      existing.root = root;
      existing.key = readKey(root);
      existing.revision = readRevision(root, existing.revision);
      existing.generation++;
      this.byRoot.set(root, existing);
      this._linkParent(existing);
      return existing;
    }
    const scope = this.rootScope.child({ id: `scope:${id}`, componentId: id });
    const record = {
      id,
      name: root.getAttribute?.('raw-name') || root.getAttribute?.('data-rn-component') || null,
      key: readKey(root),
      root,
      parentId: null,
      children: new Set(),
      revision: readRevision(root, null),
      generation: 1,
      pending: new Set(),
      scope,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.nodes.set(id, record);
    this.byRoot.set(root, record);
    this.ownership?.inspect?.(root);
    this._linkParent(record);
    void this.lifecycle?.emit?.('component:adopted', { componentId: id, name: record.name });
    return record;
  }

  _linkParent(record) {
    const parentRoot = record.root?.parentElement?.closest?.(COMPONENT_SELECTOR);
    const parentId = parentRoot ? readComponentId(parentRoot) : null;
    if (record.parentId && record.parentId !== parentId) this.nodes.get(record.parentId)?.children?.delete?.(record.id);
    record.parentId = parentId && parentId !== record.id ? parentId : null;
    if (record.parentId) {
      const parent = this.nodes.get(record.parentId) || this.adopt(parentRoot);
      parent?.children?.add?.(record.id);
    }
  }

  get(idOrRoot) {
    if (typeof idOrRoot === 'string') return this.nodes.get(idOrRoot) || null;
    return this.byRoot.get(idOrRoot) || null;
  }

  resolve(node) {
    if (!node) return null;
    const root = node.nodeType === 1 && node.matches?.(COMPONENT_SELECTOR) ? node : node.closest?.(COMPONENT_SELECTOR);
    return root ? (this.byRoot.get(root) || this.adopt(root)) : null;
  }

  setRevision(id, revision) {
    const record = this.nodes.get(String(id));
    if (!record) return false;
    record.revision = revision;
    record.updatedAt = Date.now();
    try { record.root?.setAttribute?.('data-rn-revision', String(revision)); } catch {}
    return true;
  }

  addPending(id, operationId) { const record = this.nodes.get(String(id)); if (!record) return false; record.pending.add(String(operationId)); return true; }
  settlePending(id, operationId) { const record = this.nodes.get(String(id)); if (!record) return false; return record.pending.delete(String(operationId)); }

  async remove(idOrRoot, reason = 'component-removed') {
    const record = this.get(idOrRoot);
    if (!record) return false;
    for (const childId of Array.from(record.children)) await this.remove(childId, reason);
    this.nodes.get(record.parentId)?.children?.delete?.(record.id);
    this.nodes.delete(record.id);
    this.ownership?.forget?.(record.root);
    await record.scope.close(reason).catch(() => {});
    void this.lifecycle?.emit?.('component:removed', { componentId: record.id, reason });
    return true;
  }

  prune() {
    const removed = [];
    for (const record of this.nodes.values()) {
      if (record.root?.isConnected === false) removed.push(record.id);
    }
    for (const id of removed) void this.remove(id, 'dom-detached');
    return removed.length;
  }

  snapshot() {
    return Array.from(this.nodes.values(), (record) => ({
      id: record.id,
      name: record.name,
      key: record.key,
      parentId: record.parentId,
      children: Array.from(record.children),
      revision: record.revision,
      generation: record.generation,
      pending: Array.from(record.pending),
      connected: record.root?.isConnected !== false,
      scope: record.scope.snapshot(),
    }));
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    for (const id of Array.from(this.nodes.keys())) await this.remove(id, 'graph-closed');
    await this.rootScope.close('graph-closed').catch(() => {});
  }
}

function readRevision(root, fallback = null) {
  const raw = root?.getAttribute?.('data-rn-revision') || root?.getAttribute?.('raw-revision');
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

export default LiveComponentGraph;
