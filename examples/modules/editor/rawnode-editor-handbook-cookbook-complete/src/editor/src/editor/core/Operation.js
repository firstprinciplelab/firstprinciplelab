'use strict';

import { createEditorId } from './uid.js';
import { normalizeEditorDocument } from './Document.js';
import { createDefaultEditorSchema, mergeAdjacentEditorLeaves } from './Schema.js';
import {
  EditorInputError,
  EditorNotFoundError,
  EditorValidationError,
  versionConflict,
} from './EditorError.js';

export const VALID_EDITOR_OPERATIONS = Object.freeze(new Set([
  // v1 compatibility operations
  'insert_block',
  'update_block',
  'remove_block',
  'move_block',
  'replace_document',
  'set_meta',
  // additive v2 operations
  'set_title',
  'batch',
  'insert_text',
  'delete_text',
  'replace_text',
  'split_block',
  'merge_block',
  'apply_mark',
  'remove_mark',
]));

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function clampIndex(value, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return max;
  return Math.max(0, Math.min(max, Math.trunc(n)));
}

function nonNegativeInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : fallback;
}

function findBlockIndex(doc, blockId) {
  const id = String(blockId || '');
  return doc.blocks.findIndex((block) => String(block.id) === id);
}

function publicPatch(block) {
  const out = { ...block };
  delete out.id;
  return out;
}

function marksFromLeaf(leaf) {
  const out = {};
  for (const [key, value] of Object.entries(leaf || {})) {
    if (key !== 'text') out[key] = value;
  }
  return out;
}

function leafWithText(leaf, text) {
  return { text, ...marksFromLeaf(leaf) };
}

function splitChildrenAt(children, offset, schema) {
  const list = schema.normalizeChildren(children);
  const target = nonNegativeInt(offset, 0);
  const before = [];
  const after = [];
  let cursor = 0;

  for (const leaf of list) {
    const text = String(leaf.text || '');
    const end = cursor + text.length;
    if (target <= cursor) after.push({ ...leaf });
    else if (target >= end) before.push({ ...leaf });
    else {
      const local = target - cursor;
      if (local > 0) before.push(leafWithText(leaf, text.slice(0, local)));
      if (local < text.length) after.push(leafWithText(leaf, text.slice(local)));
    }
    cursor = end;
  }

  return {
    before: mergeAdjacentEditorLeaves(before),
    after: mergeAdjacentEditorLeaves(after),
  };
}

function totalTextLength(children) {
  return (Array.isArray(children) ? children : []).reduce((sum, leaf) => sum + String(leaf?.text || '').length, 0);
}

function replaceChildrenRange(children, from, to, text, marks, schema) {
  const list = schema.normalizeChildren(children);
  const length = totalTextLength(list);
  const start = Math.min(length, nonNegativeInt(from, 0));
  const end = Math.max(start, Math.min(length, nonNegativeInt(to, start)));
  const left = splitChildrenAt(list, start, schema).before;
  const right = splitChildrenAt(list, end, schema).after;
  const insertion = String(text ?? '');
  const inserted = insertion ? [{ text: insertion, ...(isPlainObject(marks) ? marks : {}) }] : [];
  return mergeAdjacentEditorLeaves([...left, ...inserted, ...right]);
}

function textInRange(children, from, to, schema) {
  const text = schema.normalizeChildren(children).map((leaf) => leaf.text).join('');
  const start = Math.min(text.length, nonNegativeInt(from, 0));
  const end = Math.max(start, Math.min(text.length, nonNegativeInt(to, start)));
  return text.slice(start, end);
}

function transformMarks(children, from, to, mark, value, remove, schema) {
  const list = schema.normalizeChildren(children);
  const total = totalTextLength(list);
  const start = Math.min(total, nonNegativeInt(from, 0));
  const end = Math.max(start, Math.min(total, nonNegativeInt(to, start)));
  const out = [];
  let cursor = 0;

  for (const leaf of list) {
    const text = String(leaf.text || '');
    const leafEnd = cursor + text.length;
    if (leafEnd <= start || cursor >= end || !text.length) {
      out.push({ ...leaf });
      cursor = leafEnd;
      continue;
    }

    const localStart = Math.max(0, start - cursor);
    const localEnd = Math.min(text.length, end - cursor);
    if (localStart > 0) out.push(leafWithText(leaf, text.slice(0, localStart)));

    const middle = leafWithText(leaf, text.slice(localStart, localEnd));
    if (remove) {
      delete middle[mark];
      if (mark === 'link') delete middle.href;
    } else if (mark === 'link') {
      middle.href = String(value || '');
    } else {
      middle[mark] = value === undefined ? true : value;
    }
    out.push(middle);

    if (localEnd < text.length) out.push(leafWithText(leaf, text.slice(localEnd)));
    cursor = leafEnd;
  }

  return schema.normalizeChildren(mergeAdjacentEditorLeaves(out));
}

function normalizeOperations(value) {
  if (!Array.isArray(value)) return [];
  return value.map((operation) => normalizeEditorOperation(operation));
}

/**
 * Normalize both legacy v1 operations and additive v2 operations.
 */
export function normalizeEditorOperation(input = {}) {
  const op = isPlainObject(input) ? input : {};
  const type = String(op.type || '').trim();

  if (!VALID_EDITOR_OPERATIONS.has(type)) {
    throw new EditorInputError(`[editor.operation] unsupported operation "${type}"`, {
      code: 'EDITOR_OPERATION_UNSUPPORTED',
      details: { type, supported: Array.from(VALID_EDITOR_OPERATIONS) },
    });
  }

  const normalized = {
    id: String(op.id || createEditorId('op')),
    type,
    protocolVersion: (op.protocolVersion ?? op.protocol_version) != null
      && Number.isFinite(Number(op.protocolVersion ?? op.protocol_version))
      ? Math.max(1, Math.trunc(Number(op.protocolVersion ?? op.protocol_version)))
      : 1,
    documentId: op.documentId ? String(op.documentId) : null,
    blockId: op.blockId ? String(op.blockId) : null,
    baseVersion: op.baseVersion != null && Number.isFinite(Number(op.baseVersion))
      ? Math.max(0, Math.trunc(Number(op.baseVersion)))
      : null,
    index: op.index != null && Number.isFinite(Number(op.index)) ? Math.trunc(Number(op.index)) : null,
    toIndex: op.toIndex != null && Number.isFinite(Number(op.toIndex)) ? Math.trunc(Number(op.toIndex)) : null,
    offset: op.offset != null && Number.isFinite(Number(op.offset)) ? Math.max(0, Math.trunc(Number(op.offset))) : null,
    from: op.from != null && Number.isFinite(Number(op.from)) ? Math.max(0, Math.trunc(Number(op.from))) : null,
    to: op.to != null && Number.isFinite(Number(op.to)) ? Math.max(0, Math.trunc(Number(op.to))) : null,
    text: op.text == null ? null : String(op.text),
    title: op.title == null ? null : String(op.title),
    mark: op.mark == null ? null : String(op.mark),
    value: op.value,
    block: isPlainObject(op.block) ? op.block : null,
    patch: isPlainObject(op.patch) ? op.patch : null,
    document: isPlainObject(op.document) ? op.document : null,
    meta: isPlainObject(op.meta) ? op.meta : null,
    operations: type === 'batch' ? normalizeOperations(op.operations) : null,
    actorId: op.actorId ? String(op.actorId) : null,
    clientActorId: op.clientActorId ? String(op.clientActorId) : null,
    clientId: op.clientId ? String(op.clientId) : null,
    clientSequence: op.clientSequence != null && Number.isFinite(Number(op.clientSequence))
      ? Math.max(0, Math.trunc(Number(op.clientSequence)))
      : null,
    correlationId: op.correlationId ? String(op.correlationId) : null,
    causationId: op.causationId ? String(op.causationId) : null,
    timestamp: op.timestamp != null && Number.isFinite(Number(op.timestamp)) ? Number(op.timestamp) : Date.now(),
  };

  if (type === 'batch' && !normalized.operations.length) {
    throw new EditorValidationError('[editor.operation] batch requires at least one operation', {
      code: 'EDITOR_BATCH_EMPTY',
    });
  }

  return normalized;
}

function requireBlock(doc, blockId, operationType) {
  if (!blockId) {
    throw new EditorInputError(`[editor.operation] ${operationType} requires blockId`, {
      code: 'EDITOR_BLOCK_ID_REQUIRED',
    });
  }
  const index = findBlockIndex(doc, blockId);
  if (index === -1) {
    throw new EditorNotFoundError(`[editor.operation] block not found: ${blockId}`, {
      code: 'EDITOR_BLOCK_NOT_FOUND',
      details: { blockId },
    });
  }
  return index;
}

function applySingle(doc, op, schema) {
  const touched = new Set();
  let inverse = null;

  if (op.type === 'replace_document') {
    if (!op.document) throw new EditorInputError('[editor.operation] replace_document requires document');
    const previous = { ...doc };
    const replacement = normalizeEditorDocument({
      ...op.document,
      id: doc.id,
      tenantId: doc.tenantId,
      workspaceId: doc.workspaceId,
      version: doc.version,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }, schema);
    Object.assign(doc, replacement);
    inverse = { type: 'replace_document', document: previous };
    for (const block of doc.blocks) touched.add(block.id);
    return { inverse, touched };
  }

  if (op.type === 'insert_block') {
    if (!op.block) throw new EditorInputError('[editor.operation] insert_block requires block');
    const block = schema.normalizeBlock(op.block);
    if (findBlockIndex(doc, block.id) !== -1) {
      throw new EditorValidationError(`[editor.operation] duplicate block id: ${block.id}`, {
        code: 'EDITOR_BLOCK_ID_DUPLICATE',
        details: { blockId: block.id },
      });
    }
    const index = clampIndex(op.index, doc.blocks.length);
    doc.blocks.splice(index, 0, block);
    touched.add(block.id);
    inverse = { type: 'remove_block', blockId: block.id };
  }

  if (op.type === 'update_block') {
    const index = requireBlock(doc, op.blockId, op.type);
    const current = doc.blocks[index];
    const patch = op.patch || {};
    doc.blocks[index] = schema.normalizeBlock({
      ...current,
      ...patch,
      id: current.id,
      type: patch.type || current.type,
    });
    touched.add(current.id);
    inverse = { type: 'update_block', blockId: current.id, patch: publicPatch(current) };
  }

  if (op.type === 'remove_block') {
    if (!op.blockId) throw new EditorInputError('[editor.operation] remove_block requires blockId');
    const index = findBlockIndex(doc, op.blockId);
    if (index !== -1) {
      const [removed] = doc.blocks.splice(index, 1);
      touched.add(removed.id);
      inverse = { type: 'insert_block', index, block: removed };
    }
    if (!doc.blocks.length) {
      const fallback = schema.normalizeBlock({ type: 'paragraph', children: [{ text: '' }] });
      doc.blocks.push(fallback);
      touched.add(fallback.id);
    }
  }

  if (op.type === 'move_block') {
    if (!op.blockId) throw new EditorInputError('[editor.operation] move_block requires blockId');
    const from = findBlockIndex(doc, op.blockId);
    if (from !== -1) {
      const [block] = doc.blocks.splice(from, 1);
      const to = clampIndex(op.toIndex, doc.blocks.length);
      doc.blocks.splice(to, 0, block);
      touched.add(block.id);
      inverse = { type: 'move_block', blockId: block.id, toIndex: from };
    }
  }

  if (op.type === 'set_meta') {
    const previous = { ...doc.meta };
    doc.meta = { ...doc.meta, ...(op.meta || {}) };
    inverse = { type: 'replace_document', document: { ...doc, meta: previous } };
  }

  if (op.type === 'set_title') {
    const previous = doc.title;
    doc.title = String(op.title ?? '');
    inverse = { type: 'set_title', title: previous };
  }

  if (['insert_text', 'delete_text', 'replace_text'].includes(op.type)) {
    const index = requireBlock(doc, op.blockId, op.type);
    const block = doc.blocks[index];
    if (!Array.isArray(block.children)) {
      throw new EditorValidationError(`${op.type} requires a text-capable block.`, {
        code: 'EDITOR_BLOCK_NOT_TEXT',
        details: { blockId: block.id, type: block.type },
      });
    }
    const before = block.children;
    if (op.type === 'insert_text') {
      const at = op.offset ?? op.from ?? 0;
      block.children = replaceChildrenRange(before, at, at, op.text || '', isPlainObject(op.value) ? op.value : null, schema);
      inverse = { type: 'delete_text', blockId: block.id, from: at, to: at + String(op.text || '').length };
    } else if (op.type === 'delete_text') {
      const removed = textInRange(before, op.from ?? 0, op.to ?? op.from ?? 0, schema);
      block.children = replaceChildrenRange(before, op.from ?? 0, op.to ?? op.from ?? 0, '', null, schema);
      inverse = { type: 'insert_text', blockId: block.id, offset: op.from ?? 0, text: removed };
    } else {
      const removed = textInRange(before, op.from ?? 0, op.to ?? op.from ?? 0, schema);
      block.children = replaceChildrenRange(before, op.from ?? 0, op.to ?? op.from ?? 0, op.text || '', isPlainObject(op.value) ? op.value : null, schema);
      inverse = {
        type: 'replace_text',
        blockId: block.id,
        from: op.from ?? 0,
        to: (op.from ?? 0) + String(op.text || '').length,
        text: removed,
      };
    }
    doc.blocks[index] = schema.normalizeBlock(block);
    touched.add(block.id);
  }

  if (op.type === 'apply_mark' || op.type === 'remove_mark') {
    const index = requireBlock(doc, op.blockId, op.type);
    const block = doc.blocks[index];
    if (!Array.isArray(block.children)) {
      throw new EditorValidationError(`${op.type} requires a text-capable block.`, {
        code: 'EDITOR_BLOCK_NOT_TEXT',
      });
    }
    if (!op.mark || !schema.hasMark(op.mark)) {
      throw new EditorValidationError(`Unknown editor mark "${op.mark || ''}".`, {
        code: 'EDITOR_MARK_UNKNOWN',
        details: { mark: op.mark },
      });
    }
    block.children = transformMarks(
      block.children,
      op.from ?? 0,
      op.to ?? totalTextLength(block.children),
      op.mark,
      op.value,
      op.type === 'remove_mark',
      schema,
    );
    doc.blocks[index] = schema.normalizeBlock(block);
    touched.add(block.id);
    inverse = {
      type: op.type === 'apply_mark' ? 'remove_mark' : 'apply_mark',
      blockId: block.id,
      from: op.from,
      to: op.to,
      mark: op.mark,
      value: op.value,
    };
  }

  if (op.type === 'split_block') {
    const index = requireBlock(doc, op.blockId, op.type);
    const block = doc.blocks[index];
    if (!Array.isArray(block.children)) {
      throw new EditorValidationError('split_block requires a text-capable block.', { code: 'EDITOR_BLOCK_NOT_TEXT' });
    }
    const split = splitChildrenAt(block.children, op.offset ?? 0, schema);
    const originalBefore = { ...block, children: block.children };
    const left = schema.normalizeBlock({ ...block, children: split.before });
    const right = schema.normalizeBlock({
      ...block,
      id: op.block?.id || createEditorId('blk'),
      type: op.block?.type || block.type,
      ...(op.block || {}),
      children: split.after,
    });
    doc.blocks.splice(index, 1, left, right);
    touched.add(left.id);
    touched.add(right.id);
    inverse = { type: 'replace_document', document: { ...doc, blocks: doc.blocks.toSpliced(index, 2, originalBefore) } };
  }

  if (op.type === 'merge_block') {
    const index = requireBlock(doc, op.blockId, op.type);
    if (index === 0) throw new EditorValidationError('The first block cannot be merged with a previous block.', { code: 'EDITOR_MERGE_NO_PREVIOUS_BLOCK' });
    const current = doc.blocks[index];
    const previous = doc.blocks[index - 1];
    if (!Array.isArray(current.children) || !Array.isArray(previous.children)) {
      throw new EditorValidationError('merge_block requires adjacent text-capable blocks.', { code: 'EDITOR_BLOCK_NOT_TEXT' });
    }
    const snapshot = doc.blocks.slice();
    doc.blocks[index - 1] = schema.normalizeBlock({
      ...previous,
      children: mergeAdjacentEditorLeaves([...previous.children, ...current.children]),
    });
    doc.blocks.splice(index, 1);
    touched.add(previous.id);
    touched.add(current.id);
    inverse = { type: 'replace_document', document: { ...doc, blocks: snapshot } };
  }

  return { inverse, touched };
}

/**
 * Applies an operation and returns document plus inverse/touched metadata.
 */
export function applyEditorOperationDetailed(document, operation, schema = createDefaultEditorSchema()) {
  const doc = normalizeEditorDocument(document, schema);
  const op = normalizeEditorOperation(operation);

  if (op.baseVersion !== null && op.baseVersion !== doc.version) {
    throw versionConflict(op.baseVersion, doc.version);
  }

  const touched = new Set();
  const inverses = [];

  if (op.type === 'batch') {
    const max = schema.limits.maxBatchOperations || 256;
    if (op.operations.length > max) {
      throw new EditorValidationError('Editor operation batch exceeds the configured limit.', {
        code: 'EDITOR_BATCH_TOO_LARGE',
        details: { count: op.operations.length, max },
      });
    }
    for (const nestedInput of op.operations) {
      const nested = { ...nestedInput, baseVersion: null, documentId: op.documentId || nestedInput.documentId };
      const result = applySingle(doc, nested, schema);
      if (result.inverse) inverses.unshift(result.inverse);
      for (const blockId of result.touched) touched.add(blockId);
    }
  } else {
    const result = applySingle(doc, op, schema);
    if (result.inverse) inverses.push(result.inverse);
    for (const blockId of result.touched) touched.add(blockId);
  }

  doc.version += 1;
  doc.updatedAt = new Date().toISOString();
  const normalized = normalizeEditorDocument(doc, schema, { migrate: false });

  const inverse = inverses.length === 0
    ? null
    : (inverses.length === 1 ? inverses[0] : { type: 'batch', operations: inverses });

  return {
    document: normalized,
    operation: op,
    inverse,
    touchedBlockIds: Array.from(touched),
  };
}

/**
 * Backward-compatible operation API: returns only the next document.
 */
export function applyEditorOperation(document, operation, schema = createDefaultEditorSchema()) {
  return applyEditorOperationDetailed(document, operation, schema).document;
}
