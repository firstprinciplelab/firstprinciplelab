'use strict';

import * as Editor from 'rawnode/editor';

const commandClasses = [
  'EditorDoctorCommand',
  'EditorInspectCommand',
  'EditorHistoryCommand',
  'EditorRestoreCommand',
  'EditorExportCommand',
  'EditorImportCommand',
  'EditorMigrateSchemaCommand',
  'EditorCompactCommand',
  'EditorPruneCommand',
  'MakeEditorBlockCommand',
  'MakeEditorMarkCommand',
  'MakeEditorPolicyCommand',
];
const commands = commandClasses.map((name) => {
  const Command = Editor[name];
  return {
    className: name,
    signature: Command?.signature || null,
    description: Command?.description || null,
  };
});
process.stdout.write(`${JSON.stringify(commands, null, 2)}\n`);
