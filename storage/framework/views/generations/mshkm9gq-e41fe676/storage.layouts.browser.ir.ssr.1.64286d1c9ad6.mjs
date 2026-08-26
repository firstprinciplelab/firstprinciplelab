'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "storage.layouts.browser",
  "file": "storage/layouts/browser.rnv",
  "hash": "64286d1c9ad65678fcd0d4783161d114ebbf55a415487932ee69524b2628cbd4",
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
_out += "<main class=\"storage-browser\"><header><h1>RawNode Storage</h1></header><section>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.content)));
_out += "<!--/rv:t:0-->";
_out += "</section></main>\n";
return _out;
}
