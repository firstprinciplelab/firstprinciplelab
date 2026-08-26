'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "phone.system-incident.mms-caption",
  "file": "phone/system-incident/mms-caption.rnv",
  "hash": "70d853afa5b49756df0f5e40ee3c41fe4d8001ac56d830dcabdf0bd69c852176",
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
_out += "System Incident — ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.message ?? 'Open the attached media for details.')));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
