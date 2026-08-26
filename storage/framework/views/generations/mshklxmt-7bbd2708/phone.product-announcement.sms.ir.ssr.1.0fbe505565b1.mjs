'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "phone.product-announcement.sms",
  "file": "phone/product-announcement/sms.rnv",
  "hash": "0fbe505565b1204f6f3a6f73d8c4d1c1cfa752e27de7aecac536a8df1e287681",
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
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "Product Announcement\n\nHi ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.user?.name)));
_out += "<!--/rv:t:0-->";
_out += ", ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.message ?? 'your RawNode notification is ready.')));
_out += "<!--/rv:t:1-->";
_out += "\n";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.url ?? '')));
_out += "<!--/rv:t:2-->";
_out += "\n";
return _out;
}
