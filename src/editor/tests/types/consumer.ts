import {
  createEditorConfig,
  createDefaultEditorSchema,
  createEditorDocument,
  type EditorDocument,
  type EditorOperation,
  EditorEngine,
  MemoryEditorRepository,
  MemoryEditorHistoryRepository,
  createEditorTestHarness,
} from 'rawnode-editor-enterprise-v2';
import { RawEditorState, updateBlockOperation, type RawEditorStateSnapshot } from 'rawnode-editor-enterprise-v2/client';
import { EditorAssertions } from 'rawnode-editor-enterprise-v2/testing';

const config = createEditorConfig({ profile: 'testing' });
const schema = createDefaultEditorSchema({ version: config.schema.version });
const document: EditorDocument = createEditorDocument({ id: 'typed', blocks: [{ id: 'b1', type: 'paragraph', children: [{ text: 'hello', bold: true }] }] }, schema);
const operation: EditorOperation = updateBlockOperation(document, 'b1', { children: [{ text: 'world' }] });
const state = new RawEditorState(document);
const snapshot: RawEditorStateSnapshot = state.snapshot();
void snapshot;

const engine = new EditorEngine({
  config,
  schema,
  repository: new MemoryEditorRepository(),
  history: new MemoryEditorHistoryRepository(),
});
void engine.apply(document.id, operation, { actorId: 'typed-user' });

const harness = createEditorTestHarness({ seed: 'types' });
EditorAssertions.document(harness.document({ id: 'factory' }), { id: 'factory' });
