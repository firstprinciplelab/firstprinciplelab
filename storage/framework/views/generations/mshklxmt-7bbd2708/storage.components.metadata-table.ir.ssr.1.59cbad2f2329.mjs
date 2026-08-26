'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.components.metadata-table",
  "file": "storage/components/metadata-table.rnv",
  "hash": "59cbad2f2329669ce9aed783bf52a6fb5dc1754f7da7fbf754bbeb27749cff69",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 0,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<span class=\"storage-metadata-table\">";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.value ?? '')));
_out += "<!--/rv:t:0-->";
_out += "</span>\n";
return _out;
}
