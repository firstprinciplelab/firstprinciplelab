'use strict';

import { Readable } from 'node:stream';
import { createDefaultEditorSchema } from '../core/Schema.js';
import { normalizeEditorDocument } from '../core/Document.js';
import { escapeAttr } from '../core/escape.js';
import { assertBytes, createBudget } from '../core/Limits.js';

function hashString(value) {
  let hash = 2166136261;
  const text = String(value);
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export class HtmlRenderer {
  constructor(options = {}) {
    this.schema = options.schema || createDefaultEditorSchema();
    this.cacheBlocks = options.cacheBlocks !== false;
    this.maxCachedBlocks = Math.max(0, Number(options.maxCachedBlocks) || 5_000);
    this.maxOutputBytes = Math.max(0, Number(options.maxOutputBytes) || 10 * 1024 * 1024);
    this.cache = new Map();
  }

  _blockCacheKey(block, context = {}) {
    const variant = context.variant || context.theme || '';
    return `${block.type}:${block.id}:${hashString(JSON.stringify(block))}:${variant}`;
  }

  renderBlock(block, context = {}) {
    if (!this.cacheBlocks || !this.maxCachedBlocks) return this.schema.renderBlock(block, context);
    const key = this._blockCacheKey(block, context);
    if (this.cache.has(key)) {
      const value = this.cache.get(key);
      this.cache.delete(key);
      this.cache.set(key, value);
      return value;
    }
    const value = this.schema.renderBlock(block, context);
    this.cache.set(key, value);
    while (this.cache.size > this.maxCachedBlocks) this.cache.delete(this.cache.keys().next().value);
    return value;
  }

  start(document) {
    return `<article class="rn-editor-document" data-rn-document="${escapeAttr(document.id)}" data-rn-version="${escapeAttr(document.version)}" data-rn-schema-version="${escapeAttr(document.schemaVersion || 1)}">`;
  }

  end() {
    return '</article>';
  }

  render(document, context = {}) {
    const doc = normalizeEditorDocument(document, this.schema);
    const body = doc.blocks
      .map((block) => this.renderBlock(block, { ...context, document: doc }))
      .join('\n');
    const output = [this.start(doc), body, this.end()].join('\n');
    assertBytes(output, context.maxOutputBytes || this.maxOutputBytes, 'rendered editor document');
    return output;
  }

  async *iterate(document, context = {}) {
    const doc = normalizeEditorDocument(document, this.schema);
    const budget = createBudget({ budgetMs: context.renderBudgetMs || 6 });
    yield `${this.start(doc)}\n`;
    for (let index = 0; index < doc.blocks.length; index++) {
      if (context.signal?.aborted) throw context.signal.reason || new Error('Editor render aborted.');
      yield this.renderBlock(doc.blocks[index], { ...context, document: doc });
      yield index === doc.blocks.length - 1 ? '\n' : '\n';
      if (budget.expired()) await budget.yield(context.signal);
    }
    yield this.end();
  }

  renderStream(document, context = {}) {
    return Readable.from(this.iterate(document, context), {
      encoding: 'utf8',
      highWaterMark: Math.max(1, Number(context.highWaterMark) || 16),
    });
  }

  clearCache() {
    const size = this.cache.size;
    this.cache.clear();
    return size;
  }

  snapshot() {
    return { cachedBlocks: this.cache.size, maxCachedBlocks: this.maxCachedBlocks };
  }
}
