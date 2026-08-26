'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "storage.components.asset-card",
  "file": "storage/components/asset-card.rnv",
  "hash": "cadcf463b2b0cb75937a6cdf8041595ca7db70bc45154cadb711cc07f5dce81b",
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
_out += "<span class=\"storage-asset-card\">";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.value ?? '')));
_out += "<!--/rv:t:0-->";
_out += "</span>\n";
return _out;
}
