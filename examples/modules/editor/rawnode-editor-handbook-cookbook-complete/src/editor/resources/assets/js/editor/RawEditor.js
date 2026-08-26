'use strict';

import { EditorCodePreview } from './components/EditorCodePreview.js';
import { RawEditorState } from './RawEditorState.js';
import {
  applyMarkOperation,
  blockText,
  createClientId,
  insertBlockOperation,
  mergeBlockOperation,
  moveBlockOperation,
  normalizeClientLeaves,
  operationEnvelope,
  removeBlockOperation,
  removeMarkOperation,
  setTitleOperation,
  splitBlockOperation,
  updateBlockOperation,
} from './operations.js';
import { EditorRealtimeClient } from './EditorRealtimeClient.js';
import { OfflineOperationQueue } from './transport/OfflineOperationQueue.js';
import { KeyedRenderer } from './rendering/KeyedRenderer.js';
import {
  captureEditorSelection,
  restoreEditorSelection,
  selectionOffsetsForBlock,
} from './rendering/SelectionPreserver.js';
import { ClientSchema } from './schema/ClientSchema.js';

if (typeof customElements !== 'undefined' && !customElements.get('docs-code')) {
  customElements.define('docs-code', EditorCodePreview);
}

const DEFAULTS = Object.freeze({
  autosaveDebounceMs: 450,
  protocolVersion: 2,
  requestTimeoutMs: 20_000,
  maxQueueOperations: 1_000,
  maxQueueBytes: 2 * 1024 * 1024,
  persistOffline: true,
  realtimeOperations: true,
  conflictRetries: 3,
  placeholder: 'Start writing…',
  showTitle: false,
  titlePlaceholder: 'Untitled document',
  readonly: false,
});

function globalConfig() {
  return typeof window !== 'undefined' && window.RawNodeEditor && typeof window.RawNodeEditor === 'object'
    ? window.RawNodeEditor
    : {};
}

function boolAttribute(element, name, fallback = false) {
  if (!element.hasAttribute(name)) return fallback;
  const value = element.getAttribute(name);
  if (value == null || value === '') return true;
  return !['0', 'false', 'no', 'off', 'disabled'].includes(String(value).toLowerCase());
}

function intAttribute(element, name, fallback) {
  const number = Number(element.getAttribute(name));
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function cssEscape(value) {
  if (globalThis.CSS?.escape) return CSS.escape(String(value));
  return String(value).replace(/[^a-zA-Z0-9_-]/g, (character) => `\\${character.codePointAt(0).toString(16)} `);
}

function safeUrl(value) {
  let input = String(value ?? '').trim().replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
  for (let pass = 0; pass < 3; pass++) {
    try {
      const decoded = decodeURIComponent(input);
      if (decoded === input) break;
      input = decoded;
    } catch { break; }
  }
  const compact = input.replace(/[\s\u00A0]+/g, '');
  if (/^(?:javascript|vbscript|file|filesystem|blob):/i.test(compact)) return '';
  if (/^data:/i.test(compact) && !/^data:image\/(?:png|gif|jpe?g|webp|avif);base64,/i.test(compact)) return '';
  return String(value ?? '').trim();
}

function hashValue(value) {
  let hash = 2166136261;
  const text = JSON.stringify(value);
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function createElement(tag, attributes = {}) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value == null || value === false) continue;
    if (name === 'class') element.className = String(value);
    else if (name === 'text') element.textContent = String(value);
    else if (name in element && !name.startsWith('aria-') && !name.startsWith('data-')) {
      try { element[name] = value; } catch { element.setAttribute(name, String(value)); }
    } else element.setAttribute(name, value === true ? '' : String(value));
  }
  return element;
}

function marksFromElement(element, inherited) {
  const marks = { ...inherited };
  const tag = element.tagName?.toLowerCase();
  if (tag === 'strong' || tag === 'b') marks.bold = true;
  if (tag === 'em' || tag === 'i') marks.italic = true;
  if (tag === 'code') marks.code = true;
  if (tag === 'a') {
    const href = safeUrl(element.getAttribute('href') || '');
    if (href) {
      marks.link = href;
      marks.href = href;
    }
  }
  if (element.dataset?.rnMark) marks[element.dataset.rnMark] = element.dataset.rnMarkValue || true;
  return marks;
}

function extractLeaves(editable) {
  const leaves = [];

  const append = (text, marks) => {
    if (!text) return;
    const leaf = { text, ...marks };
    const previous = leaves[leaves.length - 1];
    const previousMarks = previous && Object.keys(previous).filter((key) => key !== 'text').sort();
    const currentMarks = Object.keys(leaf).filter((key) => key !== 'text').sort();
    const same = previous && previousMarks.length === currentMarks.length
      && previousMarks.every((key, index) => key === currentMarks[index] && previous[key] === leaf[key]);
    if (same) previous.text += text;
    else leaves.push(leaf);
  };

  const walk = (node, marks = {}) => {
    if (node.nodeType === Node.TEXT_NODE) {
      append(node.nodeValue || '', marks);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node;
    if (element.tagName === 'BR') {
      append('\n', marks);
      return;
    }
    const nextMarks = marksFromElement(element, marks);
    const blockLike = ['DIV', 'P'].includes(element.tagName);
    const lengthBefore = leaves.reduce((sum, leaf) => sum + leaf.text.length, 0);
    for (const child of element.childNodes) walk(child, nextMarks);
    if (blockLike && element !== editable) {
      const lengthAfter = leaves.reduce((sum, leaf) => sum + leaf.text.length, 0);
      if (lengthAfter > lengthBefore && !String(leaves[leaves.length - 1]?.text || '').endsWith('\n')) append('\n', marks);
    }
  };

  for (const child of editable.childNodes) walk(child, {});
  if (leaves.length && leaves[leaves.length - 1].text.endsWith('\n')) {
    leaves[leaves.length - 1].text = leaves[leaves.length - 1].text.replace(/\n$/, '');
  }
  return normalizeClientLeaves(leaves);
}

function renderLeaf(leaf) {
  let node = document.createTextNode(String(leaf?.text || ''));
  const wrap = (tag, attributes = {}) => {
    const element = createElement(tag, attributes);
    element.appendChild(node);
    node = element;
  };
  if (leaf?.code) wrap('code');
  if (leaf?.italic) wrap('em');
  if (leaf?.bold) wrap('strong');
  const href = safeUrl(leaf?.link || leaf?.href || '');
  if (href) wrap('a', { href, rel: 'noopener noreferrer' });
  const holder = createElement('span', { 'data-rn-leaf': '' });
  holder.appendChild(node);
  return holder;
}

function renderLeaves(editable, children) {
  const fragment = document.createDocumentFragment();
  for (const leaf of normalizeClientLeaves(children)) fragment.appendChild(renderLeaf(leaf));
  editable.replaceChildren(fragment);
}

function responseError(response, payload) {
  const source = payload?.error || payload || {};
  const error = new Error(source.message || `Editor request failed with status ${response.status}.`);
  error.name = source.name || 'EditorClientError';
  error.code = source.code || `EDITOR_HTTP_${response.status}`;
  error.status = source.status || response.status;
  error.details = source.details || null;
  error.payload = payload;
  error.retryable = response.status >= 500 || response.status === 408 || response.status === 429;
  return error;
}

function caretAtEnd(element) {
  const selection = document.getSelection?.();
  if (!selection || !element) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
  element.focus({ preventScroll: true });
}

class EditorCommandChain {
  constructor(editor) {
    this.editor = editor;
    this.steps = [];
  }

  focus(blockId = null) { this.steps.push(() => this.editor.focus(blockId)); return this; }
  insertBlock(type, options = {}) { this.steps.push(() => this.editor.insertBlock(type, options)); return this; }
  removeBlock(blockId) { this.steps.push(() => this.editor.removeBlock(blockId)); return this; }
  moveBlock(blockId, toIndex) { this.steps.push(() => this.editor.moveBlock(blockId, toIndex)); return this; }
  toggleMark(mark, value = true) { this.steps.push(() => this.editor.toggleMark(mark, value)); return this; }
  undo() { this.steps.push(() => this.editor.undo()); return this; }
  redo() { this.steps.push(() => this.editor.redo()); return this; }
  save() { this.steps.push(() => this.editor.flush()); return this; }

  async run() {
    let result;
    for (const step of this.steps.splice(0)) result = await step();
    return result;
  }
}

const HTMLElementBase = typeof HTMLElement === 'undefined' ? class {} : HTMLElement;

export class RawEditor extends HTMLElementBase {
  static get observedAttributes() {
    return [
      'document-id', 'doc', 'endpoint', 'readonly', 'realtime', 'realtime-url', 'actor-id',
      'autosave-debounce', 'offline', 'placeholder', 'show-title', 'protocol-version',
    ];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open', delegatesFocus: true });

    this.clientId = createClientId('client');
    this.clientSequence = 0;
    this.documentId = '';
    this.endpoint = '';
    this.actorId = '';
    this.config = { ...DEFAULTS };
    this.readonly = false;
    this.realtimeEnabled = false;
    this.realtimeUrl = '';

    this.state = new RawEditorState(null);
    this.queue = null;
    this.realtimeClient = null;
    this.schema = null;
    this.renderer = null;

    this._unsubscribe = null;
    this._loadController = null;
    this._loadSequence = 0;
    this._flushActive = false;
    this._flushAgain = false;
    this._retryTimer = null;
    this._saveTimers = new Map();
    this._compositionBlocks = new Set();
    this._renderScheduled = false;
    this._mounted = false;
    this._destroyed = false;
    this._eventAbort = null;
    this._pendingFocus = null;
    this._remoteCursors = new Map();

    this._onOnline = () => {
      this.state.setOnline(true);
      this.flush();
    };
    this._onOffline = () => this.state.setOnline(false);
    this._onSelectionChange = () => this._broadcastSelection();
  }

  connectedCallback() {
    this._destroyed = false;
    this._configure();
    this._mount();
    this._installListeners();

    this.queue = new OfflineOperationQueue({
      maxOperations: this.config.maxQueueOperations,
      maxBytes: this.config.maxQueueBytes,
      persist: this.config.persistOffline,
      storageKey: `rawnode:editor:${this.documentId}:pending:v2`,
      overflow: 'reject',
    });

    this.queue.addEventListener('overflow', (event) => {
      this._announce('The offline edit queue is full. Save or reconnect before continuing.');
      this._emit('raw-editor:error', { error: event.detail?.error || event.detail });
    });

    this._unsubscribe = this.state.subscribe((_document, snapshot) => this._scheduleRender(snapshot));
    window.addEventListener('online', this._onOnline);
    window.addEventListener('offline', this._onOffline);
    document.addEventListener('selectionchange', this._onSelectionChange);
    this.load();
  }

  disconnectedCallback() {
    this._destroyed = true;
    this._loadController?.abort();
    this._loadController = null;
    this._clearSaveTimers();
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._retryTimer = null;
    this.queue?.persistNow?.();
    this.realtimeClient?.close?.();
    this.realtimeClient = null;
    this._unsubscribe?.();
    this._unsubscribe = null;
    this._eventAbort?.abort();
    this._eventAbort = null;
    window.removeEventListener('online', this._onOnline);
    window.removeEventListener('offline', this._onOffline);
    document.removeEventListener('selectionchange', this._onSelectionChange);
  }

  attributeChangedCallback(name, previous, next) {
    if (!this.isConnected || previous === next) return;
    const oldDocumentId = this.documentId;
    this._configure();

    if (['document-id', 'doc', 'endpoint'].includes(name) && oldDocumentId !== this.documentId) {
      this._clearSaveTimers();
      this.queue?.persistNow?.();
      this.realtimeClient?.close?.();
      this.realtimeClient = null;
      this.queue = new OfflineOperationQueue({
        maxOperations: this.config.maxQueueOperations,
        maxBytes: this.config.maxQueueBytes,
        persist: this.config.persistOffline,
        storageKey: `rawnode:editor:${this.documentId}:pending:v2`,
      });
      this.load();
      return;
    }

    if (name === 'realtime' || name === 'realtime-url') {
      this.realtimeClient?.close?.();
      this.realtimeClient = null;
      this._setupRealtime();
    }

    this._scheduleRender(this.state.snapshot());
  }

  _configure() {
    const global = globalConfig();
    this.documentId = this.getAttribute('document-id') || this.getAttribute('doc') || this.documentId || 'demo';
    this.endpoint = this.getAttribute('endpoint') || `${global.endpointPrefix || '/api/editor'}/${encodeURIComponent(this.documentId)}`;
    this.actorId = this.getAttribute('actor-id') || global.actorId || this.clientId;
    this.readonly = boolAttribute(this, 'readonly', global.readonly ?? DEFAULTS.readonly);
    this.realtimeEnabled = boolAttribute(this, 'realtime', global.realtime === true);
    this.realtimeUrl = this.getAttribute('realtime-url') || global.realtimeUrl || '';
    this.config = {
      ...DEFAULTS,
      ...(global.client || {}),
      autosaveDebounceMs: intAttribute(this, 'autosave-debounce', global.autosaveDebounceMs || DEFAULTS.autosaveDebounceMs),
      protocolVersion: intAttribute(this, 'protocol-version', global.protocolVersion || DEFAULTS.protocolVersion),
      persistOffline: boolAttribute(this, 'offline', global.persistOffline ?? DEFAULTS.persistOffline),
      placeholder: this.getAttribute('placeholder') || global.placeholder || DEFAULTS.placeholder,
      showTitle: boolAttribute(this, 'show-title', global.showTitle ?? DEFAULTS.showTitle),
    };
  }

  _mount() {
    if (this._mounted) return;
    this.shadowRoot.innerHTML = `${this.styles()}
      <section class="rn-editor-shell" part="shell" aria-busy="true">
        <header class="rn-editor-header">
          <input class="rn-editor-title" data-rn-edit="title" type="text" maxlength="512" aria-label="Document title">
          <div class="rn-editor-toolbar" part="toolbar" role="toolbar" aria-label="Editor tools">
            <div class="rn-editor-toolbar-group">
              <button type="button" data-rn-command="undo" title="Undo (Ctrl/⌘+Z)" aria-label="Undo">↶</button>
              <button type="button" data-rn-command="redo" title="Redo (Ctrl/⌘+Shift+Z)" aria-label="Redo">↷</button>
            </div>
            <div class="rn-editor-toolbar-group">
              <button type="button" data-rn-command="bold" title="Bold (Ctrl/⌘+B)" aria-label="Bold"><strong>B</strong></button>
              <button type="button" data-rn-command="italic" title="Italic (Ctrl/⌘+I)" aria-label="Italic"><em>I</em></button>
              <button type="button" data-rn-command="code-mark" title="Inline code" aria-label="Inline code">&lt;/&gt;</button>
              <button type="button" data-rn-command="link" title="Link (Ctrl/⌘+K)" aria-label="Add link">Link</button>
            </div>
            <div class="rn-editor-toolbar-group rn-editor-add-group">
              <button type="button" data-rn-add="paragraph">Paragraph</button>
              <button type="button" data-rn-add="heading">Heading</button>
              <button type="button" data-rn-add="quote">Quote</button>
              <button type="button" data-rn-add="code">Code</button>
              <button type="button" data-rn-add="image">Image</button>
            </div>
            <span class="rn-editor-status" data-rn-status aria-live="polite"></span>
          </div>
        </header>
        <div class="rn-editor-banner" data-rn-banner hidden></div>
        <div class="rn-editor-canvas" part="canvas" data-rn-canvas role="textbox" aria-multiline="true"></div>
        <div class="rn-editor-loading" data-rn-loading>Loading editor…</div>
        <div class="rn-editor-announcer" data-rn-announcer aria-live="assertive" aria-atomic="true"></div>
      </section>`;

    this._shell = this.shadowRoot.querySelector('.rn-editor-shell');
    this._toolbar = this.shadowRoot.querySelector('.rn-editor-toolbar');
    this._titleInput = this.shadowRoot.querySelector('.rn-editor-title');
    this._status = this.shadowRoot.querySelector('[data-rn-status]');
    this._banner = this.shadowRoot.querySelector('[data-rn-banner]');
    this._canvas = this.shadowRoot.querySelector('[data-rn-canvas]');
    this._loading = this.shadowRoot.querySelector('[data-rn-loading]');
    this._announcer = this.shadowRoot.querySelector('[data-rn-announcer]');

    this.schema = this._createSchema();
    this.renderer = new KeyedRenderer({
      shadowRoot: this.shadowRoot,
      canvas: this._canvas,
      createBlock: (block, index, context) => this.schema.create(block, { editor: this, index, ...context }),
      updateBlock: (element, block, index, context) => this.schema.update(element, block, { editor: this, index, ...context }),
    });
    this._mounted = true;
  }

  _createSchema() {
    const schema = new ClientSchema({ duplicate: 'replace' });
    for (const type of ['paragraph', 'heading', 'quote']) {
      schema.registerBlock(type, {
        create: (block) => this._createTextBlock(block),
        update: (element, block, context) => this._updateTextBlock(element, block, context),
      });
    }
    schema.registerBlock('code', {
      create: (block) => this._createCodeBlock(block),
      update: (element, block, context) => this._updateCodeBlock(element, block, context),
    });
    schema.registerBlock('image', {
      create: (block) => this._createImageBlock(block),
      update: (element, block, context) => this._updateImageBlock(element, block, context),
    });
    schema.registerBlock('unknown', {
      create: (block) => this._createUnknownBlock(block),
      update: (element, block) => this._updateUnknownBlock(element, block),
    });
    for (const name of ['bold', 'italic', 'code', 'link']) schema.registerMark(name);

    const extensions = globalConfig().blocks;
    if (extensions && typeof extensions === 'object') {
      for (const [type, definition] of Object.entries(extensions)) {
        try { schema.registerBlock(type, definition); }
        catch (error) { console.error(`[raw-editor] failed to register client block ${type}`, error); }
      }
    }
    return schema.compile();
  }

  _installListeners() {
    this._eventAbort?.abort();
    this._eventAbort = new AbortController();
    const signal = this._eventAbort.signal;

    this.shadowRoot.addEventListener('click', (event) => this._onClick(event), { signal });
    this.shadowRoot.addEventListener('input', (event) => this._onInput(event), { signal });
    this.shadowRoot.addEventListener('change', (event) => this._onInput(event), { signal });
    this.shadowRoot.addEventListener('keydown', (event) => this._onKeydown(event), { signal });
    this.shadowRoot.addEventListener('compositionstart', (event) => {
      const block = event.target.closest?.('[data-block-id]');
      if (block) this._compositionBlocks.add(block.dataset.blockId);
    }, { signal });
    this.shadowRoot.addEventListener('compositionend', (event) => {
      const block = event.target.closest?.('[data-block-id]');
      if (block) {
        this._compositionBlocks.delete(block.dataset.blockId);
        this._captureTextEdit(event.target, block.dataset.blockId);
      }
    }, { signal });
    this.shadowRoot.addEventListener('paste', (event) => this._onPaste(event), { signal });
  }

  async load(options = {}) {
    const sequence = ++this._loadSequence;
    this._loadController?.abort();
    this._loadController = new AbortController();
    this.state.setStatus({ phase: 'loading', error: null });
    this._shell?.setAttribute('aria-busy', 'true');

    try {
      const response = await fetch(this.endpoint, {
        method: 'GET',
        headers: this._headers({ accept: 'application/json' }),
        signal: this._loadController.signal,
        credentials: globalConfig().credentials || 'same-origin',
      });
      const payload = await this._readPayload(response);
      if (!response.ok || payload?.ok === false) throw responseError(response, payload);
      if (sequence !== this._loadSequence || this._destroyed) return null;

      const document = payload.document;
      if (!document) throw new Error('Editor response did not contain a document.');
      this.documentId = String(document.id || this.documentId);
      this.state.set(document);

      const restored = this.queue?.list?.().filter((operation) => !operation.documentId || operation.documentId === this.documentId) || [];
      if (restored.length) {
        this.queue.replace(restored);
        this.queue.rebase(document.version, document.id);
        this.state.replacePending(this.queue.list());
        this.state.setStatus({ phase: navigator.onLine === false ? 'offline' : 'saving' });
      }

      this._shell?.setAttribute('aria-busy', 'false');
      this._setupRealtime();
      this._emit('raw-editor:loaded', { document: this.state.get(), restoredOperations: restored.length });
      if (restored.length) this.flush();
      return this.state.get();
    } catch (error) {
      if (error?.name === 'AbortError') return null;
      this.state.setStatus({ phase: 'error', error });
      this._renderFatal(error);
      this._emit('raw-editor:error', { error });
      return null;
    }
  }

  async _fetchLatest() {
    const response = await fetch(this.endpoint, {
      headers: this._headers({ accept: 'application/json', 'cache-control': 'no-cache' }),
      credentials: globalConfig().credentials || 'same-origin',
    });
    const payload = await this._readPayload(response);
    if (!response.ok || payload?.ok === false) throw responseError(response, payload);
    return payload.document;
  }

  _headers(extra = {}) {
    const configured = typeof globalConfig().headers === 'function'
      ? globalConfig().headers(this)
      : (globalConfig().headers || {});
    return { ...configured, ...extra };
  }

  async _readPayload(response) {
    const type = response.headers.get('content-type') || '';
    if (type.includes('application/json')) return response.json();
    const text = await response.text();
    try { return JSON.parse(text); }
    catch { return { ok: response.ok, error: { message: text || response.statusText } }; }
  }

  queueOperation(input, options = {}) {
    if (this.readonly || !input) return null;
    const operation = {
      ...input,
      actorId: input.actorId || this.actorId,
      clientId: this.clientId,
      clientSequence: ++this.clientSequence,
      protocolVersion: this.config.protocolVersion,
    };
    const queued = this.state.enqueue(operation, {
      coalesceKey: options.coalesceKey,
      recordHistory: options.recordHistory !== false,
    });
    try {
      this.queue.enqueue(queued, { coalesceKey: options.coalesceKey });
    } catch (error) {
      this.state.discard(queued.id);
      this._emit('raw-editor:error', { error });
      throw error;
    }

    this._emit('raw-editor:change', {
      document: this.state.get(),
      operation: queued,
      pending: this.queue.length,
    });

    if (options.immediate) this.flush();
    else this._scheduleFlush(options.coalesceKey || queued.id, options.delayMs ?? this.config.autosaveDebounceMs);
    return queued;
  }

  _scheduleFlush(key, delayMs) {
    const name = String(key || 'default');
    const existing = this._saveTimers.get(name);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this._saveTimers.delete(name);
      this.flush();
    }, Math.max(0, Number(delayMs) || 0));
    this._saveTimers.set(name, timer);
  }

  _clearSaveTimers() {
    for (const timer of this._saveTimers.values()) clearTimeout(timer);
    this._saveTimers.clear();
  }

  async flush() {
    if (this.readonly || !this.queue?.length) return { pending: this.queue?.length || 0 };
    if (navigator.onLine === false) {
      this.state.setOnline(false);
      return { pending: this.queue.length, offline: true };
    }
    if (this._flushActive) {
      this._flushAgain = true;
      return { pending: this.queue.length };
    }

    this._clearSaveTimers();
    this._flushActive = true;
    this._flushAgain = false;

    try {
      while (this.queue.length && navigator.onLine !== false) {
        const entry = this.queue.next();
        if (!entry) break;
        this.queue.markSending(entry.id);
        this.state.markSending(entry.id);

        try {
          const payload = await this._transmit(entry.operation);
          this.queue.remove(entry.id, 'acknowledged');
          this.state.acknowledge(entry.id, payload);
          this._emit('raw-editor:saved', {
            operation: payload.operation || entry.operation,
            document: this.state.get(),
            duplicate: payload.duplicate === true,
          });
        } catch (error) {
          const conflict = error.status === 409 || error.code === 'EDITOR_VERSION_CONFLICT';
          if (conflict) {
            const resolved = await this._resolveConflict(entry, error);
            if (resolved) continue;
          }

          if (this._retryable(error)) {
            const delay = Math.min(15_000, 250 * (2 ** Math.min(entry.attempts, 6)));
            this.queue.markQueued(entry.id, { error, nextAttemptAt: Date.now() + delay });
            this.state.reject(entry.id, error, { retry: true });
            this._scheduleRetry(delay);
            break;
          }

          this.queue.remove(entry.id, 'rejected');
          this.state.discard(entry.id);
          this.state.reject(entry.id, error, { retry: false });
          this._announce(error.message || 'An edit could not be saved.');
          this._emit('raw-editor:operation-error', { error, operation: entry.operation });
        }
      }
    } finally {
      this._flushActive = false;
      if (this._flushAgain && this.queue.length) queueMicrotask(() => this.flush());
    }

    return { pending: this.queue.length, document: this.state.get() };
  }

  _scheduleRetry(delay) {
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null;
      this.flush();
    }, delay);
  }

  _retryable(error) {
    return navigator.onLine === false
      || error?.retryable === true
      || error?.name === 'TypeError'
      || error?.status >= 500
      || error?.status === 408
      || error?.status === 429
      || error?.code === 'EDITOR_REALTIME_ACK_TIMEOUT'
      || error?.code === 'EDITOR_REALTIME_CLOSED';
  }

  async _resolveConflict(entry, error) {
    if (entry.attempts > this.config.conflictRetries) {
      this.queue.markQueued(entry.id, { error });
      this.state.reject(entry.id, error, { conflict: error.details || error.payload || true });
      this._showBanner('This document changed elsewhere. Your local edits are preserved and need review.', 'conflict');
      this._emit('raw-editor:conflict', { error, operation: entry.operation, automatic: false });
      return false;
    }

    try {
      const latest = await this._fetchLatest();
      this.queue.markQueued(entry.id);
      this.state.rebase(latest);
      this.queue.replace(this.state.pendingOperations());
      this.queue.rebase(latest.version, latest.id);
      this.state.replacePending(this.queue.list());
      this._showBanner('Remote changes were merged with your unsaved edits.', 'info', 4_000);
      this._emit('raw-editor:conflict', { error, operation: entry.operation, automatic: true, document: latest });
      return true;
    } catch (resolveError) {
      this.queue.markQueued(entry.id, { error: resolveError });
      this.state.reject(entry.id, resolveError, { conflict: error.details || true });
      return false;
    }
  }

  async _transmit(operation) {
    if (
      this.config.realtimeOperations
      && this.realtimeEnabled
      && this.realtimeClient?.connected
      && this.realtimeClient?.joined
    ) {
      return this.realtimeClient.operation(operation, { timeoutMs: this.config.requestTimeoutMs });
    }
    return this._postOperation(operation);
  }

  async _postOperation(operation) {
    const envelope = operationEnvelope(operation, {
      protocolVersion: this.config.protocolVersion,
      clientId: this.clientId,
      clientSequence: operation.clientSequence,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.requestTimeoutMs);
    try {
      const response = await fetch(`${this.endpoint}/ops`, {
        method: 'POST',
        headers: this._headers({
          'content-type': 'application/json',
          accept: 'application/json',
          'x-editor-version': String(operation.baseVersion ?? ''),
        }),
        body: JSON.stringify(envelope),
        signal: controller.signal,
        credentials: globalConfig().credentials || 'same-origin',
      });
      const payload = await this._readPayload(response);
      if (!response.ok || payload?.ok === false) throw responseError(response, payload);
      return payload;
    } catch (error) {
      if (error?.name === 'AbortError') {
        const timeout = new Error('Editor save request timed out.');
        timeout.code = 'EDITOR_REQUEST_TIMEOUT';
        timeout.status = 408;
        timeout.retryable = true;
        throw timeout;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  _setupRealtime() {
    if (!this.realtimeEnabled || !this.documentId || this.realtimeClient) return;
    const document = this.state.getBase();
    this.realtimeClient = new EditorRealtimeClient({
      url: this.realtimeUrl,
      documentId: this.documentId,
      actorId: this.actorId,
      clientId: this.clientId,
      version: document?.version || 0,
      requestTimeoutMs: this.config.requestTimeoutMs,
      maxQueuePackets: this.config.maxQueueOperations,
      maxQueueBytes: this.config.maxQueueBytes,
      onJoined: (payload) => this._onRealtimeJoined(payload),
      onReplay: (operations, payload) => this._onRealtimeReplay(operations, payload),
      onOperation: (payload) => this._onRemoteOperation(payload),
      onCursor: (payload) => this._onRemoteCursor(payload),
      onPresence: (event, payload) => this._onPresence(event, payload),
      onGap: () => this._recoverRealtimeGap(),
      onError: (error) => this._emit('raw-editor:realtime-error', { error }),
      onStatus: (status) => this._emit('raw-editor:realtime-status', status),
    });
    this.realtimeClient.connect();
  }

  _onRealtimeJoined(payload) {
    if (payload.document) {
      this.state.rebase(payload.document);
      this.queue.replace(this.state.pendingOperations());
      this.queue.rebase(payload.document.version, payload.document.id);
      this.state.replacePending(this.queue.list());
    }
    this._emit('raw-editor:joined', payload);
  }

  _onRealtimeReplay(operations, payload) {
    const ordered = [...operations].sort((a, b) => Number(a.version || 0) - Number(b.version || 0));
    for (const record of ordered) {
      const operation = record.operation || record;
      this._onRemoteOperation({
        operation,
        version: record.version || operation.version,
        actorId: record.actorId || operation.actorId,
      });
    }
    this._emit('raw-editor:replay', { operations: ordered, payload });
  }

  _onRemoteOperation(payload = {}) {
    const operation = payload.operation;
    if (!operation?.id) return;
    const queued = this.queue.get(operation.id);
    if (queued) {
      this.queue.remove(operation.id, 'realtime-ack');
      this.state.acknowledge(operation.id, { ...payload, operation });
      this.flush();
      return;
    }

    const result = this.state.applyRemote(operation, payload.version);
    if (result.gap) this._recoverRealtimeGap();
    else if (result.applied) this._emit('raw-editor:remote-change', { operation, document: this.state.get() });
  }

  async _recoverRealtimeGap() {
    try {
      const latest = await this._fetchLatest();
      this.state.rebase(latest);
      this.queue.replace(this.state.pendingOperations());
      this.queue.rebase(latest.version, latest.id);
      this.state.replacePending(this.queue.list());
      this.realtimeClient.knownVersion = latest.version;
    } catch (error) {
      this._emit('raw-editor:realtime-error', { error });
    }
  }

  _onRemoteCursor(payload) {
    if (!payload?.connectionId) return;
    this._remoteCursors.set(payload.connectionId, { ...payload, at: Date.now() });
    this._emit('raw-editor:cursor', payload);
  }

  _onPresence(event, payload) {
    if (event === 'editor:presence:left' && payload?.connectionId) this._remoteCursors.delete(payload.connectionId);
    this._emit('raw-editor:presence', { event, payload });
  }

  _broadcastSelection() {
    if (!this.realtimeClient?.joined || !this.shadowRoot.activeElement) return;
    const selection = captureEditorSelection(this.shadowRoot);
    if (!selection?.blockId) return;
    this.realtimeClient.cursor({
      blockId: selection.blockId,
      anchor: selection.anchor ?? selection.start ?? 0,
      focus: selection.focus ?? selection.end ?? 0,
      direction: selection.backward ? 'backward' : 'forward',
    });
  }

  _scheduleRender(snapshot) {
    this._lastSnapshot = snapshot;
    if (this._renderScheduled) return;
    this._renderScheduled = true;
    const schedule = globalThis.requestAnimationFrame || ((callback) => queueMicrotask(callback));
    schedule(() => {
      this._renderScheduled = false;
      this.render(this._lastSnapshot || this.state.snapshot());
    });
  }

  render(snapshot = this.state.snapshot()) {
    if (!this._mounted) return;
    const document = snapshot.document;
    const loading = snapshot.status.phase === 'loading' && !document;
    this._loading.hidden = !loading;
    this._canvas.hidden = !document;
    this._shell.setAttribute('aria-busy', loading ? 'true' : 'false');
    this._shell.toggleAttribute('data-readonly', this.readonly);
    this._toolbar.hidden = this.readonly;
    this._titleInput.hidden = !this.config.showTitle;
    this._titleInput.readOnly = this.readonly;

    if (!document) {
      this._renderStatus(snapshot.status);
      return;
    }

    if (this._titleInput !== this.shadowRoot.activeElement && this._titleInput.value !== String(document.title || '')) {
      this._titleInput.value = String(document.title || '');
    }
    this._titleInput.placeholder = this.config.titlePlaceholder;
    this._canvas.dataset.document = document.id;
    this._canvas.setAttribute('aria-readonly', this.readonly ? 'true' : 'false');
    this._canvas.dataset.placeholder = this.config.placeholder;
    this.renderer.patch(document, { readonly: this.readonly, snapshot });
    this._renderStatus(snapshot.status);
    this._updateToolbar(snapshot);

    if (this._pendingFocus) {
      const pending = this._pendingFocus;
      this._pendingFocus = null;
      queueMicrotask(() => this.focus(pending.blockId, pending.position));
    }
  }

  _renderStatus(status) {
    const phase = status.phase;
    const pending = status.pending || 0;
    let text = '';
    if (phase === 'loading') text = 'Loading…';
    else if (phase === 'saving') text = pending > 1 ? `Saving ${pending} changes…` : 'Saving…';
    else if (phase === 'saved') text = 'Saved';
    else if (phase === 'offline') text = pending ? `Offline · ${pending} unsaved` : 'Offline';
    else if (phase === 'conflict') text = 'Conflict needs review';
    else if (phase === 'error') text = 'Save error';
    else if (pending) text = `${pending} pending`;
    this._status.textContent = text;
    this._status.dataset.phase = phase;
  }

  _updateToolbar(snapshot) {
    const undo = this.shadowRoot.querySelector('[data-rn-command="undo"]');
    const redo = this.shadowRoot.querySelector('[data-rn-command="redo"]');
    if (undo) undo.disabled = !snapshot.canUndo;
    if (redo) redo.disabled = !snapshot.canRedo;
  }

  _createOuterBlock(block) {
    return createElement('article', {
      class: 'rn-editor-block',
      'data-block-id': block.id,
      'data-type': block.type || 'paragraph',
    });
  }

  _createTextBlock(block) {
    const outer = this._createOuterBlock(block);
    outer.append(createElement('div', { class: 'rn-editor-block-body' }), this._blockControls(block));
    return outer;
  }

  _updateTextBlock(outer, block, context) {
    outer.dataset.type = block.type || 'paragraph';
    outer.dataset.index = String(context.index);
    const body = outer.querySelector('.rn-editor-block-body');
    const level = block.type === 'heading' ? Math.max(1, Math.min(6, Number(block.level || 2))) : null;
    const tag = level ? `h${level}` : (block.type === 'quote' ? 'blockquote' : 'p');
    let editable = body.querySelector('[data-rn-edit="text"]');
    if (!editable || editable.tagName.toLowerCase() !== tag) {
      const replacement = createElement(tag, {
        class: 'rn-editor-text',
        'data-rn-edit': 'text',
        contenteditable: context.readonly ? 'false' : 'plaintext-only',
        spellcheck: 'true',
      });
      editable?.replaceWith(replacement);
      if (!editable) body.appendChild(replacement);
      editable = replacement;
    }
    editable.contentEditable = context.readonly ? 'false' : 'true';
    editable.setAttribute('aria-label', `${block.type || 'paragraph'} block`);
    editable.dataset.placeholder = this.config.placeholder;

    const contentHash = hashValue(block.children || []);
    const composing = this._compositionBlocks.has(String(block.id));
    if (!context.active && !composing && editable.dataset.contentHash !== contentHash) {
      renderLeaves(editable, block.children || [{ text: '' }]);
      editable.dataset.contentHash = contentHash;
    }
    this._updateControls(outer, block, context);
  }

  _createCodeBlock(block) {
    const outer = this._createOuterBlock(block);
    const body = createElement('div', { class: 'rn-editor-block-body rn-editor-code-body' });
    body.append(
      createElement('textarea', { class: 'rn-editor-code-input', 'data-rn-edit': 'code', spellcheck: false }),
      createElement('docs-code', { class: 'rn-editor-code-preview', ssr: true }),
    );
    outer.append(body, this._blockControls(block));
    return outer;
  }

  _updateCodeBlock(outer, block, context) {
    outer.dataset.index = String(context.index);
    const textarea = outer.querySelector('[data-rn-edit="code"]');
    const preview = outer.querySelector('docs-code');
    const code = String(block.code || '');
    textarea.readOnly = context.readonly;
    if (!context.active && textarea.value !== code) textarea.value = code;
    const attrs = block.attrs || {};
    preview.setAttribute('lang', attrs.lang || 'js');
    preview.setAttribute('theme', attrs.theme || 'vs-modern');
    preview.toggleAttribute('line-numbers', attrs.lineNumbers !== false);
    const codeHash = hashValue(code);
    if (preview.dataset.contentHash !== codeHash) {
      const script = createElement('script', { type: 'text/plain' });
      script.textContent = code.replace(/<\/script/gi, '<\\/script');
      preview.replaceChildren(script);
      preview.dataset.contentHash = codeHash;
      preview.refresh?.();
    }
    this._updateControls(outer, block, context);
  }

  _createImageBlock(block) {
    const outer = this._createOuterBlock(block);
    const body = createElement('div', { class: 'rn-editor-block-body rn-editor-image-body' });
    body.append(
      createElement('img', { class: 'rn-editor-image', loading: 'lazy', decoding: 'async' }),
      createElement('div', { class: 'rn-editor-image-fields' }),
      createElement('div', { class: 'rn-editor-image-caption', 'data-rn-edit': 'caption', contenteditable: 'true' }),
    );
    const fields = body.querySelector('.rn-editor-image-fields');
    fields.append(
      createElement('input', { type: 'url', 'data-rn-edit': 'image-src', placeholder: 'Image URL', 'aria-label': 'Image URL' }),
      createElement('input', { type: 'text', 'data-rn-edit': 'image-alt', placeholder: 'Alternative text', 'aria-label': 'Image alternative text' }),
    );
    outer.append(body, this._blockControls(block));
    return outer;
  }

  _updateImageBlock(outer, block, context) {
    outer.dataset.index = String(context.index);
    const image = outer.querySelector('.rn-editor-image');
    const src = safeUrl(block.src || '');
    if (src) image.src = src;
    else image.removeAttribute('src');
    image.alt = String(block.alt || '');
    image.hidden = !src;
    const srcInput = outer.querySelector('[data-rn-edit="image-src"]');
    const altInput = outer.querySelector('[data-rn-edit="image-alt"]');
    srcInput.disabled = context.readonly;
    altInput.disabled = context.readonly;
    if (srcInput !== this.shadowRoot.activeElement) srcInput.value = String(block.src || '');
    if (altInput !== this.shadowRoot.activeElement) altInput.value = String(block.alt || '');
    const caption = outer.querySelector('[data-rn-edit="caption"]');
    caption.contentEditable = context.readonly ? 'false' : 'true';
    const captionHash = hashValue(block.caption || []);
    if (!context.active && caption.dataset.contentHash !== captionHash) {
      renderLeaves(caption, block.caption || [{ text: '' }]);
      caption.dataset.contentHash = captionHash;
    }
    this._updateControls(outer, block, context);
  }

  _createUnknownBlock(block) {
    const outer = this._createOuterBlock(block);
    outer.classList.add('rn-editor-block--unknown');
    outer.append(createElement('div', { class: 'rn-editor-unknown' }), this._blockControls(block));
    return outer;
  }

  _updateUnknownBlock(outer, block) {
    const target = outer.querySelector('.rn-editor-unknown');
    target.innerHTML = `<strong>Unsupported block: ${escapeHtml(block.type)}</strong><pre>${escapeHtml(JSON.stringify(block, null, 2))}</pre>`;
  }

  _blockControls(block) {
    const controls = createElement('div', { class: 'rn-editor-block-controls', 'aria-label': 'Block controls' });
    controls.append(
      createElement('button', { type: 'button', 'data-rn-move-up': block.id, title: 'Move block up', text: '↑' }),
      createElement('button', { type: 'button', 'data-rn-move-down': block.id, title: 'Move block down', text: '↓' }),
      createElement('button', { type: 'button', 'data-rn-remove': block.id, title: 'Remove block', text: '×' }),
    );
    return controls;
  }

  _updateControls(outer, block, context) {
    const controls = outer.querySelector('.rn-editor-block-controls');
    controls.hidden = context.readonly;
    for (const button of controls.querySelectorAll('button')) button.disabled = context.readonly;
    controls.querySelector('[data-rn-move-up]')?.setAttribute('data-rn-move-up', block.id);
    controls.querySelector('[data-rn-move-down]')?.setAttribute('data-rn-move-down', block.id);
    controls.querySelector('[data-rn-remove]')?.setAttribute('data-rn-remove', block.id);
  }

  _onClick(event) {
    const button = event.target.closest?.('button');
    if (!button || this.readonly) return;
    if (button.dataset.rnAdd) return void this.insertBlock(button.dataset.rnAdd);
    if (button.dataset.rnRemove) return void this.removeBlock(button.dataset.rnRemove);
    if (button.dataset.rnMoveUp) return void this.moveBlock(button.dataset.rnMoveUp, 'up');
    if (button.dataset.rnMoveDown) return void this.moveBlock(button.dataset.rnMoveDown, 'down');

    switch (button.dataset.rnCommand) {
      case 'undo': this.undo(); break;
      case 'redo': this.redo(); break;
      case 'bold': this.toggleMark('bold'); break;
      case 'italic': this.toggleMark('italic'); break;
      case 'code-mark': this.toggleMark('code'); break;
      case 'link': this.toggleLink(); break;
      default: break;
    }
  }

  _onInput(event) {
    if (this.readonly) return;
    const target = event.target;
    if (target === this._titleInput) {
      const document = this.state.get();
      if (!document) return;
      this.queueOperation(setTitleOperation(document, target.value), {
        coalesceKey: 'title',
        delayMs: this.config.autosaveDebounceMs,
      });
      return;
    }

    const blockElement = target.closest?.('[data-block-id]');
    const blockId = blockElement?.dataset.blockId;
    if (!blockId || this._compositionBlocks.has(blockId)) return;

    if (target.matches('[data-rn-edit="text"]')) this._captureTextEdit(target, blockId);
    else if (target.matches('[data-rn-edit="code"]')) this._capturePatch(blockId, { code: target.value }, 'code');
    else if (target.matches('[data-rn-edit="image-src"]')) this._capturePatch(blockId, { src: safeUrl(target.value) }, 'image-src');
    else if (target.matches('[data-rn-edit="image-alt"]')) this._capturePatch(blockId, { alt: target.value }, 'image-alt');
    else if (target.matches('[data-rn-edit="caption"]')) this._capturePatch(blockId, { caption: extractLeaves(target) }, 'caption');
  }

  _captureTextEdit(target, blockId) {
    const leaves = extractLeaves(target);
    target.dataset.contentHash = hashValue(leaves);
    this._capturePatch(blockId, { children: leaves }, 'text');
  }

  _capturePatch(blockId, patch, field) {
    const document = this.state.get();
    if (!document) return;
    this.queueOperation(updateBlockOperation(document, blockId, patch), {
      coalesceKey: `block:${blockId}:${field}`,
      delayMs: this.config.autosaveDebounceMs,
    });
  }

  _onKeydown(event) {
    if (this.readonly) return;
    const modifier = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (modifier && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (modifier && key === 'y') { event.preventDefault(); this.redo(); return; }
    if (modifier && key === 'b') { event.preventDefault(); this.toggleMark('bold'); return; }
    if (modifier && key === 'i') { event.preventDefault(); this.toggleMark('italic'); return; }
    if (modifier && key === 'k') { event.preventDefault(); this.toggleLink(); return; }

    const editable = event.target.closest?.('[data-rn-edit="text"]');
    if (!editable) return;
    const blockElement = editable.closest('[data-block-id]');
    const blockId = blockElement?.dataset.blockId;
    if (!blockId) return;

    if (event.key === 'Enter' && !event.shiftKey) {
      const selection = selectionOffsetsForBlock(editable);
      if (!selection || selection.from !== selection.to) return;
      event.preventDefault();
      const rightId = createClientId('blk');
      const document = this.state.get();
      const operation = splitBlockOperation(document, blockId, selection.from, { id: rightId });
      this._pendingFocus = { blockId: rightId, position: 'start' };
      this.queueOperation(operation, { immediate: true });
      return;
    }

    if (event.key === 'Backspace' && blockText(this.state.block(blockId)) === '') {
      const selection = selectionOffsetsForBlock(editable);
      const document = this.state.get();
      const index = document?.blocks?.findIndex((block) => String(block.id) === String(blockId)) ?? -1;
      if (selection?.from === 0 && selection.to === 0 && index > 0) {
        event.preventDefault();
        const previous = document.blocks[index - 1];
        this._pendingFocus = { blockId: previous.id, position: 'end' };
        this.queueOperation(mergeBlockOperation(document, blockId), { immediate: true });
      }
    }
  }

  _onPaste(event) {
    const editable = event.target.closest?.('[data-rn-edit="text"],[data-rn-edit="caption"]');
    if (!editable) return;
    const text = event.clipboardData?.getData('text/plain');
    if (text == null) return;
    event.preventDefault();
    const selection = document.getSelection?.();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text.replace(/\r\n?/g, '\n'));
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
  }

  insertBlock(type = 'paragraph', options = {}) {
    const document = this.state.get();
    if (!document || this.readonly) return null;
    const block = options.block || this.createBlock(type, options);
    const index = Number.isFinite(Number(options.index)) ? Number(options.index) : document.blocks.length;
    const operation = insertBlockOperation(document, index, block);
    this._pendingFocus = { blockId: block.id, position: 'start' };
    return this.queueOperation(operation, { immediate: true });
  }

  removeBlock(blockId) {
    const document = this.state.get();
    if (!document || this.readonly || document.blocks.length <= 1) return null;
    return this.queueOperation(removeBlockOperation(document, blockId), { immediate: true });
  }

  moveBlock(blockId, destination) {
    const document = this.state.get();
    if (!document || this.readonly) return null;
    const from = document.blocks.findIndex((block) => String(block.id) === String(blockId));
    if (from === -1) return null;
    const toIndex = destination === 'up'
      ? Math.max(0, from - 1)
      : (destination === 'down' ? Math.min(document.blocks.length - 1, from + 1) : Number(destination));
    if (!Number.isFinite(toIndex) || toIndex === from) return null;
    return this.queueOperation(moveBlockOperation(document, blockId, toIndex), { immediate: true });
  }

  toggleMark(mark, value = true) {
    const editable = this.shadowRoot.activeElement?.closest?.('[data-rn-edit="text"]')
      || this.shadowRoot.querySelector('[data-rn-edit="text"]:focus');
    if (!editable) return null;
    const block = editable.closest('[data-block-id]');
    const selection = selectionOffsetsForBlock(editable);
    if (!block || !selection || selection.from === selection.to) return null;
    const document = this.state.get();
    const blockData = this.state.block(block.dataset.blockId);
    const selectedLeaves = normalizeClientLeaves(blockData?.children);
    const selectedHasMark = selectedLeaves.some((leaf) => leaf[mark]);
    const operation = selectedHasMark
      ? removeMarkOperation(document, block.dataset.blockId, selection.from, selection.to, mark)
      : applyMarkOperation(document, block.dataset.blockId, selection.from, selection.to, mark, value);
    return this.queueOperation(operation, { immediate: true });
  }

  toggleLink(url = null) {
    const editable = this.shadowRoot.activeElement?.closest?.('[data-rn-edit="text"]');
    if (!editable) return null;
    const selection = selectionOffsetsForBlock(editable);
    const block = editable.closest('[data-block-id]');
    if (!selection || selection.from === selection.to || !block) return null;
    const href = safeUrl(url ?? globalThis.prompt?.('Link URL', 'https://') ?? '');
    const document = this.state.get();
    const operation = href
      ? applyMarkOperation(document, block.dataset.blockId, selection.from, selection.to, 'link', href)
      : removeMarkOperation(document, block.dataset.blockId, selection.from, selection.to, 'link');
    return this.queueOperation(operation, { immediate: true });
  }

  undo() {
    const operation = this.state.createUndoOperation();
    return operation ? this.queueOperation(operation, { immediate: true, recordHistory: false }) : null;
  }

  redo() {
    const operation = this.state.createRedoOperation();
    return operation ? this.queueOperation(operation, { immediate: true, recordHistory: false }) : null;
  }

  createBlock(type = 'paragraph', options = {}) {
    const id = options.id || createClientId('blk');
    if (type === 'heading') return { id, type, level: options.level || 2, children: [{ text: options.text || '' }] };
    if (type === 'quote') return { id, type, children: [{ text: options.text || '' }] };
    if (type === 'code') {
      return {
        id,
        type,
        code: String(options.code || ''),
        attrs: { lang: options.lang || 'js', theme: options.theme || 'vs-modern', lineNumbers: options.lineNumbers !== false },
      };
    }
    if (type === 'image') return { id, type, src: options.src || '', alt: options.alt || '', caption: [{ text: options.caption || '' }] };
    return { id, type: 'paragraph', children: [{ text: options.text || '' }] };
  }

  focus(blockId = null, position = 'end') {
    const targetId = blockId || this.state.get()?.blocks?.[0]?.id;
    if (!targetId) return false;
    const block = this.shadowRoot.querySelector(`[data-block-id="${cssEscape(targetId)}"]`);
    const editable = block?.querySelector('[data-rn-edit="text"],[data-rn-edit="code"],input,textarea');
    if (!editable) return false;
    if (editable instanceof HTMLInputElement || editable instanceof HTMLTextAreaElement) {
      editable.focus({ preventScroll: true });
      const offset = position === 'start' ? 0 : editable.value.length;
      editable.setSelectionRange(offset, offset);
    } else if (position === 'start') {
      const snapshot = { kind: 'content', blockId: targetId, anchor: 0, focus: 0 };
      restoreEditorSelection(this.shadowRoot, snapshot);
    } else caretAtEnd(editable);
    return true;
  }

  getDocument() { return this.state.get(); }
  getCommittedDocument() { return this.state.getBase(); }
  getPendingOperations() { return this.queue?.list?.() || []; }
  commands() { return new EditorCommandChain(this); }

  setDocument(document, options = {}) {
    this.documentId = String(document?.id || this.documentId);
    this.state.set(document, { preservePending: options.preservePending === true });
    if (!options.preservePending) this.queue?.clear?.('set-document');
    this.realtimeClient?.setDocument?.(this.documentId, document?.version || 0);
    return this;
  }

  _showBanner(message, kind = 'info', timeout = 0) {
    if (!this._banner) return;
    this._banner.hidden = !message;
    this._banner.textContent = message || '';
    this._banner.dataset.kind = kind;
    if (timeout > 0) setTimeout(() => {
      if (this._banner.textContent === message) this._banner.hidden = true;
    }, timeout);
  }

  _renderFatal(error) {
    this._loading.hidden = false;
    this._loading.innerHTML = `<strong>Editor failed to load.</strong><span>${escapeHtml(error?.message || error)}</span><button type="button" data-rn-retry>Retry</button>`;
    const retry = this._loading.querySelector('[data-rn-retry]');
    retry?.addEventListener('click', () => this.load(), { once: true });
  }

  _announce(message) {
    if (!this._announcer) return;
    this._announcer.textContent = '';
    queueMicrotask(() => { this._announcer.textContent = String(message || ''); });
  }

  _emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, {
      detail,
      bubbles: true,
      composed: true,
    }));
  }

  styles() {
    return `
<style>
:host {
  --rn-editor-border: rgba(15, 23, 42, .13);
  --rn-editor-muted: #64748b;
  --rn-editor-accent: #2563eb;
  --rn-editor-danger: #b91c1c;
  --rn-editor-surface: #ffffff;
  --rn-editor-toolbar: #f8fafc;
  display: block;
  color: #111827;
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
* { box-sizing: border-box; }
.rn-editor-shell {
  position: relative;
  border: 1px solid var(--rn-editor-border);
  border-radius: 16px;
  background: var(--rn-editor-surface);
  overflow: clip;
  box-shadow: 0 10px 35px rgba(15, 23, 42, .06);
}
.rn-editor-header { border-bottom: 1px solid var(--rn-editor-border); background: var(--rn-editor-toolbar); }
.rn-editor-title {
  width: 100%; border: 0; border-bottom: 1px solid var(--rn-editor-border); background: transparent;
  padding: 16px 20px 12px; font: 700 1.45rem/1.2 inherit; outline: none;
}
.rn-editor-title:focus { box-shadow: inset 3px 0 var(--rn-editor-accent); }
.rn-editor-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 9px 10px; }
.rn-editor-toolbar-group { display: inline-flex; gap: 5px; align-items: center; }
.rn-editor-toolbar-group + .rn-editor-toolbar-group { border-left: 1px solid var(--rn-editor-border); padding-left: 8px; }
.rn-editor-toolbar button,
.rn-editor-block-controls button {
  border: 1px solid var(--rn-editor-border); background: #fff; border-radius: 9px; padding: 6px 9px;
  cursor: pointer; font: inherit; color: inherit; min-height: 32px;
}
.rn-editor-toolbar button:hover:not(:disabled), .rn-editor-block-controls button:hover:not(:disabled) { border-color: var(--rn-editor-accent); }
.rn-editor-toolbar button:focus-visible, .rn-editor-block-controls button:focus-visible { outline: 2px solid var(--rn-editor-accent); outline-offset: 2px; }
.rn-editor-toolbar button:disabled { opacity: .38; cursor: not-allowed; }
.rn-editor-status { margin-left: auto; min-width: 7em; text-align: right; color: var(--rn-editor-muted); font-size: .82rem; }
.rn-editor-status[data-phase="error"], .rn-editor-status[data-phase="conflict"] { color: var(--rn-editor-danger); font-weight: 600; }
.rn-editor-banner { padding: 10px 16px; border-bottom: 1px solid var(--rn-editor-border); font-size: .9rem; background: #eff6ff; color: #1e3a8a; }
.rn-editor-banner[data-kind="conflict"] { background: #fff7ed; color: #9a3412; }
.rn-editor-canvas { min-height: 240px; padding: 28px clamp(18px, 4vw, 52px); outline: none; }
.rn-editor-canvas:empty::before { content: attr(data-placeholder); color: #94a3b8; }
.rn-editor-block { position: relative; margin: 0 0 14px; border-radius: 10px; scroll-margin: 100px; }
.rn-editor-block:focus-within { outline: 1px solid rgba(37, 99, 235, .24); outline-offset: 7px; }
.rn-editor-block-body { min-width: 0; }
.rn-editor-text { min-height: 1.4em; outline: none; margin: 0; line-height: 1.72; white-space: pre-wrap; overflow-wrap: anywhere; }
.rn-editor-text:empty::before, .rn-editor-image-caption:empty::before { content: attr(data-placeholder); color: #94a3b8; pointer-events: none; }
h1.rn-editor-text, h2.rn-editor-text, h3.rn-editor-text, h4.rn-editor-text, h5.rn-editor-text, h6.rn-editor-text { line-height: 1.24; margin: 0; }
blockquote.rn-editor-text { border-left: 4px solid rgba(37, 99, 235, .35); padding-left: 14px; color: #475569; }
.rn-editor-text code { background: #f1f5f9; border-radius: 5px; padding: .08em .3em; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.rn-editor-text a { color: var(--rn-editor-accent); text-decoration: underline; }
.rn-editor-code-input { width: 100%; min-height: 130px; border: 1px solid var(--rn-editor-border); border-radius: 10px; padding: 12px; resize: vertical; font: .9rem/1.55 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; outline: none; }
.rn-editor-code-input:focus { border-color: var(--rn-editor-accent); box-shadow: 0 0 0 3px rgba(37, 99, 235, .10); }
.rn-editor-code-preview { display: block; margin-top: 10px; }
.rn-editor-image-body { display: grid; gap: 10px; }
.rn-editor-image { max-width: 100%; max-height: 560px; border-radius: 12px; object-fit: contain; background: #f8fafc; }
.rn-editor-image-fields { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 8px; }
.rn-editor-image-fields input { width: 100%; border: 1px solid var(--rn-editor-border); border-radius: 8px; padding: 8px 10px; font: inherit; }
.rn-editor-image-caption { min-height: 1.5em; outline: none; color: var(--rn-editor-muted); text-align: center; }
.rn-editor-block-controls { position: absolute; top: -11px; right: -8px; display: flex; gap: 3px; opacity: 0; transform: translateY(-2px); pointer-events: none; transition: opacity .14s ease, transform .14s ease; }
.rn-editor-block:hover .rn-editor-block-controls, .rn-editor-block:focus-within .rn-editor-block-controls { opacity: 1; transform: none; pointer-events: auto; }
.rn-editor-block-controls button { padding: 3px 7px; min-height: 26px; font-size: .8rem; }
.rn-editor-unknown { border: 1px dashed #f59e0b; border-radius: 10px; background: #fffbeb; padding: 12px; color: #92400e; }
.rn-editor-unknown pre { max-height: 240px; overflow: auto; white-space: pre-wrap; font-size: .75rem; }
.rn-editor-loading { padding: 28px; color: var(--rn-editor-muted); display: grid; gap: 8px; }
.rn-editor-loading[hidden], .rn-editor-canvas[hidden], [hidden] { display: none !important; }
.rn-editor-announcer { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; }
.rn-editor-shell[data-readonly] .rn-editor-block-controls { display: none; }
@media (max-width: 680px) {
  .rn-editor-add-group { width: 100%; overflow-x: auto; padding-bottom: 2px; border-left: 0 !important; padding-left: 0 !important; }
  .rn-editor-status { margin-left: 0; }
  .rn-editor-canvas { padding: 22px 16px; }
  .rn-editor-image-fields { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto !important; transition: none !important; } }
</style>`;
  }
}

export { EditorCommandChain };
