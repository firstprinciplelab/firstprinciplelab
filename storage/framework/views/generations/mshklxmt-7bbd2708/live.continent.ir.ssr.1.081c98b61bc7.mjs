'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.continent",
  "file": "live/continent.rnv",
  "hash": "081c98b61bc78cd438b4fd5104431fd3c891f9f583bc4ef12d14c18bcd4dc1df",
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
_out += "<div class=\"rn-live-component\">\n  <h3>Continent</h3>\n  <p>TODO: edit this view.</p>\n</div>\n";
return _out;
}
