'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "sdspa-sample",
  "file": "sdspa-sample.rnv",
  "hash": "89a75bbb5c96100c14ea99afb1e30563f66014b90471218630374a911aef0090",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.sdspa"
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
data.$sys.setExtends('layouts.sdspa');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('description', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startPush('styles', _out.length, "push");
_out += "\n";
_out = data.$sys.endPush(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startPush('vendor-scripts', _out.length, "push");
_out += "\n";
_out = data.$sys.endPush(_out);
_out += "\n\n";
data.$sys.startPush('scripts', _out.length, "push");
_out += "\n";
_out = data.$sys.endPush(_out);
_out += "\n";
return _out;
}
