'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "reactive.post",
  "file": "reactive/post.rnv",
  "hash": "5d5e22da2f7ef1db459ac46f01eccfd47329926dfea2ac6dea334a3d914e91c7",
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
data.$sys.startSection('title', 'Post', _out.length);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n  <div\n    data-rn-component=\"post\"\n    data-rn-props='{\"title\":\"Post\"}'\n  ></div>\n";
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
