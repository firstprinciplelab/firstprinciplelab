'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "reactive.counter",
  "file": "reactive/counter.rnv",
  "hash": "7a04d1b4d0a46af1bd8b28736194e63d7a2717d748b56ff3cbc2761a4867cdbb",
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
data.$sys.startSection('title', 'Counter', _out.length);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n  <div\n    data-rn-component=\"counter\"\n    data-rn-props='{\"title\":\"Counter\"}'\n  ></div>\n";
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
