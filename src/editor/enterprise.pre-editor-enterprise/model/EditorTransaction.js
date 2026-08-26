import { deepFreeze, insertBlock, moveBlock, removeBlock, updateBlock } from './DocumentTree.js';

export class EditorTransactionError extends Error {
  constructor(message, details = undefined) {
    super(message);
    this.name = 'EditorTransactionError';
    this.code = 'ERR_EDITOR_TRANSACTION';
    this.details = details;
  }
}

const OPERATIONS = new Set(['block.insert', 'block.remove', 'block.move', 'block.update', 'text.replace', 'document.meta']);

function freezeOperation(operation) {
  if (!operation || typeof operation !== 'object') throw new EditorTransactionError('Operation must be an object.');
  if (!OPERATIONS.has(operation.type)) throw new EditorTransactionError(`Unsupported operation "${operation.type}".`);
  return deepFreeze({ ...operation });
}

export class EditorTransaction {
  #operations;
  #meta;

  constructor({ id, baseVersion = 0, clientId = null, userId = null, timestamp = Date.now(), operations = [], meta = {} } = {}) {
    if (typeof id !== 'string' || !id) throw new EditorTransactionError('Transaction id is required.');
    if (!Number.isSafeInteger(baseVersion) || baseVersion < 0) throw new EditorTransactionError('baseVersion must be a non-negative integer.');
    this.id = id;
    this.baseVersion = baseVersion;
    this.clientId = clientId;
    this.userId = userId;
    this.timestamp = timestamp;
    this.#operations = Object.freeze(operations.map(freezeOperation));
    this.#meta = deepFreeze({ ...meta });
    Object.freeze(this);
  }

  get operations() { return this.#operations; }
  get meta() { return this.#meta; }

  append(operation) {
    return new EditorTransaction({ ...this.toJSON(), operations: [...this.#operations, operation] });
  }

  withMeta(key, value) {
    return new EditorTransaction({ ...this.toJSON(), meta: { ...this.#meta, [key]: value } });
  }

  apply(document) {
    let next=document;
    for (const operation of this.#operations) next=applyEditorOperation(next,operation);
    return next;
  }

  toJSON() {
    return {
      id: this.id, baseVersion: this.baseVersion, clientId: this.clientId, userId: this.userId,
      timestamp: this.timestamp, operations: this.#operations, meta: this.#meta,
    };
  }

  static from(value) { return value instanceof EditorTransaction ? value : new EditorTransaction(value); }
}

export function applyEditorOperation(document, operation) {
  switch (operation.type) {
    case 'block.insert':
      return insertBlock(document,{parentId:operation.parentId??null,index:operation.index,block:operation.block});
    case 'block.remove':
      return removeBlock(document,operation.blockId);
    case 'block.move':
      return moveBlock(document,operation.blockId,{parentId:operation.parentId??null,index:operation.index});
    case 'block.update':
      return updateBlock(document,operation.blockId,(block)=>({ ...block, ...operation.patch, id:block.id }));
    case 'text.replace':
      return updateBlock(document,operation.blockId,(block)=>{
        const text=typeof block.text==='string'?block.text:'';
        const from=Math.max(0,Math.min(operation.from??0,text.length));
        const to=Math.max(from,Math.min(operation.to??from,text.length));
        return { ...block, text:text.slice(0,from)+String(operation.text??'')+text.slice(to) };
      });
    case 'document.meta':
      return deepFreeze({ ...document, meta:{ ...(document.meta??{}), ...(operation.patch??{}) } });
    default:
      throw new EditorTransactionError(`Unsupported operation "${operation.type}".`);
  }
}
