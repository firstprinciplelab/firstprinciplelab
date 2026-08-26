'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "reactive.protocol",
  "file": "reactive/protocol.rnv",
  "hash": "47de7ed76e1ee91d571a8b29888af55585e542fbb6f0d37605d64d0bdb511867",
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
data.$sys.startSection('title', 'Protocol', _out.length);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n  <div\n    data-rn-component=\"protocol\"\n    data-rn-props='{\"title\":\"Protocol\"}'\n  ></div>\n";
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
