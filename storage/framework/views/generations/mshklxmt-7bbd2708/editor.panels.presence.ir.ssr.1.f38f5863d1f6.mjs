'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "editor.panels.presence",
  "file": "editor/panels/presence.rnv",
  "hash": "f38f5863d1f6f927f5906c35db4136f994e8ec12f28935847d14d3ea88db7012",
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
_out += "<section class=\"editor-panel editor-panel--presence\"><h2>Presence</h2><div data-editor-panel=\"presence\"></div></section>\n";
return _out;
}
