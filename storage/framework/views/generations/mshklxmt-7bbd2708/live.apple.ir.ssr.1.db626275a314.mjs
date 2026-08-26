'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.apple",
  "file": "live/apple.rnv",
  "hash": "db626275a3144032214a9a5d8b80a4a6d08802ef4cfdd3454ce888db36b49ef9",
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
_out += "<div class=\"rn-live-component\">\n  <h3>Apple</h3>\n  <p>TODO: edit this view.</p>\n</div>\n\n  <docs-code lang=\"javascript\" picker=\"true\">\n  \n  const { Router } = require(\"#Router\");\n  const Apple = require(\"#Live/Apple.js\");\n  Router.live(\"/apple\", Apple);\n</docs-code>\n";
return _out;
}
