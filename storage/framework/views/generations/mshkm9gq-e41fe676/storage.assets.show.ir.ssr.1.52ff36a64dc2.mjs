'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "storage.assets.show",
  "file": "storage/assets/show.rnv",
  "hash": "52ff36a64dc29843f84d965a4fdabb8b1099d2d2d03d1df75f9e5471690900b8",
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
      },
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 4,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 5,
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
_out += "<article class=\"storage-asset\"><h2>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.asset.filename ?? data.asset.uri)));
_out += "<!--/rv:t:0-->";
_out += "</h2><dl><dt>URI</dt><dd>";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.asset?.uri)));
_out += "<!--/rv:t:1-->";
_out += "</dd><dt>Content type</dt><dd>";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.asset?.contentType)));
_out += "<!--/rv:t:2-->";
_out += "</dd><dt>Bytes</dt><dd>";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.asset?.size)));
_out += "<!--/rv:t:3-->";
_out += "</dd><dt>Visibility</dt><dd>";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.asset?.visibility)));
_out += "<!--/rv:t:4-->";
_out += "</dd><dt>Integrity</dt><dd>";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.asset.integrity.status ?? 'unknown')));
_out += "<!--/rv:t:5-->";
_out += "</dd></dl></article>\n";
return _out;
}
