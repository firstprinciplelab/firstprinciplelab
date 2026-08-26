'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "mail.platform-welcome.html",
  "file": "mail/platform-welcome/html.rnv",
  "hash": "86d592a3f44aeaca73fe0bb1180803d95de06c176abd5d538bc12961a261ba50",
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
_out += "<h1 style=\"margin:0 0 16px\">Hello, ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.user?.name)));
_out += "<!--/rv:t:0-->";
_out += "</h1>\n<p style=\"margin:0 0 24px\">Platform Welcome</p>\n";
if (data.actionUrl) {
_out += "\n<p><a";
_out += " href=\"";
_out += escape(__rv_u((data.actionUrl)));
_out += "\"";
_out += " style=\"display:inline-block;padding:12px 20px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px\">Continue</a></p>\n";
}
_out += "\n";
return _out;
}
