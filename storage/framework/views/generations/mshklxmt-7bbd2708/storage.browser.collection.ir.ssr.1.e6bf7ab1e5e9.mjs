'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.browser.collection",
  "file": "storage/browser/collection.rnv",
  "hash": "e6bf7ab1e5e904ba0d310aa8c3457db2604db84ab34307c164ccb7284be04460",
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
_out += "<section><h2>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.collection?.name)));
_out += "<!--/rv:t:0-->";
_out += "</h2><p>";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.assets.length ?? 0)));
_out += "<!--/rv:t:1-->";
_out += " assets</p></section>\n";
return _out;
}
