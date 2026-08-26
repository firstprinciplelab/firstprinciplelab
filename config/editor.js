'use strict';

export default {
  collection: 'editor_documents',

  autosave: {
    enabled: true,
    debounceMs: 450,
  },

  realtime: {
    enabled: true,
    roomPrefix: 'editor:',
    presence: true,
  },

  security: {
    maxBlocks: 2000,
    maxBlockBytes: 256 * 1024,
    maxDocumentBytes: 5 * 1024 * 1024,
    allowRawHtml: false,
  },

  rendering: {
    codeTheme: 'vs-modern',
    codeLineNumbers: true,
  },

  revisions: {
    enabled: true,
    snapshotEvery: 25,
  },
};