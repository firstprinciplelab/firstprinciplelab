'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "editor.studio",
  "file": "editor/studio.rnv",
  "hash": "97d682c99a6216c3674ec5b3a659e95b7cc7b8a5e900448278202d77313c6fc8",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.app"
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
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', data.title ?? 'RawNode Editor Studio', _out.length);
_out += "\n\n";
data.$sys.startPush('styles', _out.length, "push");
_out += "\n<link rel=\"stylesheet\" href=\"/assets/css/editor/studio.css\">\n";
_out = data.$sys.endPush(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<raw-editor-studio";
_out += " data-document-id=\"";
_out += escape(__rv_u((data.documentId)));
_out += "\"";
_out += ">\n  <raw-editor";
_out += "\n    document-id=\"";
_out += escape(__rv_u((data.documentId)));
_out += "\"";
_out += "\n    data-editor-canvas\n    aria-label=\"Document editor\"\n  ></raw-editor>\n</raw-editor-studio>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startPush('scripts', _out.length, "push");
_out += "\n<script type=\"module\">\n  import { defineRawEditorStudio, bootEditorStudio } from '#editor/studio';\n  import { createEditorStudioRuntime } from '#editor/app';\n\n  defineRawEditorStudio();\n  const root = document.querySelector('raw-editor-studio');\n  const runtime = await createEditorStudioRuntime({\n    root,\n    documentId: root.dataset.documentId,\n  });\n  globalThis.RawNodeEditorStudio = await bootEditorStudio({ root, ...runtime });\n</script>\n";
_out = data.$sys.endPush(_out);
_out += "\n";
return _out;
}
