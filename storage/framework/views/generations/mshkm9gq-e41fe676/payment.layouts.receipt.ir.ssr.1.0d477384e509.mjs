'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.layouts.receipt",
  "file": "payment/layouts/receipt.rnv",
  "hash": "0d477384e509295a88faae755ea79535ddf4f1ccfdcf60d5b728df55bd3ab0c4",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>";
_out += data.$sys.yield('title', 'Payment receipt');
_out += "</title>\n<style>\nbody{font-family:system-ui,sans-serif;background:#f5f7fb;color:#111827;margin:0;padding:32px}\n.receipt{max-width:760px;margin:auto;background:#fff;padding:32px;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.08)}\ntable{width:100%;border-collapse:collapse}td,th{padding:10px;border-bottom:1px solid #e5e7eb;text-align:left}.muted{color:#6b7280}\n</style>\n</head>\n<body><main class=\"receipt\">";
_out += data.$sys.yield('content');
_out += "</main></body>\n</html>\n";
return _out;
}
