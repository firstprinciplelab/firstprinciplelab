'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "live.docs-page copy",
  "file": "live/docs-page copy.rnv",
  "hash": "236fec7e2894ba0098273fcb65229eb215ebb3101b36395287f86c0289cfedf3",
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
_out += "\n<div class=\"rn-live-component\">\n  <h3>DocsPage</h3>\n  <p>TODO: edit this view.</p>\n</div>\n";
return _out;
}
