'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "my-view",
  "file": "my-view.rnv",
  "hash": "62ca0f7f3a2de7b677c9fbfe41d7c7ef5221c31e2445de42ca6c2ad1995de549",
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
_out += "\n<div>\n    <h1>my-view</h1>\n\n    <p>\n        This view was generated using <strong>raw make:view</strong>.\n    </p>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
