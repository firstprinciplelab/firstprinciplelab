'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.docs-page",
  "file": "live/docs-page.rnv",
  "hash": "7d21c2a40cfe8919e6707cfe83d6ff65497419594f06bb2ae43befebc2f88684",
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
