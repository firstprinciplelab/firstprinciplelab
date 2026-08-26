'use strict';

import { setImmediate as yieldImmediate } from 'node:timers/promises';
import { CodeHighlighterWorkerPool } from './CodeHighlighterWorkerPool.js';

export class CodeHighlighterServerRenderer {
  constructor(options = {}) {
    this.manager = options.manager;
    if (!this.manager) throw new TypeError('CodeHighlighterServerRenderer requires a manager.');
    this.chunkBytes = Math.max(1_024, Number(options.chunkBytes) || 64 * 1024);
    this.workerThresholdBytes = Math.max(0, Number(options.workerThresholdBytes ?? options.thresholdBytes ?? 32 * 1024));
    this.workerEnabled = options.workers !== false && this.manager.config?.worker?.enabled !== false;
    this.workerFailurePolicy = options.workerFailurePolicy || 'text';
    this.pool = options.pool || null;
    this.poolOptions = {
      size: options.workerCount,
      maxQueued: options.maxQueued || this.manager.config?.worker?.maxQueued,
      timeoutMs: options.timeoutMs || this.manager.config?.worker?.timeoutMs,
      maxSourceBytes: this.manager.config?.limits?.maxSourceBytes,
      config: this.manager.config,
    };
    this.closed = false;
  }

  render(source, options = {}) { return this.manager.renderCodeBlock(source, options); }

  async renderAsync(source, options = {}) {
    if (this.closed) throw Object.assign(new Error('Code-highlighter server renderer is closed.'), { code: 'CODE_HIGHLIGHTER_SERVER_RENDERER_CLOSED' });
    const text = String(source ?? '');
    const useWorker = options.worker !== false
      && this.workerEnabled
      && Buffer.byteLength(text, 'utf8') >= (options.workerThresholdBytes ?? this.workerThresholdBytes);
    if (!useWorker) {
      await yieldImmediate();
      return await this.manager.renderCodeBlockAsync(text, options);
    }

    try {
      const result = await this.workerPool().highlight(text, { ...options, signal: options.signal });
      return await this.manager.composeCodeBlockAsync(text, options, result);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      const policy = options.workerFailurePolicy || this.workerFailurePolicy;
      if (policy === 'throw') throw error;
      if (policy === 'sync') {
        await yieldImmediate();
        return await this.manager.renderCodeBlockAsync(text, options);
      }
      return await this.manager.renderCodeBlockAsync(text, {
        ...options,
        language: 'text',
        ssrSignature: options.ssrSignature,
      });
    }
  }

  async *stream(source, options = {}) {
    const html = await this.renderAsync(source, options);
    let index = 0;
    while (index < html.length) {
      let end = Math.min(html.length, index + this.chunkBytes);
      if (end < html.length) {
        const safe = html.lastIndexOf('>', end);
        if (safe > index) end = safe + 1;
      }
      yield html.slice(index, end);
      index = end;
      if (index < html.length) await yieldImmediate();
    }
  }

  workerPool() {
    if (!this.pool) this.pool = new CodeHighlighterWorkerPool(this.poolOptions);
    return this.pool;
  }

  snapshot() {
    return Object.freeze({
      closed: this.closed,
      workerEnabled: this.workerEnabled,
      workerThresholdBytes: this.workerThresholdBytes,
      chunkBytes: this.chunkBytes,
      workerFailurePolicy: this.workerFailurePolicy,
      pool: this.pool?.snapshot?.() || null,
    });
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    await this.pool?.close?.();
    this.pool = null;
  }

  async [Symbol.asyncDispose]() { await this.close(); }
}
export default CodeHighlighterServerRenderer;
