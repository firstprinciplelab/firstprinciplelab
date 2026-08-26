'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "layouts.drafts.post",
  "file": "layouts/drafts/post.rnv",
  "hash": "fc2cef5590f8583e16d6af136aacf41d57bd8e423e97b76eb8bda374664fc539",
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
      }
    ]
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
_out += "<!doctype html>\n<html";
_out += " lang=\"";
_out += escape(__rv_u((data.lang || 'en')));
_out += "\"";
_out += ">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>";
_out += data.$sys.yield('title', 'Post');
_out += " | ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.appName || 'RawNode')));
_out += "<!--/rv:t:1-->";
_out += "</title>\n  ";
_out += data.importmap(null, data.$sys);
_out += "\n  ";
_out += data.$sys.stack('styles');
_out += "\n</head>\n<body data-frontend-layout=\"post\">\n  <main id=\"app\" data-router-outlet tabindex=\"-1\">";
_out += data.$sys.yield('content');
_out += "</main>\n  ";
_out += data.$sys.stack('scripts');
_out += "\n</body>\n</html>\n";
return _out;
}
