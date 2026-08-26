'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "editor.panels.block-inspector",
  "file": "editor/panels/block-inspector.rnv",
  "hash": "7808aa44626ae7951ea3c99e96935461d0c8addcc0ad2154d9c8cdd577fc9203",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<section class=\"editor-panel editor-panel--block-inspector\"><h2>Block Inspector</h2><div data-editor-panel=\"block-inspector\"></div></section>\n";
return _out;
}
