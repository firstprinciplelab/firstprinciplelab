'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "chat.partials.diagnostics",
  "file": "chat/partials/diagnostics.rnv",
  "hash": "6dcae17b8bcdf00ef718f5a8b740cefb6844a8b3dd95dfaed163a87c98c41971",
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
_out += "<!-- resources/views/chat/partials/diagnostics.rnv -->\n<aside id=\"rn-chat-diagnostics\" class=\"rn-chat-diagnostics\" hidden aria-label=\"RawNode diagnostics\">\n  <div class=\"rn-chat-diagnostics-header\">\n    <strong>RawNode Integration</strong>\n    <button type=\"button\" class=\"btn-close\" data-chat-action=\"toggle-diagnostics\" aria-label=\"Close diagnostics\"></button>\n  </div>\n  <dl>\n    <dt>Unified endpoint</dt><dd data-chat-diagnostic=\"endpoint\">—</dd>\n    <dt>WebSocket path</dt><dd data-chat-diagnostic=\"path\">—</dd>\n    <dt>Namespace</dt><dd data-chat-diagnostic=\"namespace\">—</dd>\n    <dt>Transport state</dt><dd data-chat-diagnostic=\"transportState\">idle</dd>\n    <dt>Socket ID</dt><dd data-chat-diagnostic=\"socketId\">—</dd>\n    <dt>Protocol version</dt><dd data-chat-diagnostic=\"protocolVersion\">—</dd>\n    <dt>Server state</dt><dd data-chat-diagnostic=\"serverState\">—</dd>\n    <dt>Server ready</dt><dd data-chat-diagnostic=\"serverReady\">no</dd>\n    <dt>Storage ready</dt><dd data-chat-diagnostic=\"storageReady\">no</dd>\n    <dt>Preferred room</dt><dd data-chat-diagnostic=\"preferredRoom\">—</dd>\n    <dt>Active room</dt><dd data-chat-diagnostic=\"activeRoom\">—</dd>\n    <dt>Reconnect attempt</dt><dd data-chat-diagnostic=\"reconnectAttempt\">0</dd>\n    <dt>Recovered outbox</dt><dd data-chat-diagnostic=\"recoveredOutbox\">0</dd>\n    <dt>Messages sent</dt><dd data-chat-diagnostic=\"messagesSent\">0</dd>\n    <dt>Messages received</dt><dd data-chat-diagnostic=\"messagesReceived\">0</dd>\n    <dt>Acknowledgements</dt><dd data-chat-diagnostic=\"acknowledgements\">0</dd>\n    <dt>Last round trip</dt><dd data-chat-diagnostic=\"lastRoundTripMs\">—</dd>\n    <dt>Close code</dt><dd data-chat-diagnostic=\"closeCode\">—</dd>\n    <dt>Close reason</dt><dd data-chat-diagnostic=\"closeReason\">—</dd>\n    <dt>Last error code</dt><dd data-chat-diagnostic=\"lastErrorCode\">—</dd>\n    <dt>Last error</dt><dd data-chat-diagnostic=\"lastError\">—</dd>\n  </dl>\n</aside>\n";
return _out;
}
