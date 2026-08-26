'use strict';

import EditorLintReport from './EditorLintReport.js';
import { estimateBytes, isPlainObject } from '../support/index.js';

export class EditorDocumentValidator {
  constructor(options = {}) { this.schemaResolver = options.schemaResolver || (() => null); this.maxBytes = Number(options.maxBytes) || 5 * 1024 * 1024; this.maxBlocks = Number(options.maxBlocks) || 100_000; }
  validate(document, options = {}) {
    const report = new EditorLintReport({ definition: options.definition || document?.meta?.definition || null });
    if (!isPlainObject(document)) report.error('EDITOR_DOCUMENT_INVALID', 'Editor document must be an object.');
    const blocks = Array.isArray(document?.blocks) ? document.blocks : [];
    if (!Array.isArray(document?.blocks) && !['plain-text', 'markdown'].includes(options.mode)) report.error('EDITOR_DOCUMENT_BLOCKS_INVALID', 'Block editor documents must contain a blocks array.');
    if (blocks.length > (options.maxBlocks || this.maxBlocks)) report.error('EDITOR_DOCUMENT_BLOCKS_EXCEEDED', 'Editor document exceeds the configured block limit.', { blocks: blocks.length });
    const ids = new Set();
    for (const block of blocks) {
      if (!block || typeof block !== 'object') { report.error('EDITOR_DOCUMENT_BLOCK_INVALID', 'Editor block must be an object.'); continue; }
      if (block.id && ids.has(block.id)) report.error('EDITOR_DOCUMENT_BLOCK_ID_DUPLICATE', `Duplicate editor block id [${block.id}].`);
      if (block.id) ids.add(block.id);
      if (!block.type) report.error('EDITOR_DOCUMENT_BLOCK_TYPE_MISSING', 'Editor block type is required.', { blockId: block.id || null });
    }
    const bytes = estimateBytes(document);
    report.metrics.documentBytes = bytes;
    report.metrics.blocks = blocks.length;
    if (bytes > (options.maxBytes || this.maxBytes)) report.error('EDITOR_DOCUMENT_BYTES_EXCEEDED', 'Editor document exceeds the configured byte limit.', { bytes, maxBytes: options.maxBytes || this.maxBytes });
    const schema = options.schema || this.schemaResolver?.();
    if (schema?.validateDocument) {
      try { const result = schema.validateDocument(document, { throw: false }); if (result?.errors) for (const error of result.errors) report.error(error.code || 'EDITOR_SCHEMA_VALIDATION', error.message || String(error), error.details || null); }
      catch (error) { report.error(error.code || 'EDITOR_SCHEMA_VALIDATION', error.message, error.details || null); }
    }
    const result = report.toJSON();
    if (!result.ok && options.throw !== false) { const error = new Error('Editor document validation failed.'); error.code = 'EDITOR_DOCUMENT_VALIDATION_FAILED'; error.details = result; throw error; }
    return Object.freeze(result);
  }
}
export default EditorDocumentValidator;
