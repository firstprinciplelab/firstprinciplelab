'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "editor.published.collaborative-document",
  "file": "editor/published/collaborative-document.rnv",
  "hash": "10916053718dbd618f875b1396e71dcb3da90cb4f2710e29153f50156b61c3d0",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "editor::layouts.published"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 0,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('editor::layouts.published');
_out += "\n";
data.$sys.startSection('content', _out.length);
_out += "\n";
_out += "<!--rv:h:0-->";
_out += __rv_raw(__rv_u((data.content)), "html");
_out += "<!--/rv:h:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
