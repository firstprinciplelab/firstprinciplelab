'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "editor.studio.distraction-free",
  "file": "editor/studio/distraction-free.rnv",
  "hash": "7fd94e81ae908395ab0a1e326accc7711561ebce0266141eddb6bcb02f8b7429",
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
_out += "\n<raw-editor-studio class=\"editor-studio--distraction-free\"";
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
_out += " readonly=\"false\"></raw-editor></raw-editor-studio>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
