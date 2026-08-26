'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "chat.index",
  "file": "chat/index.rnv",
  "hash": "4c10a879fd0af2eac798287f170840b0ec463cd3b0fd9e43fe3e37ef8bf3a25b",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "chat.partials.composer",
    "chat.partials.diagnostics",
    "chat.partials.header",
    "chat.partials.messages",
    "chat.partials.modals",
    "chat.partials.sidebar",
    "layouts.chat"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 0,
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
_out += "\n<!-- resources/views/chat/index.rnv -->\n";
data.$sys.setExtends('layouts.chat');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\n";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title)));
_out += "<!--/rv:t:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div class=\"rn-chat-app\" data-chat-app>\n  <div class=\"rn-chat-sidebar-backdrop\" data-chat-sidebar-backdrop hidden></div>\n  ";
_out += await data.$sys.include('chat.partials.sidebar');
_out += "\n\n  <section class=\"rn-chat-workspace\">\n    ";
_out += await data.$sys.include('chat.partials.header');
_out += "\n    ";
_out += await data.$sys.include('chat.partials.messages');
_out += "\n    ";
_out += await data.$sys.include('chat.partials.composer');
_out += "\n  </section>\n\n  ";
_out += await data.$sys.include('chat.partials.diagnostics');
_out += "\n  ";
_out += await data.$sys.include('chat.partials.modals');
_out += "\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
