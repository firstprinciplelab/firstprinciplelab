'use strict';

import assert from 'node:assert/strict';
import { getEditorPlainText } from '../core/Document.js';

function operationId(value) {
  return String(value?.operationId || value?.id || value?.operation?.id || '');
}

export const EditorAssertions = Object.freeze({
  document(document, expected = {}) {
    assert.ok(document && typeof document === 'object', 'Expected an editor document object.');
    assert.equal(typeof document.id, 'string', 'Editor document id must be a string.');
    assert.ok(Array.isArray(document.blocks), 'Editor document blocks must be an array.');
    assert.ok(Number.isInteger(document.version) && document.version >= 0, 'Editor document version must be a non-negative integer.');
    if (expected.id !== undefined) assert.equal(document.id, expected.id);
    if (expected.version !== undefined) assert.equal(document.version, expected.version);
    if (expected.title !== undefined) assert.equal(document.title, expected.title);
    if (expected.blockCount !== undefined) assert.equal(document.blocks.length, expected.blockCount);
    if (expected.text !== undefined) assert.equal(getEditorPlainText(document), expected.text);
    return document;
  },

  block(document, blockId, expected = {}) {
    const block = document?.blocks?.find((item) => String(item.id) === String(blockId));
    assert.ok(block, `Expected block "${blockId}" to exist.`);
    if (expected.type !== undefined) assert.equal(block.type, expected.type);
    if (expected.text !== undefined) {
      const text = Array.isArray(block.children) ? block.children.map((leaf) => leaf?.text || '').join('') : String(block.code || '');
      assert.equal(text, expected.text);
    }
    return block;
  },

  operation(result, expected = {}) {
    assert.ok(result && typeof result === 'object', 'Expected an editor operation result.');
    assert.ok(result.document, 'Expected operation result to contain a document.');
    if (expected.operationId !== undefined) assert.equal(operationId(result), expected.operationId);
    if (expected.version !== undefined) assert.equal(result.document.version, expected.version);
    if (expected.duplicate !== undefined) assert.equal(result.duplicate === true, expected.duplicate === true);
    return result;
  },

  conflict(error, expected = {}) {
    assert.ok(error instanceof Error, 'Expected an Error instance.');
    assert.equal(error.code, expected.code || 'EDITOR_VERSION_CONFLICT');
    if (expected.expectedVersion !== undefined) assert.equal(error.details?.expectedVersion, expected.expectedVersion);
    if (expected.actualVersion !== undefined) assert.equal(error.details?.actualVersion, expected.actualVersion);
    return error;
  },

  validation(error, code = null) {
    assert.ok(error instanceof Error, 'Expected an Error instance.');
    assert.equal(error.statusCode || error.status, 422);
    if (code) assert.equal(error.code, code);
    return error;
  },

  htmlSafe(html) {
    assert.equal(typeof html, 'string');
    assert.doesNotMatch(html, /<script\b/i);
    assert.doesNotMatch(html, /\b(?:javascript|vbscript)\s*:/i);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
    return html;
  },

  noDuplicateBlockIds(document) {
    const ids = document?.blocks?.map((block) => String(block.id)) || [];
    assert.equal(new Set(ids).size, ids.length, 'Editor document contains duplicate block ids.');
    return document;
  },
});

export default EditorAssertions;
