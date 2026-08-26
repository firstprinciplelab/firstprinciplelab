'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.product",
  "file": "live/product.rnv",
  "hash": "364978aaa3a652bb724030da1dd5ec458e4c42b00c54d970f3a7c6f4e18b7b3c",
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
      },
      {
        "id": 1,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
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
_out += "<div class=\"rn-live-component\">\n  <h3>Product</h3>\n  <p>TODO: edit this view.</p>\n  <span>Counter: ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.counter)));
_out += "<!--/rv:t:0-->";
_out += "</span>\n\n  <ul>\n  ";
for (let product of data.products) {
_out += "\n    <li>\n      <strong>";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((product.name)));
_out += "<!--/rv:t:1-->";
_out += "</strong>\n      <span>";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((product.price)));
_out += "<!--/rv:t:2-->";
_out += "</span>\n      <small>Stock: ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((product.stock)));
_out += "<!--/rv:t:3-->";
_out += "</small>\n    </li>\n  ";
}
_out += "\n</ul>\n</div>\n";
return _out;
}
