'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "chat.partials.header",
  "file": "chat/partials/header.rnv",
  "hash": "c980b85f85d0bd0b74f0ced6aa698c80a9a5ea32d50f933847a9d497afcb9dbe",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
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
_out += "<!-- resources/views/chat/partials/header.rnv -->\n<header class=\"rn-chat-header\">\n  <button\n    class=\"btn btn-sm btn-outline-secondary d-lg-none\"\n    type=\"button\"\n    data-chat-action=\"toggle-sidebar\"\n    aria-label=\"Open room list\"\n  >\n    ☰\n  </button>\n\n  <div class=\"rn-chat-header-copy\">\n    <h1 class=\"h5 mb-0\" data-chat-room-name>General</h1>\n    <p class=\"mb-0 text-body-secondary small\" data-chat-room-description>The default public room.</p>\n  </div>\n\n  <div class=\"rn-chat-header-actions\">\n    <span class=\"rn-chat-member-count\" aria-live=\"polite\">\n      <span data-chat-member-count>0</span> online\n    </span>\n    <span class=\"rn-chat-connection\" data-chat-connection-state=\"offline\" aria-live=\"polite\">\n      <span class=\"rn-chat-connection-dot\" aria-hidden=\"true\"></span>\n      <span data-chat-connection-label>Offline</span>\n    </span>\n    <button\n      class=\"btn btn-sm btn-outline-secondary\"\n      type=\"button\"\n      data-chat-action=\"toggle-diagnostics\"\n      aria-controls=\"rn-chat-diagnostics\"\n      aria-expanded=\"false\"\n    >\n      Diagnostics\n    </button>\n  </div>\n</header>\n";
return _out;
}
