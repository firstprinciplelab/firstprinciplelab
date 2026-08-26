'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "phone.new-login.sms",
  "file": "phone/new-login/sms.rnv",
  "hash": "a8886ba7897121a8d8551072b92836305db0529c8344ad14bc1780991a35845c",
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
_out += "New Login\n\nHi ";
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
