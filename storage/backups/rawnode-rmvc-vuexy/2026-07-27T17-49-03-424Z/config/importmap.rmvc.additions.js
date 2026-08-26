'use strict';

/**
 * Merge these entries into the exported `imports` object in config/importmap.js.
 * Native import maps use trailing-slash prefixes, never `*` wildcards.
 */
export const rmvcImports = Object.freeze({
  '#mvc': '/assets/js/reactive/core/mvc.js',
  '#mvc/': '/assets/js/reactive/core/',
  '#rmvc/': '/assets/js/rmvc/',
});

export default rmvcImports;
