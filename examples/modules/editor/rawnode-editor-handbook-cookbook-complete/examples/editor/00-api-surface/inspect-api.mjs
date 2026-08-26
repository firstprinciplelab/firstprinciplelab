'use strict';

import * as Core from 'rawnode/editor';
import * as Testing from 'rawnode/editor/testing';
import editorConfig from 'rawnode/editor/config';
import * as Client from 'rawnode/editor/client';

const requiredCore = [
  'EditorEngine',
  'EditorSchema',
  'createDefaultEditorSchema',
  'createEditorDocument',
  'applyEditorOperationDetailed',
  'EditorManager',
  'registerEditorRoutes',
];
const requiredTesting = [
  'MemoryEditorRepository',
  'MemoryEditorHistoryRepository',
  'MemoryEditorOutboxRepository',
  'createEditorTestHarness',
];
const requiredClient = [
  'RawEditor',
  'RawEditorState',
  'EditorRealtimeClient',
  'OfflineOperationQueue',
  'ClientSchema',
  'EditorCommandChain',
];

for (const name of requiredCore) {
  if (!(name in Core)) throw new Error(`Missing Core export: ${name}`);
}
for (const name of requiredTesting) {
  if (!(name in Testing)) throw new Error(`Missing testing export: ${name}`);
}
for (const name of requiredClient) {
  if (!(name in Client)) throw new Error(`Missing client export: ${name}`);
}

const result = {
  core: requiredCore,
  testing: requiredTesting,
  client: requiredClient,
  configCollection: editorConfig.collection,
  enterprisePublished: false,
  studioPublished: false,
};

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
