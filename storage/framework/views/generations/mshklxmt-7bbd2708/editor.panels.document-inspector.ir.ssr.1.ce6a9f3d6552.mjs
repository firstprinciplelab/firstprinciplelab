'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "editor.panels.document-inspector",
  "file": "editor/panels/document-inspector.rnv",
  "hash": "ce6a9f3d655239a9aa0eec1390736e24e5bb5d559cefad919fab5a5c74dead88",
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
_out += "<section class=\"editor-panel editor-panel--document-inspector\"><h2>Document Inspector</h2><div data-editor-panel=\"document-inspector\"></div></section>\n";
return _out;
}
