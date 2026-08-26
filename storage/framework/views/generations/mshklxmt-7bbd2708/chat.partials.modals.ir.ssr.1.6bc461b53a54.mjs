'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "chat.partials.modals",
  "file": "chat/partials/modals.rnv",
  "hash": "6bc461b53a54fec0e55ceca813072baa64a51e83f657f6d288b4a114675917d5",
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
_out += "\n<!-- resources/views/chat/partials/modals.rnv -->\n\n<div class=\"modal fade\" id=\"rn-chat-room-modal\" tabindex=\"-1\" aria-labelledby=\"rn-chat-room-modal-title\" aria-hidden=\"true\">\n  <div class=\"modal-dialog modal-dialog-centered\">\n    <form class=\"modal-content\" data-chat-room-form>\n      <div class=\"modal-header\">\n        <h2 class=\"modal-title fs-5\" id=\"rn-chat-room-modal-title\">Create a room</h2>\n        <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n      </div>\n      <div class=\"modal-body\">\n        <div class=\"mb-3\">\n          <label class=\"form-label\" for=\"rn-chat-room-name\">Room name</label>\n          <input id=\"rn-chat-room-name\" name=\"name\" class=\"form-control\" maxlength=\"64\" required>\n        </div>\n        <div>\n          <label class=\"form-label\" for=\"rn-chat-room-description\">Description</label>\n          <textarea id=\"rn-chat-room-description\" name=\"description\" class=\"form-control\" maxlength=\"240\" rows=\"3\"></textarea>\n        </div>\n      </div>\n      <div class=\"modal-footer\">\n        <button type=\"button\" class=\"btn btn-outline-secondary\" data-bs-dismiss=\"modal\">Cancel</button>\n        <button type=\"submit\" class=\"btn btn-primary\">Create room</button>\n      </div>\n    </form>\n  </div>\n</div>\n\n<div class=\"modal fade\" id=\"rn-chat-profile-modal\" tabindex=\"-1\" aria-labelledby=\"rn-chat-profile-modal-title\" aria-hidden=\"true\">\n  <div class=\"modal-dialog modal-dialog-centered\">\n    <form class=\"modal-content\" data-chat-profile-form>\n      <div class=\"modal-header\">\n        <h2 class=\"modal-title fs-5\" id=\"rn-chat-profile-modal-title\">Your chat profile</h2>\n        <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n      </div>\n      <div class=\"modal-body\">\n        <label class=\"form-label\" for=\"rn-chat-display-name\">Display name</label>\n        <input id=\"rn-chat-display-name\" name=\"displayName\" class=\"form-control\" minlength=\"2\" maxlength=\"40\" required>\n        <p class=\"form-text\">Authenticated users keep their account identity. Guests use this local display name.</p>\n      </div>\n      <div class=\"modal-footer\">\n        <button type=\"submit\" class=\"btn btn-primary\">Save profile</button>\n      </div>\n    </form>\n  </div>\n</div>\n\n<div class=\"toast-container position-fixed top-0 end-0 p-3\" aria-live=\"polite\" aria-atomic=\"true\">\n  <div id=\"rn-chat-toast\" class=\"toast\" role=\"alert\" aria-live=\"assertive\" aria-atomic=\"true\">\n    <div class=\"toast-header\">\n      <strong class=\"me-auto\">RawNode Chat</strong>\n      <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"toast\" aria-label=\"Close\"></button>\n    </div>\n    <div class=\"toast-body\" data-chat-toast-message></div>\n  </div>\n</div>\n";
return _out;
}
