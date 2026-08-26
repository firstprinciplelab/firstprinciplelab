'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "editor.preview.collaborative-document",
  "file": "editor/preview/collaborative-document.rnv",
  "hash": "3d8d520889a769453cfc2f633a29cdfa78c788660fee88edecc601417471f9eb",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "editor::layouts.preview"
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
data.$sys.setExtends('editor::layouts.preview');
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
