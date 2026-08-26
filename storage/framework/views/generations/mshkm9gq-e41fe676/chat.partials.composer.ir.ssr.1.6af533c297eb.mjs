'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "chat.partials.composer",
  "file": "chat/partials/composer.rnv",
  "hash": "6af533c297ebe5ff09d28a9562c8ea5341134e5ac31d897940390048309ece49",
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
_out += "<!-- resources/views/chat/partials/composer.rnv -->\n\n<footer class=\"rn-chat-composer-shell\">\n  <form id=\"rn-chat-composer\" class=\"rn-chat-composer\" autocomplete=\"off\">\n    <label class=\"visually-hidden\" for=\"rn-chat-message-input\">Message</label>\n    <textarea\n      id=\"rn-chat-message-input\"\n      class=\"form-control\"\n      rows=\"1\"\n      maxlength=\"5000\"\n      placeholder=\"Message #general\"\n      data-chat-message-input\n      disabled\n      required\n    ></textarea>\n    <button class=\"btn rn-chat-send-button\" type=\"submit\" data-chat-send-button disabled>\n      Send\n    </button>\n  </form>\n  <small class=\"text-body-secondary\">\n    Enter to send · Shift+Enter for a new line\n  </small>\n</footer>\n";
return _out;
}
