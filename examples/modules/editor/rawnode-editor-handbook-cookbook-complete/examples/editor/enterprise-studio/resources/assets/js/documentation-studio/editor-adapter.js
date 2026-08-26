import {
  applyClientOperationDetailed,
} from '#editor/client';
import { SelectionController } from '#editor/enterprise';

function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function registerDocumentationBlock() {
  window.RawNodeEditor.registerBlock('documentationNotice', {
    create(block) {
      const outer = document.createElement('article');
      outer.className = 'rn-editor-block documentation-notice-editor';
      outer.dataset.blockId = block.id;
      outer.dataset.type = 'documentationNotice';
      const body = document.createElement('div');
      body.className = 'rn-editor-block-body';
      const editable = document.createElement('div');
      editable.className = 'documentation-notice-editor__content';
      editable.dataset.rnEdit = 'text';
      editable.contentEditable = 'true';
      editable.setAttribute('role', 'textbox');
      editable.setAttribute('aria-multiline', 'true');
      body.append(editable);
      outer.append(body);
      return outer;
    },
    update(element, block, context = {}) {
      const editable = element.querySelector('[data-rn-edit="text"]');
      const text = (block.children || []).map((leaf) => leaf?.text || '').join('');
      const severity = block.attrs?.severity || block.severity || 'info';
      element.className = `rn-editor-block documentation-notice-editor documentation-notice-editor--${severity}`;
      if (editable && editable.textContent !== text && !context.composing) editable.textContent = text;
      if (editable) editable.contentEditable = context.readonly ? 'false' : 'true';
      return element;
    },
  });
}

function snapshotBlock(documentValue, blockId) {
  return documentValue?.blocks?.find((block) => String(block.id) === String(blockId)) || null;
}

export function coreOperationToEnterpriseTransaction(operation, optimisticDocument, options = {}) {
  const operations = [];
  const block = snapshotBlock(optimisticDocument, operation.blockId);

  switch (operation.type) {
    case 'insert_block':
      operations.push({ type: 'block.insert', parentId: null, index: operation.index, block: clone(operation.block) });
      break;
    case 'remove_block':
      operations.push({ type: 'block.remove', blockId: operation.blockId });
      break;
    case 'move_block':
      operations.push({ type: 'block.move', blockId: operation.blockId, parentId: null, index: operation.toIndex });
      break;
    case 'update_block':
      operations.push({ type: 'block.update', blockId: operation.blockId, patch: clone(operation.patch || {}) });
      break;
    case 'set_meta':
      operations.push({ type: 'document.meta', patch: clone(operation.meta || {}) });
      break;
    case 'set_title':
      operations.push({ type: 'document.title', title: operation.title });
      break;
    case 'insert_text':
    case 'delete_text':
    case 'replace_text':
    case 'apply_mark':
    case 'remove_mark':
      if (block) operations.push({ type: 'block.update', blockId: operation.blockId, patch: { children: clone(block.children || []) } });
      break;
    case 'replace_document':
    case 'split_block':
    case 'merge_block':
    case 'batch':
      operations.push({ type: 'document.replace', document: clone(optimisticDocument) });
      break;
    default:
      throw Object.assign(new Error(`Unsupported RawEditor operation: ${operation.type}`), {
        code: 'EDITOR_STUDIO_OPERATION_UNSUPPORTED',
      });
  }

  return {
    id: String(operation.id),
    documentId: String(operation.documentId || optimisticDocument?.id || options.documentId || ''),
    baseVersion: Number(operation.baseVersion || 0),
    clientId: options.clientId || operation.clientId || null,
    userId: options.userId || operation.actorId || null,
    timestamp: Number(operation.timestamp || Date.now()),
    operations,
    meta: { source: 'raw-editor', protocol: Number(operation.protocolVersion || 2) },
  };
}

function applyEnterpriseOperation(documentValue, operation, transactionId, index) {
  const id = `${transactionId}:${index}`;
  const base = { id, documentId: documentValue.id, baseVersion: null };
  switch (operation.type) {
    case 'block.insert':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'insert_block',
        index: operation.index,
        block: clone(operation.block),
      }).document;
    case 'block.remove':
      return applyClientOperationDetailed(documentValue, { ...base, type: 'remove_block', blockId: operation.blockId }).document;
    case 'block.move':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'move_block',
        blockId: operation.blockId,
        toIndex: operation.index,
      }).document;
    case 'block.update':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'update_block',
        blockId: operation.blockId,
        patch: clone(operation.patch || {}),
      }).document;
    case 'text.replace':
      return applyClientOperationDetailed(documentValue, {
        ...base,
        type: 'replace_text',
        blockId: operation.blockId,
        from: operation.from,
        to: operation.to,
        text: operation.text,
      }).document;
    case 'document.meta':
      return applyClientOperationDetailed(documentValue, { ...base, type: 'set_meta', meta: clone(operation.patch || {}) }).document;
    case 'document.title':
      return { ...documentValue, title: String(operation.title ?? '') };
    case 'document.replace':
      return { ...clone(operation.document), id: documentValue.id };
    default:
      return documentValue;
  }
}

function selectionPoint(root, point) {
  if (!point?.blockId) return null;
  const escaped = globalThis.CSS?.escape ? CSS.escape(String(point.blockId)) : String(point.blockId).replace(/["\\]/g, '\\$&');
  const block = root.querySelector(`[data-block-id="${escaped}"]`);
  if (!block) return null;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, Number(point.offset) || 0);
  let node;
  while ((node = walker.nextNode())) {
    if (remaining <= node.data.length) return { node, offset: remaining, block };
    remaining -= node.data.length;
  }
  return { node: block, offset: block.childNodes.length, block };
}

/**
 * Bridges the current RawEditor operation shape to Enterprise protocol-v3.
 * RawEditor currently has no public transport-injection hook, so this application
 * adapter overrides the source-verified internal `_transmit` seam in one place.
 */
export function createStudioEditor(host, options) {
  registerDocumentationBlock();
  host.classList.add('documentation-editor-host');

  const editor = document.createElement('raw-editor');
  editor.setAttribute('document-id', options.documentId);
  editor.setAttribute('endpoint', `/api/editor/${encodeURIComponent(options.documentId)}`);
  editor.setAttribute('actor-id', options.userId);
  editor.setAttribute('offline', '');
  editor.setAttribute('show-title', '');
  editor.setAttribute('autosave-debounce', '500');

  const presenceLayer = document.createElement('div');
  presenceLayer.className = 'documentation-presence-layer';
  presenceLayer.setAttribute('aria-hidden', 'true');
  host.append(editor, presenceLayer);

  let realtime = null;
  let selection = null;
  let selectionTimer = null;
  let pendingSelection = null;
  let renderFrame = null;
  const members = new Map();
  const abort = new AbortController();

  editor.attachRealtime = (client) => {
    realtime = client;
    return editor;
  };

  editor._transmit = async (operation) => {
    if (!realtime) {
      throw Object.assign(new Error('Enterprise realtime client is not attached.'), {
        code: 'EDITOR_STUDIO_REALTIME_UNAVAILABLE',
        retryable: true,
      });
    }
    const transaction = coreOperationToEnterpriseTransaction(operation, editor.getDocument(), {
      documentId: options.documentId,
      clientId: editor.clientId,
      userId: options.userId,
    });
    const acknowledgement = await realtime.submit(transaction);
    return {
      ok: true,
      operation,
      version: acknowledgement?.documentVersion || acknowledgement?.version || realtime.serverVersion,
      duplicate: acknowledgement?.duplicate === true,
    };
  };

  editor.applyTransaction = async (transaction, version = null) => {
    let next = clone(editor.getCommittedDocument() || editor.getDocument());
    if (!next) return null;
    for (const [index, operation] of (transaction?.operations || []).entries()) {
      next = applyEnterpriseOperation(next, operation, transaction.id || 'remote', index);
    }
    next = { ...next, version: Number(version || next.version || 0) };
    editor.state.setBase(next, { preservePending: true });
    return editor.getDocument();
  };

  editor.setConnectionStatus = (status) => {
    editor.dispatchEvent(new CustomEvent('studio:connection', { detail: { status } }));
  };

  editor.renderPresence = (input) => {
    const data = input?.payload || input || {};
    const incoming = Array.isArray(data) ? data : data.members;
    if (Array.isArray(incoming)) {
      members.clear();
      for (const member of incoming) if (member?.connectionId) members.set(member.connectionId, member);
    } else if (data.member?.connectionId) {
      if (data.event === 'left') members.delete(data.member.connectionId);
      else members.set(data.member.connectionId, data.member);
    }
    if (renderFrame != null) cancelAnimationFrame(renderFrame);
    renderFrame = requestAnimationFrame(() => {
      renderFrame = null;
      presenceLayer.replaceChildren();
      const canvas = editor.shadowRoot?.querySelector('[data-rn-canvas]');
      if (!canvas) return;
      const hostRect = host.getBoundingClientRect();
      for (const member of members.values()) {
        if (String(member.userId || '') === String(options.userId || '')) continue;
        const point = member.state?.selection?.focus || member.state?.selection?.anchor;
        const resolved = selectionPoint(canvas, point);
        if (!resolved) continue;
        const range = document.createRange();
        range.setStart(resolved.node, Math.min(resolved.offset, resolved.node.length ?? resolved.node.childNodes.length));
        range.collapse(true);
        const rect = range.getBoundingClientRect();
        const fallback = resolved.block.getBoundingClientRect();
        const marker = document.createElement('span');
        marker.className = 'documentation-remote-cursor';
        marker.style.left = `${Math.max(0, (rect.width || rect.height ? rect.left : fallback.left) - hostRect.left)}px`;
        marker.style.top = `${Math.max(0, (rect.width || rect.height ? rect.top : fallback.top) - hostRect.top)}px`;
        marker.textContent = member.name || `User ${String(member.userId || '').slice(0, 8)}`;
        presenceLayer.append(marker);
      }
    });
  };

  function startSelection() {
    if (selection) return;
    const canvas = editor.shadowRoot?.querySelector('[data-rn-canvas]');
    if (!canvas) return;
    selection = new SelectionController(canvas, {
      onChange(value) {
        pendingSelection = value;
        if (selectionTimer) return;
        selectionTimer = setTimeout(() => {
          selectionTimer = null;
          const valueToSend = pendingSelection;
          pendingSelection = null;
          if (valueToSend) realtime?.updatePresence?.({ selection: valueToSend });
        }, 60);
      },
    });
  }

  editor.addEventListener('raw-editor:loaded', startSelection, { signal: abort.signal });
  if (editor.shadowRoot?.querySelector('[data-rn-canvas]')) startSelection();

  editor.getStudioSelection = () => selection?.get?.() || null;
  editor.save = () => editor.flush();
  editor.destroyStudioAdapter = async () => {
    abort.abort();
    selection?.destroy?.();
    selection = null;
    if (selectionTimer) clearTimeout(selectionTimer);
    if (renderFrame != null) cancelAnimationFrame(renderFrame);
    presenceLayer.remove();
    editor.remove();
  };

  return editor;
}
