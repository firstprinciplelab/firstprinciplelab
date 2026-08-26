import {
  signal,
  computed,
  effect,
  batch,
} from '#reactivity';
import domx from '#domx';
import { RawSocketClient } from '#rawsocket-client';
import { OfflineOperationQueue } from '#editor/client';
import {
  RawSocketTransport,
  EditorRealtimeClient,
} from '#editor/enterprise';
import {
  StudioCommandRegistry,
  EditorPluginHost,
} from '#editor/studio';
import { createStudioEditor } from './editor-adapter.js';
import documentationStudioWsRoutes from './ws-routes.js';

const root = document.querySelector('#documentation-studio');
if (!root) throw new Error('Documentation Studio root element is missing.');

const dataset = root.dataset;
const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
const connected = signal(false);
const pending = signal(0);
const commentCount = signal(0);
const sidebarOpen = signal(true);
const busy = signal(false);
const errorMessage = signal('');
const workflowState = signal('draft');
const currentVersion = signal(Number(dataset.documentVersion || 0));
const status = computed(() => {
  if (errorMessage()) return errorMessage();
  if (!connected()) return pending() ? `Offline · ${pending()} queued` : 'Offline';
  if (busy()) return 'Working…';
  return pending() ? `Saving ${pending()} change(s)…` : `Online · v${currentVersion()}`;
});

function button(label, handler, attributes = {}) {
  const node = domx('button', { type: 'button', ...attributes }, [label]);
  node.addEventListener('click', () => Promise.resolve(handler()).catch(reportError));
  return node;
}

const canvas = domx('section', {
  class: 'documentation-studio-canvas',
  'aria-label': 'Document editor',
});
const statusNode = domx('output', {
  class: 'documentation-studio-status',
  'aria-live': 'polite',
});
const commentsList = domx('ol', { class: 'documentation-comments-list' });
const revisionsList = domx('ol', { class: 'documentation-revisions-list' });
const diffOutput = domx('pre', { class: 'documentation-diff-output', hidden: true });
const commentInput = domx('textarea', {
  rows: 3,
  maxlength: 4_000,
  placeholder: 'Comment on the current selection',
  'aria-label': 'New comment',
});
const workflowOutput = domx('output', { class: 'documentation-workflow-state' });

const toolbar = domx('header', {
  class: 'documentation-studio-toolbar',
  role: 'toolbar',
  'aria-label': 'Documentation Studio tools',
}, [
  button('Toggle sidebar', () => sidebarOpen(!sidebarOpen()), { 'aria-controls': 'documentation-sidebar' }),
  button('Save', () => commands.execute('document.save')),
  button('Bold', () => commands.execute('document.bold')),
  button('Revisions', () => loadRevisions()),
  button('Resync', () => realtime.sync()),
  statusNode,
]);

const sidebar = domx('aside', {
  id: 'documentation-sidebar',
  class: 'documentation-studio-sidebar',
  'aria-label': 'Document tools',
}, [
  domx('section', { class: 'documentation-panel' }, [
    domx('h2', {}, ['Workflow']),
    workflowOutput,
    domx('div', { class: 'documentation-panel-actions' }, [
      button('Submit for review', () => transitionWorkflow('in_review')),
      button('Approve', () => transitionWorkflow('approved')),
      button('Publish', () => transitionWorkflow('published')),
      button('Return to draft', () => transitionWorkflow('draft')),
    ]),
  ]),
  domx('section', { class: 'documentation-panel' }, [
    domx('h2', {}, ['Comments']),
    commentInput,
    button('Add comment', () => createComment()),
    commentsList,
  ]),
  domx('section', { class: 'documentation-panel' }, [
    domx('h2', {}, ['Revisions']),
    domx('div', { class: 'documentation-panel-actions' }, [
      button('Refresh', () => loadRevisions()),
      button('Compare latest two', () => compareLatestRevisions()),
      button('Restore selected', () => restoreSelectedRevision()),
    ]),
    revisionsList,
    diffOutput,
  ]),
]);
root.replaceChildren(toolbar, canvas, sidebar);

const editor = createStudioEditor(canvas, dataset);
const socketUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/realtime`;
const socket = new RawSocketClient(socketUrl, {
  namespace: dataset.realtimeNamespace || '/editor',
  auth: {
    tenantId: dataset.tenantId,
    workspaceId: dataset.workspaceId,
  },
  autoConnect: false,
  reconnection: true,
});
socket.useRoutes(documentationStudioWsRoutes);

const transactionQueue = new OfflineOperationQueue({
  storageKey: `rawnode:editor:enterprise:${dataset.tenantId}:${dataset.workspaceId}:${dataset.documentId}`,
  maxOperations: 256,
  maxBytes: 2 * 1024 * 1024,
  persist: true,
  overflow: 'reject',
});
const offlineQueue = {
  async put(transaction) {
    if (!transactionQueue.get(transaction.id)) transactionQueue.enqueue({ ...transaction, documentId: dataset.documentId });
    transactionQueue.persistNow();
  },
  async delete(id) {
    transactionQueue.remove(id, 'realtime-ack');
    transactionQueue.persistNow();
  },
  async list(documentId) {
    return transactionQueue.list().filter((transaction) => String(transaction.documentId || documentId) === String(documentId));
  },
};

const transport = new RawSocketTransport(socket, { ackTimeout: 10_000 });
const realtime = new EditorRealtimeClient({
  transport,
  documentId: dataset.documentId,
  user: { id: dataset.userId },
  initialVersion: currentVersion(),
  maxPending: 256,
  offlineQueue,
  applySnapshot(documentValue) {
    editor.setDocument(documentValue, { preservePending: true });
    currentVersion(Number(documentValue.version || 0));
  },
  applyRemote(transaction, version) {
    currentVersion(Number(version || currentVersion()));
    return editor.applyTransaction(transaction, version);
  },
  rebase: async (remoteTransaction) => remoteTransaction,
});
editor.attachRealtime(realtime);

const commands = new StudioCommandRegistry();
commands.register({ id: 'document.save', label: 'Save', execute: () => editor.save() });
commands.register({ id: 'document.bold', label: 'Bold', execute: () => editor.commands().toggleMark('bold').run() });
commands.register({ id: 'document.revisions', label: 'Revisions', execute: () => loadRevisions() });
const plugins = new EditorPluginHost({ capabilities: new Set(['studio.commands', 'studio.panels']) });
await plugins.install({
  name: 'documentation-status',
  requires: ['studio.commands'],
  mount() {
    root.dataset.plugin = 'documentation-status';
    return () => delete root.dataset.plugin;
  },
});

let revisions = [];
const stops = [
  effect(() => { statusNode.textContent = status(); }),
  effect(() => { sidebar.hidden = !sidebarOpen(); }),
  effect(() => { workflowOutput.textContent = `Current state: ${workflowState()}`; }),
];

function reportError(error) {
  const code = error?.code || error?.payload?.error?.code || '';
  errorMessage(`${error?.message || error}${code ? ` (${code})` : ''}`);
  setTimeout(() => errorMessage(''), 6_000);
}

async function api(path = '', options = {}) {
  busy(true);
  try {
    const response = await fetch(`${dataset.apiBase}${path}`, {
      ...options,
      headers: {
        accept: 'application/json',
        ...(options.body ? { 'content-type': 'application/json' } : {}),
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
        ...(options.headers || {}),
      },
    });
    const payload = await response.json().catch(() => ({ ok: false, error: { message: response.statusText } }));
    if (!response.ok || payload.ok === false) {
      const error = new Error(payload.error?.message || `Request failed with status ${response.status}.`);
      Object.assign(error, payload.error || {}, { status: response.status, payload });
      throw error;
    }
    return payload;
  } finally {
    busy(false);
  }
}

async function loadComments() {
  const payload = await api('/comments');
  commentCount(payload.comments.length);
  commentsList.replaceChildren(...payload.comments.map((thread) => {
    const latest = thread.comments?.at?.(-1) || thread.comments?.[thread.comments.length - 1];
    const item = domx('li', { class: 'documentation-comment' }, [
      domx('p', {}, [latest?.body || 'Empty comment']),
      domx('small', {}, [`${thread.status} · ${thread.comments?.length || 0} message(s)`]),
      button(thread.status === 'resolved' ? 'Reopen' : 'Resolve', async () => {
        await api(`/comments/${encodeURIComponent(thread.id)}/resolve`, {
          method: 'POST',
          body: JSON.stringify({ resolved: thread.status !== 'resolved' }),
        });
        await loadComments();
      }),
    ]);
    return item;
  }));
}

async function createComment() {
  const body = commentInput.value.trim();
  if (!body) return;
  const selection = editor.getStudioSelection?.();
  const point = selection?.anchor || selection?.focus;
  const documentValue = editor.getDocument();
  const blockId = point?.blockId || documentValue?.blocks?.[0]?.id;
  if (!blockId) throw new Error('Select a document block before commenting.');
  await api('/comments', {
    method: 'POST',
    body: JSON.stringify({
      body,
      anchor: {
        blockId,
        from: selection?.anchor?.offset || 0,
        to: selection?.focus?.offset || selection?.anchor?.offset || 0,
      },
    }),
  });
  commentInput.value = '';
  await loadComments();
}

async function loadRevisions() {
  const payload = await api('/revisions?limit=100');
  revisions = payload.revisions || [];
  revisionsList.replaceChildren(...revisions.map((revision, index) => {
    const label = domx('label', {}, [
      domx('input', {
        type: 'radio',
        name: 'studio-revision',
        value: String(revision.version),
        checked: index === 0,
      }),
      ` Version ${revision.version} · ${revision.createdAt || revision.created_at || 'unknown time'}`,
    ]);
    return domx('li', {}, [label]);
  }));
}

async function compareLatestRevisions() {
  if (revisions.length < 2) await loadRevisions();
  if (revisions.length < 2) throw new Error('At least two revisions are required for comparison.');
  const right = revisions[0].version;
  const left = revisions[1].version;
  const payload = await api(`/diff/${encodeURIComponent(left)}/${encodeURIComponent(right)}`);
  diffOutput.hidden = false;
  diffOutput.textContent = JSON.stringify(payload.diff, null, 2);
}

async function restoreSelectedRevision() {
  const selected = revisionsList.querySelector('input[name="studio-revision"]:checked');
  if (!selected) throw new Error('Select a revision to restore.');
  const payload = await api(`/restore/${encodeURIComponent(selected.value)}`, { method: 'POST' });
  editor.setDocument(payload.document, { preservePending: false });
  currentVersion(Number(payload.document.version || 0));
  await loadRevisions();
}

async function transitionWorkflow(to) {
  const payload = await api('/workflow', {
    method: 'POST',
    body: JSON.stringify({
      to,
      expectedVersion: editor.getDocument()?.version,
      reason: `Studio transition to ${to}`,
    }),
  });
  workflowState(payload.document.workflow?.state || to);
  editor.setDocument(payload.document, { preservePending: true });
  currentVersion(Number(payload.document.version || currentVersion()));
}

realtime.on('status', ({ status: next }) => {
  connected(next === 'online');
  editor.setConnectionStatus(next);
});
realtime.on('pending', ({ count }) => pending(Number(count || 0)));
realtime.on('joined', (data) => {
  editor.renderPresence(data?.members || (data?.member ? [data.member] : []));
  if (data?.document?.workflow?.state) workflowState(data.document.workflow.state);
});
realtime.on('presence', (value) => editor.renderPresence(value));
realtime.on('comment', () => loadComments().catch(reportError));
realtime.on('transaction', () => currentVersion(realtime.serverVersion));
realtime.on('error', reportError);

editor.addEventListener('raw-editor:change', (event) => pending(Math.max(pending(), Number(event.detail?.pending || 0))));
editor.addEventListener('raw-editor:saved', (event) => {
  pending(Math.max(0, editor.getPendingOperations().length));
  currentVersion(Number(event.detail?.document?.version || currentVersion()));
});
editor.addEventListener('raw-editor:operation-error', (event) => reportError(event.detail?.error));
editor.addEventListener('raw-editor:conflict', (event) => {
  if (!event.detail?.automatic) reportError(event.detail?.error || new Error('Document conflict requires review.'));
});

window.addEventListener('documentation-studio:socket-disconnected', () => connected(false));
window.addEventListener('documentation-studio:socket-error', (event) => reportError(event.detail));

await realtime.connect({
  presence: {
    page: 'documentation-studio',
    selection: null,
  },
});
await Promise.all([loadComments(), loadRevisions()]);

let destroyed = false;
async function destroy() {
  if (destroyed) return;
  destroyed = true;
  transactionQueue.persistNow();
  for (const stop of stops.splice(0)) stop?.();
  await plugins.destroy();
  await realtime.destroy();
  socket.unuseRoutes();
  await editor.destroyStudioAdapter?.();
}
window.addEventListener('pagehide', () => { void destroy(); }, { once: true });
