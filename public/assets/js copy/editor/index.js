
// resources/assets/js/editor/index.js

import { RawEditor } from './RawEditor.js';

if (!customElements.get('raw-editor')) {
  customElements.define('raw-editor', RawEditor);
}

window.RawNodeEditor = {
  ...(window.RawNodeEditor || {}),
  RawEditor,
};