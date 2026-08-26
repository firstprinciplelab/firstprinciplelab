'use strict';

import { RawEditor, EditorCommandChain } from './RawEditor.js';
import { RawEditorState } from './RawEditorState.js';
import { EditorRealtimeClient } from './EditorRealtimeClient.js';
import { OfflineOperationQueue } from './transport/OfflineOperationQueue.js';
import { ClientSchema } from './schema/ClientSchema.js';
import { EditorCodePreview } from './components/EditorCodePreview.js';
import * as operations from './operations.js';

if (typeof customElements !== 'undefined' && !customElements.get('raw-editor')) {
  customElements.define('raw-editor', RawEditor);
}

if (typeof window !== 'undefined') {
  window.RawNodeEditor = {
    ...(window.RawNodeEditor || {}),
    RawEditor,
    RawEditorState,
    EditorRealtimeClient,
    OfflineOperationQueue,
    ClientSchema,
    EditorCommandChain,
    EditorCodePreview,
    operations,
    registerBlock(type, definition) {
      this.blocks = { ...(this.blocks || {}), [String(type)]: definition };
      return this;
    },
  };
}

export {
  RawEditor,
  RawEditorState,
  EditorRealtimeClient,
  OfflineOperationQueue,
  ClientSchema,
  EditorCommandChain,
  EditorCodePreview,
  operations,
};

export * from './operations.js';
