'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "phone.product-announcement.mms-caption",
  "file": "phone/product-announcement/mms-caption.rnv",
  "hash": "851fcb8d8cf05eb8e0890cf1ff6330aa20ce5fa9c60a715325264eaa6b6dac74",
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
_out += "Product Announcement — ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.message ?? 'Open the attached media for details.')));
_out += "<!--/rv:t:0-->";
_out += "\n";
return _out;
}
