'use strict';

import { boundedInteger, estimateBytes, withTimeout } from '../shared/safe.js';

export class LivePatchPipeline {
  constructor(options = {}) {
    this.graph = options.graph;
    this.ownership = options.ownership;
    this.domState = options.domState;
    this.morph = options.morph;
    this.transitions = options.transitions || null;
    this.lifecycle = options.lifecycle || null;
    this.diagnostics = options.diagnostics || null;
    this.maxHtmlBytes = Number(options.maxHtmlBytes) || 2 * 1024 * 1024;
    this.timeoutMs = boundedInteger(options.timeoutMs, 15_000, 0, 120_000);
    this.queues = new Map();
    this.lastSequence = new Map();
    this.closed = false;
  }

  apply(input = {}) {
    if (this.closed) return Promise.reject(Object.assign(new Error('Patch pipeline is closed.'), { code: 'LIVE_PATCH_PIPELINE_CLOSED' }));
    const record = this.resolveRecord(input);
    if (!record) return Promise.reject(Object.assign(new Error('Live component is not registered.'), { code: 'LIVE_PATCH_COMPONENT_UNKNOWN' }));
    const previous = this.queues.get(record.id) || Promise.resolve();
    const work = previous.catch(() => {}).then(() => this._apply(record, input));
    this.queues.set(record.id, work.finally(() => { if (this.queues.get(record.id) === work) this.queues.delete(record.id); }));
    return work;
  }

  resolveRecord(input) {
    if (input.componentId) return this.graph?.get?.(String(input.componentId));
    if (input.root) return this.graph?.resolve?.(input.root);
    return null;
  }

  async _apply(record, input) {
    const html = String(input.html ?? '');
    const bytes = estimateBytes(html);
    if (!html.trim() && input.allowEmpty !== true) {
      this.diagnostics?.inc?.('patch_empty_skipped_total');
      await this.lifecycle?.emit?.('patch:skipped', {
        componentId: record.id,
        reason: 'empty-html',
        status: input.status || null,
      }, { clone: false });
      return {
        skipped: true,
        reason: 'empty-html',
        componentId: record.id,
        root: record.root,
        revision: record.revision,
        bytes,
      };
    }
    if (bytes > (input.maxHtmlBytes || this.maxHtmlBytes)) throw Object.assign(new Error('Live patch exceeds HTML limit.'), { code: 'LIVE_PATCH_HTML_LIMIT', details: { bytes } });
    const sequence = finite(input.sequence ?? input.responseSequence);
    const previousSequence = this.lastSequence.get(record.id);
    if (sequence != null && previousSequence != null && sequence <= previousSequence && input.allowStale !== true) {
      this.diagnostics?.inc?.('patch_stale_total');
      return { skipped: true, reason: 'stale-sequence', componentId: record.id, sequence, previousSequence };
    }
    const baseRevision = finite(input.baseRevision);
    if (baseRevision != null && record.revision != null && baseRevision !== Number(record.revision) && input.allowRevisionMismatch !== true) {
      throw Object.assign(new Error('Live patch base revision does not match the component revision.'), {
        code: 'LIVE_PATCH_REVISION_CONFLICT',
        details: { componentId: record.id, expected: record.revision, received: baseRevision },
      });
    }

    return await withTimeout(async (signal) => {
      const started = now();
      const oldRoot = record.root;
      const state = this.domState?.capture?.(oldRoot) || null;
      await this.lifecycle?.emit?.('patch:before', { componentId: record.id, revision: record.revision, sequence, bytes }, { clone: false });
      await this.transitions?.leave?.(oldRoot, { signal }).catch(() => false);
      const result = await this.morph.patch(oldRoot, html, {
        signal,
        actorRoot: oldRoot,
        componentId: record.id,
        reactiveContext: input.reactiveContext || {},
        resolveRoot: () => {
          if (oldRoot.isConnected !== false) return oldRoot;
          return oldRoot.ownerDocument?.querySelector?.(`[data-rn-cid="${escapeSelector(record.id)}"]`) || oldRoot;
        },
      });
      const nextRoot = result.root || oldRoot;
      record.root = nextRoot;
      record.generation++;
      record.updatedAt = Date.now();
      const revision = finite(input.revision ?? input.snapshot?.rev ?? input.data?.rev);
      if (revision != null) this.graph.setRevision(record.id, revision);
      if (sequence != null) this.lastSequence.set(record.id, sequence);
      this.ownership?.scan?.(nextRoot);
      this.graph?.scan?.(nextRoot);
      this.domState?.restore?.(nextRoot, state);
      await this.transitions?.enter?.(nextRoot, { signal }).catch(() => false);
      const durationMs = now() - started;
      this.diagnostics?.inc?.('patch_total');
      this.diagnostics?.time?.('patch_duration_ms', durationMs);
      this.diagnostics?.gauge?.('patch_last_bytes', bytes);
      await this.lifecycle?.emit?.('patch:after', { componentId: record.id, revision: record.revision, sequence, durationMs, bytes }, { clone: false });
      return { ...result, componentId: record.id, revision: record.revision, sequence, durationMs, bytes };
    }, input.timeoutMs ?? this.timeoutMs, { signal: input.signal, code: 'LIVE_PATCH_TIMEOUT', message: 'Live DOM patch timed out.' });
  }

  async flush() { await Promise.allSettled(Array.from(this.queues.values())); }

  close() { this.closed = true; this.queues.clear(); this.lastSequence.clear(); }
}

function finite(value) { const number = Number(value); return Number.isFinite(number) ? number : null; }
function now() { return globalThis.performance?.now?.() ?? Date.now(); }
function escapeSelector(value) { return globalThis.CSS?.escape ? CSS.escape(String(value)) : String(value).replace(/["\\]/g, '\\$&'); }

export default LivePatchPipeline;
