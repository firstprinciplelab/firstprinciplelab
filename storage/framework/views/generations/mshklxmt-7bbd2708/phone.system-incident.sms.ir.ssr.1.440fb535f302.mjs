'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "phone.system-incident.sms",
  "file": "phone/system-incident/sms.rnv",
  "hash": "440fb535f302d780c5261a8f54111b80a3b8716d27ac5ebebc0d7b5486e65794",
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
      },
      {
        "id": 1,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 2,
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
_out += "System Incident\n\nHi ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.user?.name)));
_out += "<!--/rv:t:0-->";
_out += ", ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.message ?? 'your RawNode notification is ready.')));
_out += "<!--/rv:t:1-->";
_out += "\n";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.url ?? '')));
_out += "<!--/rv:t:2-->";
_out += "\n";
return _out;
}
