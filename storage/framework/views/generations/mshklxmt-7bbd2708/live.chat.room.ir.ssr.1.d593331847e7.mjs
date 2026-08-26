'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.chat.room",
  "file": "live/chat/room.rnv",
  "hash": "d593331847e75bf5e9313db17a4626b0b71268f37abe564a25ece004bdcdfe17",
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
        "id": 1,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 4,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 7,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 8,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 10,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 11,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 13,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 15,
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
_out += "<section\n  class=\"rn-chat-room\"\n  data-live-chat-room";
_out += "\n  data-room=\"";
_out += escape(__rv_u((data.room)));
_out += "\"";
_out += "\n  aria-labelledby=\"rn-chat-heading\"\n>\n  <header class=\"rn-chat-room__header\">\n    <div>\n      <p class=\"rn-chat-room__eyebrow\">RawNode Live · RawMongo</p>\n      <h2 id=\"rn-chat-heading\" class=\"rn-chat-room__title\">";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.title || 'RawNode Live Chat')));
_out += "<!--/rv:t:1-->";
_out += "</h2>\n    </div>\n\n    <div class=\"rn-chat-room__meta\" aria-label=\"Chat statistics\">\n      <span class=\"rn-chat-pill\">\n        <span class=\"rn-chat-pill__dot\" aria-hidden=\"true\"></span>\n        ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.total || 0)));
_out += "<!--/rv:t:2-->";
_out += " message";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((Number(data.total || 0) === 1 ? '' : 's')));
_out += "<!--/rv:t:3-->";
_out += "\n      </span>\n      <button type=\"button\" class=\"rn-chat-icon-button\" data-chat-refresh title=\"Refresh messages\" aria-label=\"Refresh messages\">\n        ↻\n      </button>\n    </div>\n  </header>\n\n  ";
if (data.error) {
_out += "\n    <div class=\"rn-chat-server-error\" data-chat-server-error role=\"alert\">\n      ";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.error)));
_out += "<!--/rv:t:4-->";
_out += "\n    </div>\n  ";
}
_out += "\n\n  <div\n    class=\"rn-chat-messages\"\n    data-chat-messages\n    role=\"log\"\n    aria-live=\"polite\"\n    aria-relevant=\"additions removals\"\n    tabindex=\"0\"\n  >\n    ";
{ const __rv_fe = data.$sys.startForelse(data.messages); if (__rv_fe.hasAny) { for (let message of __rv_fe.items) {
_out += "\n      <article\n        class=\"rn-chat-message\"\n        data-chat-message";
_out += "\n        data-message-id=\"";
_out += escape(__rv_u((message.id)));
_out += "\"";
_out += "\n        data-client-id=\"";
_out += escape(__rv_u((message.clientId)));
_out += "\"";
_out += "\n      >\n        <div class=\"rn-chat-message__avatar\" aria-hidden=\"true\">\n          ";
_out += "<!--rv:t:7-->";
_out += escape(__rv_u((message.initials)));
_out += "<!--/rv:t:7-->";
_out += "\n        </div>\n\n        <div class=\"rn-chat-message__content\">\n          <header class=\"rn-chat-message__header\">\n            <strong class=\"rn-chat-message__sender\">";
_out += "<!--rv:t:8-->";
_out += escape(__rv_u((message.senderName)));
_out += "<!--/rv:t:8-->";
_out += "</strong>\n            <time class=\"rn-chat-message__time\"";
_out += " datetime=\"";
_out += escape(__rv_u((message.createdAt)));
_out += "\"";
_out += ">\n              ";
_out += "<!--rv:t:10-->";
_out += escape(__rv_u((message.timeLabel)));
_out += "<!--/rv:t:10-->";
_out += "\n            </time>\n          </header>\n\n          <p class=\"rn-chat-message__body\">";
_out += "<!--rv:t:11-->";
_out += escape(__rv_u((message.body)));
_out += "<!--/rv:t:11-->";
_out += "</p>\n        </div>\n\n        <button\n          type=\"button\"\n          class=\"rn-chat-message__delete\"\n          data-chat-delete";
_out += "\n          data-message-id=\"";
_out += escape(__rv_u((message.id)));
_out += "\"";
_out += "\n          hidden\n          aria-label=\"Delete your message\"\n          title=\"Delete your message\"\n        >\n          ×\n        </button>\n      </article>\n    ";
} } else {
_out += "\n      <div class=\"rn-chat-empty\" data-chat-empty>\n        <span class=\"rn-chat-empty__icon\" aria-hidden=\"true\">💬</span>\n        <h3>No messages yet</h3>\n        <p>Start the conversation. Every open tab in this room will update in real time.</p>\n      </div>\n    ";
} }
_out += "\n  </div>\n\n  <footer class=\"rn-chat-room__footer\">\n    <span>Showing the latest ";
_out += "<!--rv:t:13-->";
_out += escape(__rv_u((data.limit || 100)));
_out += "<!--/rv:t:13-->";
_out += " messages</span>\n    <time";
_out += " datetime=\"";
_out += escape(__rv_u((data.loadedAt || '')));
_out += "\"";
_out += " data-chat-loaded-at>";
_out += "<!--rv:t:15-->";
_out += escape(__rv_u((data.loadedAt ? 'Updated just now' : '')));
_out += "<!--/rv:t:15-->";
_out += "</time>\n  </footer>\n</section>\n";
return _out;
}
