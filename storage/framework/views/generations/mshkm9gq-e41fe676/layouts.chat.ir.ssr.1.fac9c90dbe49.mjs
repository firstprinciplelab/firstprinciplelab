'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "layouts.chat",
  "file": "layouts/chat.rnv",
  "hash": "fac9c90dbe491faea864d2e3facc72fecdb2715e11130a356673bf13a98db818",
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
_out += "<!doctype html>\n<!-- resources/views/layouts/chat.rnv -->\n<html";
_out += " lang=\"";
_out += escape(__rv_u((data.lang || 'en')));
_out += "\"";
_out += ">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n\n  <title>";
_out += data.$sys.yield('title', data.title || 'RawNode Chat');
_out += "</title>\n\n  ";
_out += data.importmap(null, data.$sys);
_out += "\n  ";
_out += data.importmap_preload(['#reactivity', '#domx', '#ws', '#ws-client-routing'], data.$sys);
_out += "\n\n  <link\n    href=\"https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css\"\n    rel=\"stylesheet\"\n  >\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/chat/app.css'))));
_out += "?v=";
_out += escape(__rv_u((data.chat.assetVersion ?? '2')));
_out += "\"";
_out += ">\n  ";
_out += data.$sys.stack('styles');
_out += "\n</head>\n<body class=\"rn-chat-body\">\n  <a class=\"visually-hidden-focusable rn-chat-skip\" href=\"#rn-chat-main\">\n    Skip to chat messages\n  </a>\n\n  <div id=\"rn-chat-layout\" class=\"rn-chat-layout\">\n    <main id=\"rn-chat-main\" tabindex=\"-1\">\n      ";
_out += data.$sys.yield('content');
_out += "\n    </main>\n  </div>\n\n  <script type=\"application/json\" id=\"rn-chat-config\">";
_out += data.$sys.json(data.chat);
_out += "</script>\n  <script\n    src=\"https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js\"\n    defer\n  ></script>\n  <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/chat/app.js'))));
_out += "?v=";
_out += escape(__rv_u((data.chat.assetVersion ?? '2')));
_out += "\"";
_out += "></script>\n  ";
_out += data.$sys.stack('scripts');
_out += "\n</body>\n</html>\n";
return _out;
}
