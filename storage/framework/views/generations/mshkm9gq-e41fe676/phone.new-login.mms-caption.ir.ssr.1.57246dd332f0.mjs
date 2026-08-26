'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "phone.new-login.mms-caption",
  "file": "phone/new-login/mms-caption.rnv",
  "hash": "57246dd332f069bc96165208eea598ed4e77a796d669adc3e0b39b64e80af30b",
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
_out += "New Login — ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.message ?? 'Open the attached media for details.')));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
