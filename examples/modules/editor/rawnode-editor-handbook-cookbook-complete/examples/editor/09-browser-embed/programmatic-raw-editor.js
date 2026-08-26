'use strict';

import { RawEditor } from '#editor-client';

export async function mountProgrammaticEditor(container, document) {
  const editor = new RawEditor();
  editor.setAttribute('document-id', document.id);
  editor.setAttribute('endpoint', `/api/editor/${encodeURIComponent(document.id)}`);
  editor.setDocument(document, { base: true, clearPending: true });
  container.append(editor);
  await editor.commands()
    .focus()
    .insertBlock('paragraph', { text: 'Programmatically inserted' })
    .save()
    .run();
  return {
    editor,
    document: editor.getDocument(),
    committed: editor.getCommittedDocument(),
    pending: editor.getPendingOperations(),
    dispose() {
      editor.remove();
    },
  };
}
