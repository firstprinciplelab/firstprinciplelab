'use strict';

let sequence = 0;

const VALID_TYPES = new Set([
  'insert_block',
  'update_block',
  'remove_block',
  'move_block',
  'replace_document',
  'set_meta',
  'set_title',
  'batch',
  'insert_text',
  'delete_text',
  'replace_text',
  'split_block',
  'merge_block',
  'apply_mark',
  'remove_mark',
]);

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function clone(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch {}
  }
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function integer(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.trunc(number)) : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function marksOf(leaf) {
  const marks = Object.create(null);
  for (const [key, value] of Object.entries(leaf || {})) {
    if (key !== 'text') marks[key] = value;
  }
  return marks;
}

function marksEqual(a, b) {
  const ak = Object.keys(a || {}).filter((key) => key !== 'text').sort();
  const bk = Object.keys(b || {}).filter((key) => key !== 'text').sort();
  if (ak.length !== bk.length) return false;
  return ak.every((key, index) => key === bk[index] && a[key] === b[key]);
}

export function normalizeClientLeaves(children) {
  const source = Array.isArray(children) ? children : [{ text: '' }];
  const output = [];

  for (const raw of source) {
    const leaf = isPlainObject(raw) ? { ...raw, text: String(raw.text ?? '') } : { text: String(raw ?? '') };
    const previous = output[output.length - 1];
    if (previous && marksEqual(previous, leaf)) previous.text += leaf.text;
    else output.push(leaf);
  }

  return output.length ? output : [{ text: '' }];
}

export function blockText(block) {
  return normalizeClientLeaves(block?.children).map((leaf) => leaf.text).join('');
}

function splitLeavesAt(children, offset) {
  const leaves = normalizeClientLeaves(children);
  const before = [];
  const after = [];
  const target = integer(offset, 0);
  let cursor = 0;

  for (const leaf of leaves) {
    const text = String(leaf.text || '');
    const end = cursor + text.length;
    if (target <= cursor) after.push({ ...leaf });
    else if (target >= end) before.push({ ...leaf });
    else {
      const local = target - cursor;
      if (local > 0) before.push({ text: text.slice(0, local), ...marksOf(leaf) });
      if (local < text.length) after.push({ text: text.slice(local), ...marksOf(leaf) });
    }
    cursor = end;
  }

  return {
    before: normalizeClientLeaves(before),
    after: normalizeClientLeaves(after),
  };
}

function rangeText(children, from, to) {
  const text = blockText({ children });
  const start = clamp(integer(from, 0), 0, text.length);
  const end = clamp(integer(to, start), start, text.length);
  return text.slice(start, end);
}

function replaceLeafRange(children, from, to, text, marks = null) {
  const length = blockText({ children }).length;
  const start = clamp(integer(from, 0), 0, length);
  const end = clamp(integer(to, start), start, length);
  const left = splitLeavesAt(children, start).before;
  const right = splitLeavesAt(children, end).after;
  const inserted = String(text ?? '');
  const middle = inserted ? [{ text: inserted, ...(isPlainObject(marks) ? marks : {}) }] : [];
  return normalizeClientLeaves([...left, ...middle, ...right]);
}

function transformMark(children, from, to, mark, value, remove = false) {
  const leaves = normalizeClientLeaves(children);
  const total = blockText({ children: leaves }).length;
  const start = clamp(integer(from, 0), 0, total);
  const end = clamp(integer(to, total), start, total);
  const output = [];
  let cursor = 0;

  for (const leaf of leaves) {
    const text = String(leaf.text || '');
    const leafEnd = cursor + text.length;

    if (!text.length || leafEnd <= start || cursor >= end) {
      output.push({ ...leaf });
      cursor = leafEnd;
      continue;
    }

    const localStart = Math.max(0, start - cursor);
    const localEnd = Math.min(text.length, end - cursor);
    if (localStart > 0) output.push({ text: text.slice(0, localStart), ...marksOf(leaf) });

    const middle = { text: text.slice(localStart, localEnd), ...marksOf(leaf) };
    if (remove) {
      delete middle[mark];
      if (mark === 'link') delete middle.href;
    } else if (mark === 'link') {
      middle.link = String(value || '');
      middle.href = String(value || '');
    } else {
      middle[mark] = value === undefined ? true : value;
    }
    output.push(middle);

    if (localEnd < text.length) output.push({ text: text.slice(localEnd), ...marksOf(leaf) });
    cursor = leafEnd;
  }

  return normalizeClientLeaves(output);
}

function publicBlockPatch(block) {
  const patch = { ...block };
  delete patch.id;
  return patch;
}

function nextVersion(document, version) {
  return version !== null && version !== undefined && Number.isFinite(Number(version))
    ? Math.max(0, Math.trunc(Number(version)))
    : ((Number(document?.version) || 0) + 1);
}

export function createClientId(prefix = 'op') {
  sequence = (sequence + 1) >>> 0;
  const randomUUID = globalThis.crypto?.randomUUID?.bind(globalThis.crypto);
  if (randomUUID) return `${prefix}_${randomUUID()}`;

  const bytes = new Uint8Array(12);
  globalThis.crypto?.getRandomValues?.(bytes);
  const random = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('') || Math.random().toString(36).slice(2);
  return `${prefix}_${Date.now().toString(36)}_${sequence.toString(36)}_${random}`;
}

export function operationEnvelope(operation, options = {}) {
  return {
    protocolVersion: Number(options.protocolVersion || operation?.protocolVersion || 2),
    requestId: options.requestId || createClientId('req'),
    clientId: options.clientId || operation?.clientId || null,
    clientSequence: options.clientSequence ?? operation?.clientSequence ?? null,
    correlationId: options.correlationId || operation?.correlationId || null,
    causationId: options.causationId || operation?.causationId || null,
    operation,
  };
}

export function normalizeClientOperation(input = {}, defaults = {}) {
  const operation = isPlainObject(input) ? input : {};
  const type = String(operation.type || '').trim();
  if (!VALID_TYPES.has(type)) throw new TypeError(`Unsupported editor operation "${type}".`);

  return {
    ...clone(operation),
    id: String(operation.id || createClientId('op')),
    type,
    protocolVersion: Number(operation.protocolVersion || defaults.protocolVersion || 2),
    documentId: operation.documentId != null ? String(operation.documentId) : (defaults.documentId != null ? String(defaults.documentId) : null),
    blockId: operation.blockId != null ? String(operation.blockId) : null,
    baseVersion: Number.isFinite(Number(operation.baseVersion))
      ? Math.max(0, Math.trunc(Number(operation.baseVersion)))
      : (Number.isFinite(Number(defaults.baseVersion)) ? Math.max(0, Math.trunc(Number(defaults.baseVersion))) : null),
    clientId: operation.clientId || defaults.clientId || null,
    clientSequence: Number.isFinite(Number(operation.clientSequence ?? defaults.clientSequence))
      ? Math.max(0, Math.trunc(Number(operation.clientSequence ?? defaults.clientSequence)))
      : null,
    timestamp: Number.isFinite(Number(operation.timestamp)) ? Number(operation.timestamp) : Date.now(),
  };
}

function operationBase(document, type, values = {}) {
  return normalizeClientOperation({
    id: createClientId('op'),
    type,
    documentId: document?.id || values.documentId || null,
    baseVersion: Number.isFinite(Number(document?.version)) ? Number(document.version) : null,
    timestamp: Date.now(),
    ...values,
  });
}

export function updateBlockOperation(document, blockId, patch) {
  return operationBase(document, 'update_block', { blockId, patch: clone(patch || {}) });
}

export function insertBlockOperation(document, index, block) {
  return operationBase(document, 'insert_block', { index, block: clone(block) });
}

export function removeBlockOperation(document, blockId) {
  return operationBase(document, 'remove_block', { blockId });
}

export function moveBlockOperation(document, blockId, toIndex) {
  return operationBase(document, 'move_block', { blockId, toIndex });
}

export function replaceDocumentOperation(document, replacement) {
  return operationBase(document, 'replace_document', { document: clone(replacement) });
}

export function setMetaOperation(document, meta) {
  return operationBase(document, 'set_meta', { meta: clone(meta || {}) });
}

export function setTitleOperation(document, title) {
  return operationBase(document, 'set_title', { title: String(title ?? '') });
}

export function insertTextOperation(document, blockId, offset, text, marks = null) {
  return operationBase(document, 'insert_text', { blockId, offset, text: String(text ?? ''), value: marks });
}

export function deleteTextOperation(document, blockId, from, to) {
  return operationBase(document, 'delete_text', { blockId, from, to });
}

export function replaceTextOperation(document, blockId, from, to, text, marks = null) {
  return operationBase(document, 'replace_text', { blockId, from, to, text: String(text ?? ''), value: marks });
}

export function splitBlockOperation(document, blockId, offset, block = null) {
  return operationBase(document, 'split_block', { blockId, offset, block: block ? clone(block) : null });
}

export function mergeBlockOperation(document, blockId) {
  return operationBase(document, 'merge_block', { blockId });
}

export function applyMarkOperation(document, blockId, from, to, mark, value = true) {
  return operationBase(document, 'apply_mark', { blockId, from, to, mark, value });
}

export function removeMarkOperation(document, blockId, from, to, mark) {
  return operationBase(document, 'remove_mark', { blockId, from, to, mark });
}

export function batchOperation(document, operations) {
  return operationBase(document, 'batch', {
    operations: (Array.isArray(operations) ? operations : []).map((operation) => ({
      ...normalizeClientOperation(operation),
      baseVersion: null,
    })),
  });
}

function applySingle(next, operation) {
  const blocks = next.blocks;
  const findIndex = (blockId) => blocks.findIndex((block) => String(block.id) === String(blockId || ''));
  const touched = new Set();
  let inverse = null;

  if (operation.type === 'replace_document' && operation.document) {
    const previous = clone(next);
    const replacement = clone(operation.document);
    Object.assign(next, replacement, {
      id: next.id,
      version: next.version,
      createdAt: next.createdAt,
    });
    next.blocks = Array.isArray(replacement.blocks) ? replacement.blocks : [];
    next.meta = isPlainObject(replacement.meta) ? replacement.meta : {};
    inverse = { type: 'replace_document', document: previous };
    for (const block of next.blocks) if (block?.id) touched.add(String(block.id));
    return { inverse, touched };
  }

  if (operation.type === 'insert_block' && operation.block) {
    const index = clamp(integer(operation.index, blocks.length), 0, blocks.length);
    const block = clone(operation.block);
    blocks.splice(index, 0, block);
    if (block?.id) touched.add(String(block.id));
    inverse = { type: 'remove_block', blockId: block?.id };
  }

  if (operation.type === 'update_block' && operation.blockId) {
    const index = findIndex(operation.blockId);
    if (index !== -1) {
      const current = clone(blocks[index]);
      const patch = isPlainObject(operation.patch) ? clone(operation.patch) : {};
      blocks[index] = { ...current, ...patch, id: current.id, type: patch.type || current.type };
      touched.add(String(current.id));
      inverse = { type: 'update_block', blockId: current.id, patch: publicBlockPatch(current) };
    }
  }

  if (operation.type === 'remove_block' && operation.blockId) {
    const index = findIndex(operation.blockId);
    if (index !== -1) {
      const [removed] = blocks.splice(index, 1);
      touched.add(String(removed.id));
      inverse = { type: 'insert_block', index, block: clone(removed) };
    }
  }

  if (operation.type === 'move_block' && operation.blockId) {
    const from = findIndex(operation.blockId);
    if (from !== -1) {
      const [block] = blocks.splice(from, 1);
      const to = clamp(integer(operation.toIndex, blocks.length), 0, blocks.length);
      blocks.splice(to, 0, block);
      touched.add(String(block.id));
      inverse = { type: 'move_block', blockId: block.id, toIndex: from };
    }
  }

  if (operation.type === 'set_meta') {
    const previous = clone(next.meta || {});
    next.meta = { ...(next.meta || {}), ...(clone(operation.meta || {})) };
    inverse = { type: 'replace_document', document: { ...clone(next), meta: previous } };
  }

  if (operation.type === 'set_title') {
    const title = next.title || '';
    next.title = String(operation.title ?? '');
    inverse = { type: 'set_title', title };
  }

  if (['insert_text', 'delete_text', 'replace_text'].includes(operation.type)) {
    const index = findIndex(operation.blockId);
    if (index !== -1 && Array.isArray(blocks[index].children)) {
      const block = { ...blocks[index] };
      const before = normalizeClientLeaves(block.children);
      if (operation.type === 'insert_text') {
        const at = operation.offset ?? operation.from ?? 0;
        block.children = replaceLeafRange(before, at, at, operation.text || '', operation.value);
        inverse = { type: 'delete_text', blockId: block.id, from: at, to: at + String(operation.text || '').length };
      } else if (operation.type === 'delete_text') {
        const removed = rangeText(before, operation.from ?? 0, operation.to ?? operation.from ?? 0);
        block.children = replaceLeafRange(before, operation.from ?? 0, operation.to ?? operation.from ?? 0, '');
        inverse = { type: 'insert_text', blockId: block.id, offset: operation.from ?? 0, text: removed };
      } else {
        const removed = rangeText(before, operation.from ?? 0, operation.to ?? operation.from ?? 0);
        block.children = replaceLeafRange(before, operation.from ?? 0, operation.to ?? operation.from ?? 0, operation.text || '', operation.value);
        inverse = {
          type: 'replace_text',
          blockId: block.id,
          from: operation.from ?? 0,
          to: (operation.from ?? 0) + String(operation.text || '').length,
          text: removed,
        };
      }
      blocks[index] = block;
      touched.add(String(block.id));
    }
  }

  if (operation.type === 'apply_mark' || operation.type === 'remove_mark') {
    const index = findIndex(operation.blockId);
    if (index !== -1 && Array.isArray(blocks[index].children)) {
      const block = { ...blocks[index] };
      block.children = transformMark(
        block.children,
        operation.from ?? 0,
        operation.to ?? blockText(block).length,
        operation.mark,
        operation.value,
        operation.type === 'remove_mark',
      );
      blocks[index] = block;
      touched.add(String(block.id));
      inverse = {
        type: operation.type === 'apply_mark' ? 'remove_mark' : 'apply_mark',
        blockId: block.id,
        from: operation.from,
        to: operation.to,
        mark: operation.mark,
        value: operation.value,
      };
    }
  }

  if (operation.type === 'split_block' && operation.blockId) {
    const index = findIndex(operation.blockId);
    if (index !== -1 && Array.isArray(blocks[index].children)) {
      const snapshot = clone(blocks);
      const current = clone(blocks[index]);
      const split = splitLeavesAt(current.children, operation.offset ?? 0);
      const left = { ...current, children: split.before };
      const right = {
        ...current,
        ...(clone(operation.block || {})),
        id: operation.block?.id || createClientId('blk'),
        type: operation.block?.type || current.type,
        children: split.after,
      };
      blocks.splice(index, 1, left, right);
      touched.add(String(left.id));
      touched.add(String(right.id));
      inverse = { type: 'replace_document', document: { ...clone(next), blocks: snapshot } };
    }
  }

  if (operation.type === 'merge_block' && operation.blockId) {
    const index = findIndex(operation.blockId);
    if (index > 0 && Array.isArray(blocks[index].children) && Array.isArray(blocks[index - 1].children)) {
      const snapshot = clone(blocks);
      const current = blocks[index];
      const previous = { ...blocks[index - 1] };
      previous.children = normalizeClientLeaves([...previous.children, ...current.children]);
      blocks[index - 1] = previous;
      blocks.splice(index, 1);
      touched.add(String(previous.id));
      touched.add(String(current.id));
      inverse = { type: 'replace_document', document: { ...clone(next), blocks: snapshot } };
    }
  }

  return { inverse, touched };
}

export function applyClientOperationDetailed(document, input, version = null) {
  if (!document || !input) return { document, operation: input, inverse: null, touchedBlockIds: [] };
  const operation = normalizeClientOperation(input);
  const next = clone(document);
  next.blocks = Array.isArray(next.blocks) ? next.blocks : [];
  next.meta = isPlainObject(next.meta) ? next.meta : {};

  const touched = new Set();
  const inverses = [];

  if (operation.type === 'batch') {
    for (const nestedInput of operation.operations || []) {
      const nested = normalizeClientOperation({ ...nestedInput, baseVersion: null });
      const result = applySingle(next, nested);
      if (result.inverse) inverses.unshift(result.inverse);
      for (const id of result.touched) touched.add(id);
    }
  } else {
    const result = applySingle(next, operation);
    if (result.inverse) inverses.push(result.inverse);
    for (const id of result.touched) touched.add(id);
  }

  if (!next.blocks.length) {
    const fallback = { id: createClientId('blk'), type: 'paragraph', children: [{ text: '' }] };
    next.blocks.push(fallback);
    touched.add(fallback.id);
  }

  next.version = nextVersion(document, version);
  next.updatedAt = new Date().toISOString();

  const inverse = inverses.length === 0
    ? null
    : (inverses.length === 1 ? inverses[0] : { type: 'batch', operations: inverses });

  return {
    document: next,
    operation,
    inverse,
    touchedBlockIds: Array.from(touched),
  };
}

export function applyClientOperation(document, operation, version = null) {
  return applyClientOperationDetailed(document, operation, version).document;
}
