'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "storage.media.video",
  "file": "storage/media/video.rnv",
  "hash": "210cc193353cb0392f5feff91cf4270b2f5b4fe773c2a05f3d391be95dfef507",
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
_out += "<article><h2>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.asset?.filename)));
_out += "<!--/rv:t:0-->";
_out += "</h2><p>Protected video asset. Use an authorized temporary URL for playback.</p></article>\n";
return _out;
}
