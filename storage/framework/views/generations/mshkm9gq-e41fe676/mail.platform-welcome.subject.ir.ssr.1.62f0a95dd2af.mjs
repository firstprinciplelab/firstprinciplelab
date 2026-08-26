'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "mail.platform-welcome.subject",
  "file": "mail/platform-welcome/subject.rnv",
  "hash": "62f0a95dd2afbf822d9b2ca373e0ad005181c9748313cf46fb1f5633a606297c",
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
_out += "Platform Welcome for ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.user?.name)));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
