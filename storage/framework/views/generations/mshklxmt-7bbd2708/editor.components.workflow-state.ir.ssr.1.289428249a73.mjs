'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "editor.components.workflow-state",
  "file": "editor/components/workflow-state.rnv",
  "hash": "289428249a73419a839f6ea3a6b3d9c8e52d022e698e9c13cfa7ad00c4f8270c",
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
_out += "<div class=\"editor-component editor-component--workflow-state\">";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.label ?? data.value ?? '')));
_out += "<!--/rv:t:0-->";
_out += "</div>\n";
return _out;
}
