'use strict';

import { assertPayloadBytes, boundedInteger } from '../shared/safe.js';

const OPS = new Set(['insert', 'prepend', 'append', 'update', 'move', 'remove', 'reset']);

export class LiveStreamController {
  constructor(options = {}) {
    this.graph = options.graph || null;
    this.ownership = options.ownership || null;
    this.lifecycle = options.lifecycle || null;
    this.diagnostics = options.diagnostics || null;
    this.maxOperations = boundedInteger(options.maxOperations, 1_000, 1, 100_000);
    this.maxHtmlBytes = boundedInteger(options.maxHtmlBytes, 2 * 1024 * 1024, 1, 64 * 1024 * 1024);
    this.streams = new Map();
  }

  register(name, root, options = {}) {
    const key = streamKey(options.componentId, name);
    const record = { name: String(name), componentId: options.componentId || null, root, keys: new Map(), sequence: 0 };
    this.streams.set(key, record);
    this.reindex(record);
    return record;
  }

  resolve(name, context = {}) {
    const key = streamKey(context.componentId, name);
    let record = this.streams.get(key);
    if (record?.root?.isConnected !== false) return record;
    const componentRoot = context.root || (context.componentId ? this.graph?.get?.(context.componentId)?.root : null) || globalThis.document;
    const selector = `[data-rn-live-stream="${escapeSelector(name)}"]`;
    const root = componentRoot?.matches?.(selector) ? componentRoot : componentRoot?.querySelector?.(selector);
    return root ? this.register(name, root, context) : null;
  }

  reindex(record) {
    record.keys.clear();
    record.root?.querySelectorAll?.('[data-rn-stream-key]')?.forEach?.((node) => {
      const key = node.getAttribute('data-rn-stream-key');
      if (key && !record.keys.has(key)) record.keys.set(key, node);
    });
    return record.keys.size;
  }

  async apply(message = {}, context = {}) {
    const name = String(message.stream || message.name || '').trim();
    const operations = Array.isArray(message.operations) ? message.operations : [message];
    if (!name) throw Object.assign(new Error('Stream name is required.'), { code: 'LIVE_STREAM_NAME_REQUIRED' });
    if (operations.length > this.maxOperations) throw Object.assign(new Error('Stream operation limit exceeded.'), { code: 'LIVE_STREAM_OPERATION_LIMIT' });
    assertPayloadBytes(operations, this.maxHtmlBytes, 'stream operations');
    const record = this.resolve(name, context);
    if (!record) throw Object.assign(new Error(`Stream root not found: ${name}`), { code: 'LIVE_STREAM_NOT_FOUND' });
    const sequence = Number(message.sequence);
    if (Number.isFinite(sequence) && sequence <= record.sequence) return { skipped: true, reason: 'stale-sequence', sequence, previous: record.sequence };
    const results = [];
    await this.lifecycle?.emit?.('stream:before', { name, componentId: record.componentId, count: operations.length });
    for (const operation of operations) results.push(this.applyOne(record, operation));
    if (Number.isFinite(sequence)) record.sequence = sequence;
    this.reindex(record);
    this.diagnostics?.inc?.('stream_operations_total', operations.length);
    await this.lifecycle?.emit?.('stream:after', { name, componentId: record.componentId, count: operations.length });
    return { ok: true, stream: name, results, sequence: record.sequence };
  }

  applyOne(record, operation) {
    const op = String(operation.op || operation.type || '').toLowerCase();
    if (!OPS.has(op)) throw Object.assign(new Error(`Unsupported stream operation: ${op}`), { code: 'LIVE_STREAM_OPERATION_INVALID' });
    const key = operation.key == null ? null : String(operation.key);
    if (op === 'reset') {
      record.root.innerHTML = String(operation.html || '');
      return { op, ok: true };
    }
    const existing = key ? record.keys.get(key) || record.root.querySelector?.(`[data-rn-stream-key="${escapeSelector(key)}"]`) : null;
    if (op === 'remove') { existing?.remove?.(); return { op, key, ok: !!existing }; }
    if (op === 'move') {
      if (!existing) return { op, key, ok: false };
      const before = operation.before == null ? null : record.keys.get(String(operation.before));
      const after = operation.after == null ? null : record.keys.get(String(operation.after));
      if (before) record.root.insertBefore(existing, before);
      else if (after) record.root.insertBefore(existing, after.nextSibling);
      else record.root.appendChild(existing);
      return { op, key, ok: true };
    }
    const node = parseOne(record.root, operation.html, key);
    if (!node) throw Object.assign(new Error('Stream HTML must produce one root element.'), { code: 'LIVE_STREAM_HTML_INVALID' });
    if (this.ownership?.canMutate?.(record.root, { actorRoot: record.root, actorOwner: 'live' }) === false) throw Object.assign(new Error('Stream root is not Live-owned.'), { code: 'LIVE_STREAM_OWNERSHIP_DENIED' });
    if (op === 'update') {
      if (existing) existing.replaceWith(node); else record.root.appendChild(node);
    } else if (op === 'prepend') record.root.insertBefore(node, record.root.firstChild);
    else if (op === 'append') record.root.appendChild(node);
    else {
      const before = operation.before == null ? null : record.keys.get(String(operation.before));
      if (before) record.root.insertBefore(node, before); else record.root.appendChild(node);
    }
    return { op, key, ok: true };
  }

  remove(name, componentId = null) { return this.streams.delete(streamKey(componentId, name)); }
  close() { this.streams.clear(); }
  snapshot() { return Array.from(this.streams.values(), (record) => ({ name: record.name, componentId: record.componentId, keys: record.keys.size, sequence: record.sequence, connected: record.root?.isConnected !== false })); }
}

function streamKey(componentId, name) { return `${componentId || 'global'}:${String(name)}`; }
function escapeSelector(value) { return globalThis.CSS?.escape ? CSS.escape(String(value)) : String(value).replace(/["\\]/g, '\\$&'); }
function parseOne(root, html, key) {
  const document = root.ownerDocument || globalThis.document;
  const template = document?.createElement?.('template');
  if (!template) return null;
  template.innerHTML = String(html || '').trim();
  const node = template.content?.firstElementChild || template.firstElementChild;
  if (!node) return null;
  if (key != null) node.setAttribute('data-rn-stream-key', key);
  return node;
}

export default LiveStreamController;
