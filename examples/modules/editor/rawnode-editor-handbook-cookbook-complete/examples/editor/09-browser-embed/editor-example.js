'use strict';

import {
  RawEditor,
  RawEditorState,
} from '#editor-client';

const editor = document.querySelector('raw-editor');
if (!(editor instanceof RawEditor)) throw new Error('RawEditor custom element was not registered.');

editor.addEventListener('editor:ready', (event) => {
  console.info('[editor-example] ready', event.detail);
});
editor.addEventListener('editor:error', (event) => {
  console.error('[editor-example] error', event.detail);
});

window.EditorExample = Object.freeze({ editor, RawEditorState });
