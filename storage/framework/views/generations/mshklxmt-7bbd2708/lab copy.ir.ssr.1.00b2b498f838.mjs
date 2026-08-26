'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "lab copy",
  "file": "lab copy.rnv",
  "hash": "00b2b498f8383dbfed5cf2ead2debd1b6e7e46fec35573b95cec5b240229ecf6",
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
_out += "\n";
data.$sys.startSection('content', _out.length);
_out += "\n ";
_out += await data.__live('Counter');
_out += "\n";
_out = data.$sys.endSection(_out);
return _out;
}
