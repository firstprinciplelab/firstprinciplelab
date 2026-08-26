'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.layouts.asset",
  "file": "storage/layouts/asset.rnv",
  "hash": "f851d822931676b87a92afcca05319eb23c131820d0e3833029aea6b220b5a16",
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
      },
      {
        "id": 1,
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
_out += "<main class=\"storage-layout\"><header><h1>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title ?? 'Storage Asset')));
_out += "<!--/rv:t:0-->";
_out += "</h1></header><section>";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.content)));
_out += "<!--/rv:t:1-->";
_out += "</section></main>\n";
return _out;
}
