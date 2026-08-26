'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import * as Editor from 'rawnode/editor';

const expected = new Map([
  ['EditorDoctorCommand', 'editor:doctor {--json}'],
  ['EditorInspectCommand', 'editor:inspect {id} {--tenant=} {--full}'],
  ['EditorHistoryCommand', 'editor:history {id} {--tenant=} {--limit=50}'],
  ['EditorRestoreCommand', 'editor:restore {id} {version} {--tenant=} {--actor=}'],
  ['EditorExportCommand', 'editor:export {id} {--format=json} {--path=} {--tenant=} {--workspace=}'],
  ['EditorImportCommand', 'editor:import {path} {--id=} {--tenant=} {--workspace=} {--max-bytes=10485760}'],
  ['EditorMigrateSchemaCommand', 'editor:migrate-schema {--tenant=} {--workspace=} {--limit=1000} {--dry-run}'],
  ['EditorCompactCommand', 'editor:compact {id} {--keep=250} {--tenant=} {--workspace=} {--dry-run}'],
  ['EditorPruneCommand', 'editor:prune {id} {--days=365} {--tenant=} {--workspace=} {--operations} {--revisions} {--dry-run}'],
  ['MakeEditorBlockCommand', 'make:editor-block {name} {--client} {--test}'],
  ['MakeEditorMarkCommand', 'make:editor-mark {name}'],
  ['MakeEditorPolicyCommand', 'make:editor-policy {name=EditorPolicy}'],
]);

// Current command metadata is instance-owned because commands receive the app
// container in their constructors.
test('command signatures are exact', () => {
  const app = { resolve() { return null; } };
  for (const [name, signature] of expected) {
    const command = new Editor[name](app);
    assert.equal(command.signature, signature, name);
  }
});
