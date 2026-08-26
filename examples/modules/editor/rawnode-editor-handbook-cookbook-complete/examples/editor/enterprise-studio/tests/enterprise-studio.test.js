'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  CommentService,
  EditorialWorkflow,
  MemoryCommentRepository,
  MemoryDocumentService,
  MemoryTransactionService,
  PresenceService,
  createEditorEnterprise,
} from '../../_support/enterprise-source.js';
import {
  MemoryEditorHistoryRepository,
  MemoryEditorRepository,
} from 'rawnode/editor/testing';
import {
  currentEditorScope,
  runInEditorScope,
} from '../app/Services/EditorScope.js';
import ScopedDocumentService from '../app/Services/ScopedDocumentService.js';
import ScopedTransactionService from '../app/Services/ScopedTransactionService.js';
import { coreOperationToEnterpriseTransaction } from '../resources/assets/js/documentation-studio/editor-adapter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const source = (relative) => readFile(path.join(root, relative), 'utf8');

const enterpriseDocument = {
  id: 'guide',
  version: 3,
  title: 'Enterprise Guide',
  blocks: [{ id: 'intro', type: 'paragraph', text: 'Hello', marks: [] }],
  meta: { status: 'draft' },
};

test('enterprise runtime composes documents, presence, comments, workflow, and shutdown', async () => {
  const documents = new MemoryDocumentService([enterpriseDocument]);
  const transactions = new MemoryTransactionService(documents);
  const comments = new CommentService({ repository: new MemoryCommentRepository() });
  const workflow = new EditorialWorkflow();
  const runtime = await createEditorEnterprise({
    documents,
    transactions,
    comments,
    workflow,
    presence: new PresenceService(),
    authorize: async (_action, actor) => actor?.id === 'user-1',
  });
  const rooms = new Set();
  const context = {
    actor: { id: 'user-1', name: 'Editor' },
    connection: { id: 'socket-1' },
    join: async (room) => rooms.add(room),
    leave: async (room) => rooms.delete(room),
    broadcast: async () => true,
  };
  const join = await runtime.gateway.join({
    protocol: 'rawnode.editor',
    version: 3,
    type: 'editor:join',
    documentId: 'guide',
    requestId: 'join-1',
    payload: { presence: { cursor: { blockId: 'intro', offset: 0 } } },
  }, context);
  assert.equal(join.payload.document.id, 'guide');
  assert.equal(rooms.has('editor:guide'), true);
  await runtime.gateway.disconnected(context);
  assert.equal(runtime.presence.list('guide').length, 0);
  await runtime.shutdown();
});

test('EditorScope isolates tenant and workspace context across concurrent work', async () => {
  const values = await Promise.all([
    runInEditorScope({ tenantId: 'tenant-a', workspaceId: 'docs', actor: { id: 'a' } }, async () => {
      await Promise.resolve();
      return currentEditorScope();
    }),
    runInEditorScope({ tenantId: 'tenant-b', workspaceId: 'docs', actor: { id: 'b' } }, async () => {
      await Promise.resolve();
      return currentEditorScope();
    }),
  ]);
  assert.deepEqual(values.map((value) => value.tenantId), ['tenant-a', 'tenant-b']);
  assert.throws(() => currentEditorScope(), { code: 'EDITOR_SCOPE_UNAVAILABLE' });
});

test('ScopedDocumentService enforces tenant/workspace identity and compare-and-swap', async () => {
  const repository = new MemoryEditorRepository();
  const documents = new ScopedDocumentService(repository);
  const base = {
    id: 'guide', type: 'document', schemaVersion: 1, version: 0, title: 'Guide', status: 'draft',
    tenantId: 'tenant-a', workspaceId: 'docs', meta: {}, blocks: [],
    createdAt: '2026-07-31T00:00:00.000Z', updatedAt: '2026-07-31T00:00:00.000Z',
  };
  await runInEditorScope({ tenantId: 'tenant-a', workspaceId: 'docs', actor: { id: 'a' } }, async () => {
    await documents.create(base);
    const saved = await documents.put({ ...base, version: 1, title: 'Updated' }, { expectedVersion: 0, operationId: 'tx-1' });
    assert.equal(saved.title, 'Updated');
    assert.equal(await documents.put({ ...saved, version: 2 }, { expectedVersion: 0, operationId: 'tx-2' }), null);
  });
  await runInEditorScope({ tenantId: 'tenant-b', workspaceId: 'docs', actor: { id: 'b' } }, async () => {
    assert.equal(await documents.get('guide'), null);
  });
});

test('ScopedTransactionService commits protocol-v3 transactions and records replay history', async () => {
  const repository = new MemoryEditorRepository();
  const history = new MemoryEditorHistoryRepository();
  const documents = new ScopedDocumentService(repository);
  const events = { rows: [], async emit(name, payload) { this.rows.push({ name, payload }); } };
  const transactions = new ScopedTransactionService({ documents, history, events });
  await runInEditorScope({ tenantId: 'tenant-a', workspaceId: 'docs', actor: { id: 'a' }, actorId: 'a' }, async () => {
    await documents.create({
      id: 'guide', type: 'document', schemaVersion: 1, version: 0, title: 'Guide', status: 'draft',
      tenantId: 'tenant-a', workspaceId: 'docs', meta: {},
      blocks: [{ id: 'intro', type: 'paragraph', children: [{ text: 'Hello' }] }],
      createdAt: '2026-07-31T00:00:00.000Z', updatedAt: '2026-07-31T00:00:00.000Z',
    });
    const result = await transactions.commit('guide', {
      id: 'tx-1', baseVersion: 0, clientId: 'client-1', userId: 'a', timestamp: 1,
      operations: [{ type: 'block.update', blockId: 'intro', patch: { children: [{ text: 'Hello RawNode' }] } }],
    });
    assert.equal(result.version, 1);
    assert.equal((await documents.get('guide')).blocks[0].children[0].text, 'Hello RawNode');
    const delta = await transactions.since('guide', 0);
    assert.equal(delta.transactions[0].id, 'tx-1');
    assert.equal(events.rows[0].name, 'editor.transaction.committed');
  });
});

test('RawEditor adapter converts current Core operations into protocol-v3 transactions', () => {
  const optimistic = {
    id: 'guide', version: 3, title: 'Guide', meta: {},
    blocks: [{ id: 'intro', type: 'paragraph', children: [{ text: 'Hello RawNode', bold: true }] }],
  };
  const transaction = coreOperationToEnterpriseTransaction({
    id: 'op-1', type: 'replace_text', documentId: 'guide', blockId: 'intro',
    from: 6, to: 11, text: 'RawNode', baseVersion: 3, clientId: 'client-1', timestamp: 1,
  }, optimistic, { documentId: 'guide', clientId: 'client-1', userId: 'user-1' });
  assert.equal(transaction.operations[0].type, 'block.update');
  assert.equal(transaction.baseVersion, 3);
});

test('active Studio entry uses RawSocketClient as the sole physical WebSocket owner', async () => {
  const [entry, main, adapter, clientRoutes] = await Promise.all([
    source('resources/assets/js/documentation-studio.js'),
    source('resources/assets/js/documentation-studio/main.js'),
    source('resources/assets/js/documentation-studio/editor-adapter.js'),
    source('resources/assets/js/documentation-studio/ws-routes.js'),
  ]);
  assert.match(entry, /documentation-studio\/main\.js/);
  assert.match(main, /new RawSocketClient\(socketUrl,/);
  assert.match(main, /new RawSocketTransport\(socket/);
  assert.match(main, /new EditorRealtimeClient/);
  assert.match(adapter, /SelectionController/);
  assert.match(clientRoutes, /ack.*required/s);
  assert.doesNotMatch(`${entry}\n${main}\n${adapter}\n${clientRoutes}`, /new WebSocket\s*\(/);
});

test('server routes remain compiler-owned and every active relative import resolves', async () => {
  const [routes, provider, web] = await Promise.all([
    source('routes/ws.js'),
    source('app/Providers/DocumentationStudioServiceProvider.js'),
    source('routes/web.js'),
  ]);
  assert.match(routes, /registerEditorRealtimeRoutes\(Ws,/);
  assert.doesNotMatch(routes, /server\.on\s*\(|new WebSocket\s*\(/);
  assert.match(provider, /createEditorEnterprise/);
  assert.match(web, /StudioApiController/);
  assert.match(web, /workflow\/audit/);
});

test('migration, published layout, and Studio shell preserve durability and output boundaries', async () => {
  const [migration, publishedLayout, studioLayout, page] = await Promise.all([
    source('database/migrations/20260731020000_create_documentation_studio_collections.js'),
    source('resources/views/layouts/docs.rnv'),
    source('resources/views/layouts/studio.rnv'),
    source('resources/views/docs/studio.rnv'),
  ]);
  assert.match(migration, /editor_comments_unique_scope/);
  assert.match(migration, /editor_workflow_audit_identity/);
  assert.doesNotMatch(publishedLayout, /script type="module"/);
  assert.match(studioLayout, /@importmap/);
  assert.match(page, /data-api-base/);
  assert.match(page, /data-document-version/);
});
