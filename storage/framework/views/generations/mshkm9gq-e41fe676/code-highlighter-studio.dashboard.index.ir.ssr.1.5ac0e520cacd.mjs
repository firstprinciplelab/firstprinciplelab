'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "code-highlighter-studio.dashboard.index",
  "file": "code-highlighter-studio/dashboard/index.rnv",
  "hash": "5ac0e520cacd9ed04a9660f4c6daaf0f737acab7ed58e81f5e879a25ef72be81",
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
_out += "<section><h1>RawNode Code Highlighter Studio</h1><p>[[summary]]</p></section>\n";
return _out;
}
