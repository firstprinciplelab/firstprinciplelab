'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "chat.partials.sidebar",
  "file": "chat/partials/sidebar.rnv",
  "hash": "c8e2fb4fb92a093f1e69a14184f4dc831a4d9f40490471bc09bea4895e103647",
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
_out += "\n<!-- resources/views/chat/partials/sidebar.rnv -->\n\n<aside class=\"rn-chat-sidebar\" aria-label=\"Chat rooms\">\n  <div class=\"rn-chat-brand\">\n    <span class=\"rn-chat-brand-mark\" aria-hidden=\"true\">RN</span>\n    <div>\n      <strong>RawNode Chat</strong>\n      <small>Unified real-time workspace</small>\n    </div>\n  </div>\n\n  <div class=\"rn-chat-room-tools\">\n    <label class=\"visually-hidden\" for=\"rn-chat-room-search\">Search rooms</label>\n    <div class=\"input-group input-group-sm\">\n      <span class=\"input-group-text\" aria-hidden=\"true\">⌕</span>\n      <input\n        id=\"rn-chat-room-search\"\n        class=\"form-control\"\n        type=\"search\"\n        placeholder=\"Search rooms\"\n        autocomplete=\"off\"\n      >\n      <button\n        class=\"btn btn-outline-secondary\"\n        type=\"button\"\n        data-chat-action=\"open-room-modal\"\n        aria-label=\"Create a room\"\n      >\n        +\n      </button>\n    </div>\n  </div>\n\n  <nav id=\"rn-chat-room-list\" class=\"rn-chat-room-list\" aria-label=\"Available rooms\"></nav>\n\n  <div class=\"rn-chat-sidebar-footer\">\n    <button class=\"rn-chat-profile-button\" type=\"button\" data-chat-action=\"open-profile-modal\">\n      <span class=\"rn-chat-avatar\" data-chat-current-avatar aria-hidden=\"true\">G</span>\n      <span>\n        <strong data-chat-current-name>Guest</strong>\n        <small data-chat-current-role>Guest profile</small>\n      </span>\n    </button>\n  </div>\n</aside>\n";
return _out;
}
