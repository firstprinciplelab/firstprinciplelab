'use strict';

export const imports = Object.freeze({
  '#editor-client': '/assets/js/editor/index.js',
  '#article-editor': '/assets/js/article-editor.js',
});

export default Object.freeze({
  imports,
  scopes: Object.freeze({}),
  integrity: Object.freeze({}),
  preload: Object.freeze(['#editor-client', '#article-editor']),
});
