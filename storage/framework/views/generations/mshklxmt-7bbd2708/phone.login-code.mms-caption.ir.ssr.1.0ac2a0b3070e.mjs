'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "phone.login-code.mms-caption",
  "file": "phone/login-code/mms-caption.rnv",
  "hash": "0ac2a0b3070e09ccbe4bb0f5af1d22507e47af070d17efc89d3a7b0bec38f9ae",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 0,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "Login Code — ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.message ?? 'Open the attached media for details.')));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
