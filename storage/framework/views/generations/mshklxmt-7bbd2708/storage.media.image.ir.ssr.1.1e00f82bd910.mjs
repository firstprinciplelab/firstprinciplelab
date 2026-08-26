'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "storage.media.image",
  "file": "storage/media/image.rnv",
  "hash": "1e00f82bd910cfe4866fc63bba760b5c42290add577310ec1c3d8375c55d519d",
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
_out += "<figure><img";
_out += " src=\"";
_out += escape(__rv_u((data.asset?.downloadUrl)));
_out += "\"";
_out += " alt=\"";
_out += escape(__rv_u((data.asset.description ?? data.asset.filename)));
_out += "\"";
_out += "><figcaption>";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.asset?.filename)));
_out += "<!--/rv:t:2-->";
_out += "</figcaption></figure>\n";
return _out;
}
