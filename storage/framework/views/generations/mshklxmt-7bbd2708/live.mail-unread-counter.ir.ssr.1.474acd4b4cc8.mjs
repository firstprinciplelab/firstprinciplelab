'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.mail-unread-counter",
  "file": "live/mail-unread-counter.rnv",
  "hash": "474acd4b4cc8c70384dabaaa2e9f81f94cd7f34358fc930bb5a0a7f7682ab1ff",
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
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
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
_out += "<a";
_out += "\n  href=\"";
_out += escape(__rv_u((data.href || '/app-email')));
_out += "\"";
_out += "\n  class=\"d-inline-flex align-items-center gap-2 text-decoration-none\"\n  data-rn-no-sdspa=\"false\"";
_out += "\n  title=\"";
_out += escape(__rv_u((data.label || 'Unread mail')));
_out += "\"";
_out += "\n>\n  <span class=\"position-relative d-inline-flex\">\n    <i class=\"icon-base ti tabler-mail icon-22px\"></i>\n    ";
if (data.count > 0) {
_out += "\n      <span\n        class=\"badge rounded-pill bg-danger position-absolute top-0 start-100 translate-middle\"\n        style=\"font-size:.62rem;min-width:1.1rem\"\n      >";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.count > 99 ? '99+' : data.count)));
_out += "<!--/rv:t:2-->";
_out += "</span>\n    ";
}
_out += "\n  </span>\n  ";
if (!data.compact) {
_out += "\n    <span class=\"small\">";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.label || 'Unread mail')));
_out += "<!--/rv:t:3-->";
_out += "</span>\n  ";
}
_out += "\n</a>\n";
return _out;
}
