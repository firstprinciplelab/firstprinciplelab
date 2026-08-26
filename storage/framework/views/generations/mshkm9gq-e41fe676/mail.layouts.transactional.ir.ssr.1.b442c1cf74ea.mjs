'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "mail.layouts.transactional",
  "file": "mail/layouts/transactional.rnv",
  "hash": "b442c1cf74ea81e0b6ba959e500be64265545e2269b146968a477bdad5ec8f83",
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
        "mode": "raw",
        "ctx": 0
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.subject)));
_out += "<!--/rv:t:0-->";
_out += "</title>\n<style>\nbody{margin:0;background:#f3f4f6;color:#111827} .mail-shell{width:100%;background:#f3f4f6} .mail-card{width:100%;max-width:600px;background:#fff} ";
_out += "@media(max-width:620px)";
_out += "{.mail-content{padding:24px!important}}\n</style>\n</head>\n<body>\n<table role=\"presentation\" class=\"mail-shell\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\"><tr><td align=\"center\" style=\"padding:24px 12px\">\n<table role=\"presentation\" class=\"mail-card\" width=\"600\" cellspacing=\"0\" cellpadding=\"0\"><tr><td class=\"mail-content\" style=\"padding:36px;font-family:Arial,Helvetica,sans-serif;line-height:1.6\">\n";
_out += "<!--rv:h:1-->";
_out += __rv_raw(__rv_u((data.content)), "html");
_out += "<!--/rv:h:1-->";
_out += "\n</td></tr></table>\n</td></tr></table>\n</body>\n</html>\n";
return _out;
}
