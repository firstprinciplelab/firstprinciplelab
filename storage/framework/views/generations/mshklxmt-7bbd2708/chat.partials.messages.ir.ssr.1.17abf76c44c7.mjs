'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "chat.partials.messages",
  "file": "chat/partials/messages.rnv",
  "hash": "17abf76c44c7d5fb653c09132f6c041087d5440c82f6e2f6e2625644496576b2",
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
_out += "<!-- resources/views/chat/partials/messages.rnv -->\n<section class=\"rn-chat-timeline-shell\" aria-label=\"Message timeline\">\n  <div class=\"rn-chat-reconnect-banner\" data-chat-reconnect-banner hidden role=\"status\">\n    Reconnecting to RawNode Unified… pending messages remain in the durable browser outbox.\n  </div>\n\n  <div\n    class=\"rn-chat-status-banner\"\n    data-chat-status-banner\n    data-level=\"info\"\n    role=\"status\"\n    aria-live=\"polite\"\n    hidden\n  >\n    <strong data-chat-status-title>RawNode Chat</strong>\n    <span data-chat-status-message></span>\n  </div>\n\n  <button\n    class=\"btn btn-sm btn-outline-secondary rn-chat-history-button\"\n    type=\"button\"\n    data-chat-action=\"load-history\"\n    hidden\n  >\n    Load older messages\n  </button>\n\n  <div class=\"rn-chat-history-loading\" data-chat-history-loading hidden role=\"status\">\n    <span class=\"spinner-border spinner-border-sm\" aria-hidden=\"true\"></span>\n    Loading message history…\n  </div>\n\n  <div id=\"rn-chat-message-list\" class=\"rn-chat-message-list\" aria-live=\"polite\" aria-relevant=\"additions text\">\n    <div class=\"rn-chat-skeleton\" data-chat-skeleton>\n      <span></span><span></span><span></span>\n    </div>\n  </div>\n\n  <div class=\"rn-chat-empty\" data-chat-empty hidden>\n    <strong>No messages yet</strong>\n    <span>Start the conversation in this room.</span>\n  </div>\n\n  <div class=\"rn-chat-typing\" data-chat-typing aria-live=\"polite\"></div>\n</section>\n";
return _out;
}
