'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "editor.components.schema-badge",
  "file": "editor/components/schema-badge.rnv",
  "hash": "45b2a3b999214ce4e5cb2a118cbcd270a77887dd032afe4e16042048f1935ae0",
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
_out += "<div class=\"editor-component editor-component--schema-badge\">";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.label ?? data.value ?? '')));
_out += "<!--/rv:t:0-->";
_out += "</div>\n";
return _out;
}
