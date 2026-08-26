'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "editor.studio.index",
  "file": "editor/studio/index.rnv",
  "hash": "059a311d7485373c34805700623e3ea77e574716eed15bbaf80c1061240e28fe",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "editor::layouts.studio"
  ],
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
data.$sys.setExtends('editor::layouts.studio');
_out += "\n";
data.$sys.startSection('content', _out.length);
_out += "\n<raw-editor-studio";
_out += " data-definition=\"";
_out += escape(__rv_u((data.definition?.id)));
_out += "\"";
_out += " data-document-id=\"";
_out += escape(__rv_u((data.document?.id)));
_out += "\"";
_out += "><raw-editor";
_out += " document-id=\"";
_out += escape(__rv_u((data.document?.id)));
_out += "\"";
_out += " endpoint=\"";
_out += escape(__rv_u((data.endpoint)));
_out += "\"";
_out += " realtime=\"true\"";
_out += " realtime-url=\"";
_out += escape(__rv_u((data.realtimeUrl)));
_out += "\"";
_out += " actor-id=\"";
_out += escape(__rv_u((data.actor?.id)));
_out += "\"";
_out += "></raw-editor></raw-editor-studio>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
