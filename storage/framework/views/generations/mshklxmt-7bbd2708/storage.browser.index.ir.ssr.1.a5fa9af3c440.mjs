'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.browser.index",
  "file": "storage/browser/index.rnv",
  "hash": "a5fa9af3c4408352a359e0af85ebba6857e3a76c1c2d6ee4fbd01351c7bbffd6",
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
_out += "<section><h2>Assets</h2><p>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.assets.length ?? 0)));
_out += "<!--/rv:t:0-->";
_out += " assets are visible in this bounded page.</p></section>\n";
return _out;
}
