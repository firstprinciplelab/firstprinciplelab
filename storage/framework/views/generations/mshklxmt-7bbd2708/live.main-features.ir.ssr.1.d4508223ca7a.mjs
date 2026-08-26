'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.main-features",
  "file": "live/main-features.rnv",
  "hash": "d4508223ca7a7f1573cd7d9fabb08c244832fe871a7b36bcaed6dfea5d871670",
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
_out += "\n\n<div class=\"rn-live-component\">\n  <h3>MainFeatures</h3>\n  <p>TODO: edit this view.</p>\n</div>\n";
return _out;
}
