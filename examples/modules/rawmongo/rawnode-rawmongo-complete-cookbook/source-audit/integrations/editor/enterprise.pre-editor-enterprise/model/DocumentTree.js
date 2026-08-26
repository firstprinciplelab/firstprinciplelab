/**
 * Immutable utilities for RawNode Editor protocol-v3 documents.
 *
 * A document owns a top-level `blocks` array. Any block may own nested
 * `children`. Identity is ID based; numeric indexes are never persisted as
 * collaboration identities.
 */
const BLOCK_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,127}$/;

export class EditorDocumentError extends Error {
  constructor(message, details = undefined) {
    super(message);
    this.name = 'EditorDocumentError';
    this.code = 'ERR_EDITOR_DOCUMENT';
    this.details = details;
  }
}

export function cloneValue(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  if (Array.isArray(value)) return value.map(cloneValue);
  if (value && typeof value === 'object') {
    const out = Object.create(Object.getPrototypeOf(value) === null ? null : Object.prototype);
    for (const [key, item] of Object.entries(value)) out[key] = cloneValue(item);
    return out;
  }
  return value;
}

export function deepFreeze(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export function createDocument(input = {}) {
  const doc = {
    version: Number.isSafeInteger(input.version) ? input.version : 3,
    id: input.id ?? null,
    title: typeof input.title === 'string' ? input.title : '',
    blocks: Array.isArray(input.blocks) ? cloneValue(input.blocks) : [],
    meta: input.meta && typeof input.meta === 'object' ? cloneValue(input.meta) : {},
  };
  assertDocument(doc);
  return deepFreeze(doc);
}

export function assertDocument(document, { maxDepth = 64, maxBlocks = 100_000 } = {}) {
  if (!document || typeof document !== 'object') {
    throw new EditorDocumentError('Document must be an object.');
  }
  if (!Array.isArray(document.blocks)) {
    throw new EditorDocumentError('Document.blocks must be an array.');
  }

  const ids = new Set();
  let count = 0;
  const stack = document.blocks.map((block) => ({ block, depth: 0 })).reverse();
  while (stack.length) {
    const { block, depth } = stack.pop();
    count += 1;
    if (count > maxBlocks) throw new EditorDocumentError('Document exceeds block limit.', { maxBlocks });
    if (depth > maxDepth) throw new EditorDocumentError('Document exceeds nesting limit.', { maxDepth });
    assertBlock(block);
    if (ids.has(block.id)) throw new EditorDocumentError(`Duplicate block id "${block.id}".`, { id: block.id });
    ids.add(block.id);
    if (block.children !== undefined) {
      if (!Array.isArray(block.children)) {
        throw new EditorDocumentError(`Block "${block.id}" children must be an array.`);
      }
      for (let index = block.children.length - 1; index >= 0; index -= 1) {
        stack.push({ block: block.children[index], depth: depth + 1 });
      }
    }
  }
  return document;
}

export function assertBlock(block) {
  if (!block || typeof block !== 'object' || Array.isArray(block)) {
    throw new EditorDocumentError('Each block must be an object.');
  }
  if (typeof block.id !== 'string' || !BLOCK_ID.test(block.id)) {
    throw new EditorDocumentError('Block.id must be a stable, URL-safe identifier.', { id: block.id });
  }
  if (typeof block.type !== 'string' || !block.type.trim()) {
    throw new EditorDocumentError(`Block "${block.id}" must have a type.`);
  }
  if (block.attrs !== undefined && (!block.attrs || typeof block.attrs !== 'object' || Array.isArray(block.attrs))) {
    throw new EditorDocumentError(`Block "${block.id}" attrs must be an object.`);
  }
  if (block.text !== undefined && typeof block.text !== 'string') {
    throw new EditorDocumentError(`Block "${block.id}" text must be a string.`);
  }
  if (block.marks !== undefined && !Array.isArray(block.marks)) {
    throw new EditorDocumentError(`Block "${block.id}" marks must be an array.`);
  }
  return block;
}

export function *walkBlocks(documentOrBlocks) {
  const roots = Array.isArray(documentOrBlocks) ? documentOrBlocks : documentOrBlocks?.blocks;
  if (!Array.isArray(roots)) return;
  const stack = roots.map((block, index) => ({ block, parentId: null, index, depth: 0 })).reverse();
  while (stack.length) {
    const entry = stack.pop();
    yield entry;
    const children = entry.block.children;
    if (!Array.isArray(children)) continue;
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push({ block: children[index], parentId: entry.block.id, index, depth: entry.depth + 1 });
    }
  }
}

export function findBlock(document, blockId) {
  for (const entry of walkBlocks(document)) if (entry.block.id === blockId) return entry;
  return null;
}

function rewriteChildren(blocks, targetId, transform) {
  let changed = false;
  const next = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.id === targetId) {
      const replacement = transform(block, index);
      if (replacement === null) changed = true;
      else if (Array.isArray(replacement)) { next.push(...replacement); changed = true; }
      else { next.push(replacement); changed ||= replacement !== block; }
      continue;
    }
    if (Array.isArray(block.children)) {
      const nested = rewriteChildren(block.children, targetId, transform);
      if (nested.changed) {
        next.push({ ...block, children: nested.blocks });
        changed = true;
        continue;
      }
    }
    next.push(block);
  }
  return { blocks: changed ? next : blocks, changed };
}

export function updateBlock(document, blockId, updater) {
  if (typeof updater !== 'function') throw new TypeError('updater must be a function.');
  const result = rewriteChildren(document.blocks, blockId, (block) => {
    const updated = updater(cloneValue(block));
    if (!updated || updated.id !== block.id) throw new EditorDocumentError('Block updates must preserve identity.');
    assertBlock(updated);
    return updated;
  });
  if (!result.changed) throw new EditorDocumentError(`Unknown block "${blockId}".`, { blockId });
  return deepFreeze({ ...document, blocks: result.blocks });
}

export function removeBlock(document, blockId) {
  const result = rewriteChildren(document.blocks, blockId, () => null);
  if (!result.changed) throw new EditorDocumentError(`Unknown block "${blockId}".`, { blockId });
  return deepFreeze({ ...document, blocks: result.blocks });
}

function insertInto(blocks, parentId, index, block) {
  const bounded = Math.max(0, Math.min(Number.isSafeInteger(index) ? index : blocks.length, blocks.length));
  if (parentId === null || parentId === undefined) {
    const next=blocks.slice(); next.splice(bounded,0,block); return { blocks: next, changed: true };
  }
  return rewriteChildren(blocks, parentId, (parent) => {
    const children=Array.isArray(parent.children)?parent.children:[];
    const at=Math.max(0,Math.min(Number.isSafeInteger(index)?index:children.length,children.length));
    const next=children.slice(); next.splice(at,0,block);
    return { ...parent, children: next };
  });
}

export function insertBlock(document, { parentId = null, index, block }) {
  assertBlock(block);
  if (findBlock(document, block.id)) throw new EditorDocumentError(`Block "${block.id}" already exists.`);
  const copy=cloneValue(block);
  const result=insertInto(document.blocks,parentId,index,copy);
  if (!result.changed) throw new EditorDocumentError(`Unknown parent block "${parentId}".`, { parentId });
  return deepFreeze({ ...document, blocks: result.blocks });
}

export function moveBlock(document, blockId, { parentId = null, index } = {}) {
  const entry=findBlock(document,blockId);
  if (!entry) throw new EditorDocumentError(`Unknown block "${blockId}".`, { blockId });
  if (parentId === blockId) throw new EditorDocumentError('A block cannot be its own parent.');
  const descendants=new Set();
  for (const nested of walkBlocks(entry.block.children ?? [])) descendants.add(nested.block.id);
  if (parentId && descendants.has(parentId)) throw new EditorDocumentError('A block cannot be moved into its descendant.');
  const without=removeBlock(document,blockId);
  return insertBlock(without,{parentId,index,block:entry.block});
}

export function mapBlocks(document, mapper) {
  if (typeof mapper !== 'function') throw new TypeError('mapper must be a function.');
  const visit=(blocks,parentId=null,depth=0)=>blocks.map((block,index)=>{
    const withChildren=Array.isArray(block.children)
      ? { ...block, children: visit(block.children,block.id,depth+1) }
      : block;
    const next=mapper(withChildren,{parentId,index,depth});
    if (!next) throw new EditorDocumentError('mapBlocks() may not return an empty block.');
    assertBlock(next); return next;
  });
  const next={...document,blocks:visit(document.blocks)};
  assertDocument(next); return deepFreeze(next);
}

export function flattenDocument(document) {
  return Array.from(walkBlocks(document), ({ block, parentId, index, depth }) => ({ block, parentId, index, depth }));
}
