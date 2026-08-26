'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "live.paired-counter",
  "file": "live/paired-counter.rnv",
  "hash": "a66bafb1c36862218d0fc421683d8b28ffd7fa0e95917f4d1e7ab15ec46c2f23",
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
_out += "<section class=\"card\" aria-labelledby=\"paired-counter-title\">\n  <div class=\"card-body d-grid gap-3\">\n    <h3 id=\"paired-counter-title\" class=\"card-title\">Paired Live Counter</h3>\n\n    <output class=\"display-4 fw-bold\" aria-live=\"polite\" aria-atomic=\"true\">\n      ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.count)));
_out += "<!--/rv:t:0-->";
_out += "\n    </output>\n\n    <div class=\"d-flex flex-wrap gap-2\">\n      <button type=\"button\" class=\"btn btn-outline-secondary\" rn:click=\"decrement\">−</button>\n      <button type=\"button\" class=\"btn btn-primary\" rn:click=\"increment\">+</button>\n      <button type=\"button\" class=\"btn btn-outline-danger\" rn:click=\"reset\">Reset</button>\n    </div>\n\n    <div\n      raw-ignore\n      data-rn-component=\"paired-counter-client\"\n      data-rn-props='{\"title\":\"Reactive client companion\"}'\n    ></div>\n  </div>\n</section>\n";
return _out;
}
