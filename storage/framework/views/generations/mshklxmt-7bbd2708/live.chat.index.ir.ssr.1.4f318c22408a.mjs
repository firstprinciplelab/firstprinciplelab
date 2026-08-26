'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "live.chat.index",
  "file": "live/chat/index.rnv",
  "hash": "4f318c22408a0630359cbcd40a19936387f8b1396ea625172edb0d8042a74f50",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.live.app"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 4,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 5,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 9,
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
data.$sys.setExtends('layouts.live.app');
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/live-chat.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n  <div\n    class=\"rn-live-chat-shell\"\n    data-live-chat-app";
_out += "\n    data-room=\"";
_out += escape(__rv_u((data.chatRoom)));
_out += "\"";
_out += "\n    data-max-message-length=\"";
_out += escape(__rv_u((data.maxMessageLength)));
_out += "\"";
_out += "\n    data-default-name=\"";
_out += escape(__rv_u((data.defaultName || '')));
_out += "\"";
_out += "\n  >\n    <div class=\"rn-live-chat-shell__topbar\">\n      <div>\n        <span class=\"rn-live-chat-shell__kicker\">Example application</span>\n        <h1>";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.title || 'RawNode Live Chat')));
_out += "<!--/rv:t:4-->";
_out += "</h1>\n        <p>\n          Server-authoritative Live components, room broadcasts, typing signals,\n          cross-tab synchronization, and durable RawMongo history.\n        </p>\n      </div>\n\n      <div class=\"rn-chat-presence-card\" aria-live=\"polite\">\n        <span class=\"rn-chat-status\" data-chat-connection data-state=\"connecting\">\n          <span class=\"rn-chat-status__dot\" aria-hidden=\"true\"></span>\n          Connecting\n        </span>\n        <span class=\"rn-chat-online\"><strong data-chat-online-count>1</strong> online</span>\n      </div>\n    </div>\n\n    <div class=\"rn-live-chat-grid\">\n      <div class=\"rn-live-chat-grid__room\">\n        ";
_out += await data.__live('chat.room', {
          room: data.chatRoom,
          title: data.title || 'RawNode Live Chat',
          limit: data.pageSize
        }, {
          room: data.chatRoom
        });
_out += "\n      </div>\n\n      <aside class=\"rn-chat-composer-card\" aria-labelledby=\"rn-chat-compose-title\">\n        <div class=\"rn-chat-composer-card__header\">\n          <div>\n            <span class=\"rn-chat-composer-card__eyebrow\">Compose</span>\n            <h2 id=\"rn-chat-compose-title\">Send a message</h2>\n          </div>\n          <span class=\"rn-chat-room-label\">";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.chatRoom)));
_out += "<!--/rv:t:5-->";
_out += "</span>\n        </div>\n\n        <form data-chat-form novalidate>\n          <div class=\"rn-chat-field\">\n            <label for=\"rn-chat-name\">Display name</label>\n            <input\n              id=\"rn-chat-name\"\n              type=\"text\"\n              data-chat-name";
_out += "\n              value=\"";
_out += escape(__rv_u((data.defaultName || '')));
_out += "\"";
_out += "\n              minlength=\"2\"";
_out += "\n              maxlength=\"";
_out += escape(__rv_u((data.maxDisplayNameLength)));
_out += "\"";
_out += "\n              autocomplete=\"nickname\"\n              placeholder=\"Your name\"\n              required\n            />\n          </div>\n\n          <div class=\"rn-chat-field\">\n            <label for=\"rn-chat-draft\">Message</label>\n            <textarea\n              id=\"rn-chat-draft\"\n              data-chat-draft\n              rows=\"6\"";
_out += "\n              maxlength=\"";
_out += escape(__rv_u((data.maxMessageLength)));
_out += "\"";
_out += "\n              placeholder=\"Write something thoughtful…\"\n              required\n            ></textarea>\n            <div class=\"rn-chat-field__meta\">\n              <span data-chat-typing aria-live=\"polite\"></span>\n              <span><strong data-chat-character-count>0</strong>/";
_out += "<!--rv:t:9-->";
_out += escape(__rv_u((data.maxMessageLength)));
_out += "<!--/rv:t:9-->";
_out += "</span>\n            </div>\n          </div>\n\n          <div class=\"rn-chat-form-error\" data-chat-form-error role=\"alert\" hidden></div>\n\n          <button type=\"submit\" class=\"rn-chat-send\" data-chat-send>\n            <span data-chat-send-label>Send message</span>\n            <span class=\"rn-chat-send__spinner\" data-chat-send-spinner hidden aria-hidden=\"true\"></span>\n          </button>\n\n          <p class=\"rn-chat-composer-card__hint\">\n            Press <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> to send.\n            Your display name is stored only in this browser.\n          </p>\n        </form>\n      </aside>\n    </div>\n  </div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/live-chat.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
