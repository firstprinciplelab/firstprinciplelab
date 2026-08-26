'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "reactive.users",
  "file": "reactive/users.rnv",
  "hash": "38d905e9830f8178c3fcf5b25a26b8d086922094b48a158e209d31c6fa0a36ef",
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
data.$sys.startSection('title', 'Users', _out.length);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n  <div\n    data-rn-component=\"users\"\n    data-rn-props='{\"title\":\"Users\"}'\n  ></div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app/components/reactive/index.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
