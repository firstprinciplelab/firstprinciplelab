'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.components.upload-progress",
  "file": "storage/components/upload-progress.rnv",
  "hash": "a005baa425cdb9c584c2ef39c5f16e83ff6d2eecbcb2fd62971549c9be25ac3c",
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
_out += "<span class=\"storage-upload-progress\">";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.value ?? '')));
_out += "<!--/rv:t:0-->";
_out += "</span>\n";
return _out;
}
