import type { EditorBlock, EditorDocument, EditorLeaf, EditorOperation, EditorOperationResult } from './index.js';

export interface RawEditorStateSnapshot {
  document: EditorDocument;
  baseDocument: EditorDocument;
  pending: Array<{ operation: EditorOperation; status: string; attempts: number; error?: unknown }>;
  online: boolean;
  saving: boolean;
  conflict: boolean;
  error: unknown;
  [key: string]: unknown;
}

export class RawEditorState {
  constructor(document?: EditorDocument | null, options?: Record<string, unknown>);
  get(): EditorDocument;
  getBase(): EditorDocument;
  serverVersion(): number;
  pendingOperations(): EditorOperation[];
  snapshot(): RawEditorStateSnapshot;
  set(document: EditorDocument, options?: Record<string, unknown>): EditorDocument;
  setBase(document: EditorDocument, options?: Record<string, unknown>): EditorDocument;
  setOnline(online: boolean): void;
  enqueue(operation: EditorOperation, options?: Record<string, unknown>): EditorOperation;
  acknowledge(operationId: string, payload?: Partial<EditorOperationResult>): EditorDocument;
  reject(operationId: string, error: unknown, options?: Record<string, unknown>): void;
  discard(operationId: string): boolean;
  applyRemote(operation: EditorOperation, version?: number | null): EditorDocument;
  rebase(document: EditorDocument, options?: Record<string, unknown>): EditorDocument;
  createUndoOperation(): EditorOperation | null;
  createRedoOperation(): EditorOperation | null;
  subscribe(listener: (snapshot: RawEditorStateSnapshot) => void): () => void;
  block(blockId: string): EditorBlock | null;
}

export class OfflineOperationQueue extends EventTarget {
  constructor(options?: Record<string, unknown>);
  enqueue(operation: EditorOperation, options?: Record<string, unknown>): EditorOperation;
  remove(operationId: string): boolean;
  clear(): void;
  list(): EditorOperation[];
  size(): number;
  rebase(baseVersion: number): EditorOperation[];
  snapshot(): Record<string, unknown>;
}

export class ClientSchema {
  constructor(options?: Record<string, unknown>);
  registerBlock(type: string, definition: Record<string, unknown>): this;
  unregisterBlock(type: string): boolean;
  hasBlock(type: string): boolean;
  getBlock(type: string): Record<string, unknown> | null;
  normalizeBlock(block: Partial<EditorBlock>): EditorBlock;
  createBlock(type: string, options?: Record<string, unknown>): EditorBlock;
}

export class EditorRealtimeClient extends EventTarget {
  constructor(options?: Record<string, unknown>);
  connect(): Promise<this>;
  close(code?: number, reason?: string): void;
  join(documentId: string, options?: Record<string, unknown>): Promise<unknown>;
  leave(documentId?: string): void;
  operation(operation: EditorOperation, options?: Record<string, unknown>): Promise<EditorOperationResult>;
  cursor(payload: Record<string, unknown>): boolean;
  replay(fromVersion: number, options?: Record<string, unknown>): Promise<unknown>;
  send(type: string, payload?: unknown, options?: Record<string, unknown>): boolean;
  snapshot(): Record<string, unknown>;
}

export class EditorCodePreview extends HTMLElement {
  static observedAttributes: string[];
  source(): string;
  refresh(): this;
}

export class EditorCommandChain {
  focus(blockId?: string | null): this;
  insertBlock(type: string, options?: Record<string, unknown>): this;
  removeBlock(blockId: string): this;
  moveBlock(blockId: string, toIndex: number): this;
  toggleMark(mark: string, value?: unknown): this;
  undo(): this;
  redo(): this;
  save(): this;
  run(): Promise<unknown[]>;
}

export class RawEditor extends HTMLElement {
  static observedAttributes: string[];
  readonly state: RawEditorState;
  connectedCallback(): void;
  disconnectedCallback(): void;
  load(options?: Record<string, unknown>): Promise<EditorDocument>;
  queueOperation(operation: EditorOperation, options?: Record<string, unknown>): EditorOperation;
  flush(): Promise<void>;
  insertBlock(type?: string, options?: Record<string, unknown>): EditorOperation;
  removeBlock(blockId: string): EditorOperation | null;
  moveBlock(blockId: string, destination: number): EditorOperation | null;
  toggleMark(mark: string, value?: unknown): EditorOperation | null;
  toggleLink(url?: string | null): EditorOperation | null;
  undo(): EditorOperation | null;
  redo(): EditorOperation | null;
  createBlock(type?: string, options?: Record<string, unknown>): EditorBlock;
  focus(options?: FocusOptions): void;
  focus(blockId?: string | null, position?: 'start' | 'end' | number): boolean;
  getDocument(): EditorDocument;
  getCommittedDocument(): EditorDocument;
  getPendingOperations(): EditorOperation[];
  commands(): EditorCommandChain;
  setDocument(document: EditorDocument, options?: Record<string, unknown>): EditorDocument;
}

export function normalizeClientLeaves(children?: EditorLeaf[]): EditorLeaf[];
export function blockText(block: EditorBlock): string;
export function createClientId(prefix?: string): string;
export function operationEnvelope(operation: EditorOperation, options?: Record<string, unknown>): Record<string, unknown>;
export function normalizeClientOperation(input: EditorOperation, defaults?: Record<string, unknown>): EditorOperation;
export function updateBlockOperation(document: EditorDocument, blockId: string, patch: Record<string, unknown>): EditorOperation;
export function insertBlockOperation(document: EditorDocument, index: number, block: EditorBlock): EditorOperation;
export function removeBlockOperation(document: EditorDocument, blockId: string): EditorOperation;
export function moveBlockOperation(document: EditorDocument, blockId: string, toIndex: number): EditorOperation;
export function replaceDocumentOperation(document: EditorDocument, replacement: EditorDocument): EditorOperation;
export function setMetaOperation(document: EditorDocument, meta: Record<string, unknown>): EditorOperation;
export function setTitleOperation(document: EditorDocument, title: string): EditorOperation;
export function insertTextOperation(document: EditorDocument, blockId: string, offset: number, text: string, marks?: Record<string, unknown> | null): EditorOperation;
export function deleteTextOperation(document: EditorDocument, blockId: string, from: number, to: number): EditorOperation;
export function replaceTextOperation(document: EditorDocument, blockId: string, from: number, to: number, text: string, marks?: Record<string, unknown> | null): EditorOperation;
export function splitBlockOperation(document: EditorDocument, blockId: string, offset: number, block?: Partial<EditorBlock> | null): EditorOperation;
export function mergeBlockOperation(document: EditorDocument, blockId: string): EditorOperation;
export function applyMarkOperation(document: EditorDocument, blockId: string, from: number, to: number, mark: string, value?: unknown): EditorOperation;
export function removeMarkOperation(document: EditorDocument, blockId: string, from: number, to: number, mark: string): EditorOperation;
export function batchOperation(document: EditorDocument, operations: EditorOperation[]): EditorOperation;
export function applyClientOperationDetailed(document: EditorDocument, operation: EditorOperation, version?: number | null): EditorOperationResult;
export function applyClientOperation(document: EditorDocument, operation: EditorOperation, version?: number | null): EditorDocument;
export const operations: Record<string, (...args: any[]) => unknown>;
