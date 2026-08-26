'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "payment.components.refund-summary",
  "file": "payment/components/refund-summary.rnv",
  "hash": "303a595bc9530efb11f559be226956ae95d9d4322f78ea2c7886e40a81d5811e",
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
_out += "<section class=\"refund-summary\"><strong>Refunded:</strong> ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.display?.refunded)));
_out += "<!--/rv:t:0-->";
_out += "</section>\n";
return _out;
}
