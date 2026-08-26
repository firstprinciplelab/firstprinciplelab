'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "errors.404-0",
  "file": "errors/404-0.rnv",
  "hash": "fbe790ebed2a6255a24212307aad09ac0fc459c472bfed7e04ed74bf5d799d66",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.app"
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
      },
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
        "id": 4,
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
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\n";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title ?? 'Page Not Found')));
_out += "<!--/rv:t:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<section class=\"card border-0 shadow-sm\">\n  <div class=\"card-body p-6 p-lg-8 text-center\">\n    <span class=\"badge bg-label-warning mb-4\">HTTP 404</span>\n\n    <h1 class=\"display-6 mb-3\">\n      ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.title ?? 'Page Not Found')));
_out += "<!--/rv:t:1-->";
_out += "\n    </h1>\n\n    <p class=\"lead text-body-secondary mx-auto mb-5\" style=\"max-width: 44rem;\">\n      ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.message ?? 'The requested Learn page could not be found.')));
_out += "<!--/rv:t:2-->";
_out += "\n    </p>\n\n    <a";
_out += " href=\"";
_out += escape(__rv_u((data.backUrl ?? '/learn/courses')));
_out += "\"";
_out += " class=\"btn btn-primary\">\n      ";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.backLabel ?? 'Back to Courses')));
_out += "<!--/rv:t:4-->";
_out += "\n    </a>\n  </div>\n</section>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
