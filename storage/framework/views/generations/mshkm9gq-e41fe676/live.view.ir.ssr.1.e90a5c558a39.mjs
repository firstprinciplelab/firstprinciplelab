'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "live.view",
  "file": "live/view.rnv",
  "hash": "e90a5c558a3958d108ac6a93bd5353ac1332ddaaec2e48b93a3605f1ca9602a1",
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
_out += "\n<div class=\"rn-live-component\">\n  <h3>View</h3>\n  <p>TODO: edit this view.</p>\n</div>\n";
return _out;
}
