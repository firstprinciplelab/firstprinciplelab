'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "Protector",
  "file": "Protector.rnv",
  "hash": "59fbaa3b1f93c82b8b55175a527ffa14c077d21a4e26eb5864964c7d28c4e3f4",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.app"
  ],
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
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div>\n    <h1>Protector</h1>\n\n    <p>\n        This view was generated using <strong>raw make:view</strong>.\n    </p>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
