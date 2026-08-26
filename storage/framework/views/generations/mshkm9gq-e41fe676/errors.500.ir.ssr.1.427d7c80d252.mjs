'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "errors.500",
  "file": "errors/500.rnv",
  "hash": "427d7c80d252b257fdd7c18b44c3e98162f029847d4563498e2a1f118eed8309",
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
_out += escape(__rv_u((data.title ?? 'Something Went Wrong')));
_out += "<!--/rv:t:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<section class=\"card border-0 shadow-sm\">\n  <div class=\"card-body p-6 p-lg-8 text-center\">\n    <span class=\"badge bg-label-danger mb-4\">HTTP 500</span>\n    <h1 class=\"display-6 mb-3\">";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.title ?? 'Something Went Wrong')));
_out += "<!--/rv:t:1-->";
_out += "</h1>\n    <p class=\"lead text-body-secondary mx-auto mb-5\" style=\"max-width: 44rem;\">\n      ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.message ?? 'The requested page could not be loaded.')));
_out += "<!--/rv:t:2-->";
_out += "\n    </p>\n    <a href=\"/learn/courses\" class=\"btn btn-primary\">Back to Courses</a>\n  </div>\n</section>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
