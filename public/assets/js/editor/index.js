
// resources/assets/js/editor/index.js

import { RawEditor } from './RawEditor.js';

if (!customElements.get('raw-editor')) {
  customElements.define('raw-editor', RawEditor);
}

window.RawNodeEditor = {
  ...(window.RawNodeEditor || {}),
  RawEditor,
};

export * as Enterprise from './enterprise/index.js';

export * as Studio from './studio/index.js';
