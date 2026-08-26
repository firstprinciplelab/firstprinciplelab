'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "mail.platform-welcome.text",
  "file": "mail/platform-welcome/text.rnv",
  "hash": "5588f5df9565ebfaf977057dc489298a6ec915a12890780554a4056b7eceef27",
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
_out += "Hello, ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.user?.name)));
_out += "<!--/rv:t:0-->";
_out += "\n\nPlatform Welcome\n\n";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.actionUrl)));
_out += "<!--/rv:t:1-->";
_out += "\n\nThank you,\n";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.appName)));
_out += "<!--/rv:t:2-->";
_out += "\n";
return _out;
}
