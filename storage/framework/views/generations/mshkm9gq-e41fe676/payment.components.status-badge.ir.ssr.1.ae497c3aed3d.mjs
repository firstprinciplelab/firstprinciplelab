'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "payment.components.status-badge",
  "file": "payment/components/status-badge.rnv",
  "hash": "ae497c3aed3defa54678ca5c2476da6cce6fe3570abe626bdd1a76f1ed8e195b",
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
        "id": 1,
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
_out += "<span";
_out += " class=\"";
_out += "payment-status payment-status-";
_out += escape(__rv_u((data.status)));
_out += "\"";
_out += ">";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.status)));
_out += "<!--/rv:t:1-->";
_out += "</span>\n";
return _out;
}
