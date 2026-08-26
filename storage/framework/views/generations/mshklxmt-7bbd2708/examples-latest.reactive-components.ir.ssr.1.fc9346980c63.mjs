'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "examples-latest.reactive-components",
  "file": "examples-latest/reactive-components.rnv",
  "hash": "fc9346980c63c27b8689bfe30fbdf17a3a8db4a20e162430932fa5a4e920a54b",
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
data.$sys.startSection('title', 'RawNode Reactive Components', _out.length);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n  <section class=\"container py-4\">\n    <h1>RawNode Reactive Components</h1>\n\n    <h2>Standalone browser component</h2>\n\n    <div\n      data-rn-component=\"counter\"\n      data-rn-props='{\n        \"count\": 5,\n        \"title\": \"Reactive Counter\"\n      }'\n    ></div>\n  </section>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <script\n    type=\"module\"";
_out += "\n    src=\"";
_out += escape(__rv_u((data.asset('js/app/components/reactive/index.js'))));
_out += "?v=2";
_out += "\"";
_out += ">\n  </script>\n  <script>\n     console.log(' it is suposed to work');\n  </script>\n";
_out = data.$sys.endSection(_out);
return _out;
}
