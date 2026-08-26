'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "editor.panels.outline",
  "file": "editor/panels/outline.rnv",
  "hash": "0bc223fb356eeb75dc553dac6835e202dbcb386723fd1ddfcf6041ee6d5c9d06",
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
_out += "<section class=\"editor-panel editor-panel--outline\"><h2>Outline</h2><div data-editor-panel=\"outline\"></div></section>\n";
return _out;
}
