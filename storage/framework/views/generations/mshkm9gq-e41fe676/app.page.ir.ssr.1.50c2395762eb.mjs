'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app.page",
  "file": "app/page.rnv",
  "hash": "50c2395762eb9e46205e3be699bad840706059d58da3861a413e0fa7966e110c",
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
        "id": 1,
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
data.$sys.startSection('content', _out.length);
_out += "\n<section\n  class=\"app-standard-page\"";
_out += "\n  data-app-page=\"";
_out += escape(__rv_u((data.pageKey ?? '')));
_out += "\"";
_out += "\n  aria-labelledby=\"app-page-title\"\n>\n  <nav\n    aria-label=\"breadcrumb\"\n    class=\"mb-4\"\n  >\n    <ol class=\"breadcrumb mb-0\">\n      <li class=\"breadcrumb-item\">\n        <a href=\"/app/dashboard\">\n          Dashboard\n        </a>\n      </li>\n\n      <li\n        class=\"breadcrumb-item active\"\n        aria-current=\"page\"\n      >\n        ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.heading ?? data.title ?? 'Page')));
_out += "<!--/rv:t:1-->";
_out += "\n      </li>\n    </ol>\n  </nav>\n\n  <div class=\"card\">\n    <div class=\"card-body\">\n      <div class=\"d-flex align-items-start gap-4\">\n        <div class=\"avatar\">\n          <span class=\"avatar-initial rounded bg-label-primary\">\n            <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((data.icon ?? 'tabler-file')));
_out += "\"";
_out += "></i>\n          </span>\n        </div>\n\n        <div class=\"flex-grow-1\">\n          <h1\n            id=\"app-page-title\"\n            class=\"h3 mb-2\"\n          >\n            ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.heading ?? data.title ?? 'Application Page')));
_out += "<!--/rv:t:3-->";
_out += "\n          </h1>\n\n          <p class=\"text-body-secondary mb-4\">\n            ";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.description ?? 'Server-rendered RawNode application page.')));
_out += "<!--/rv:t:4-->";
_out += "\n          </p>\n\n          <div class=\"alert alert-success mb-0\">\n            <div class=\"d-flex align-items-start gap-2\">\n              <i class=\"icon-base ti tabler-circle-check mt-1\"></i>\n\n              <div>\n                <strong>SDSPA commit completed.</strong>\n\n                <div>\n                  The page content changed while\n                  <code>#rn-layout</code> remained mounted.\n                </div>\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n</section>\n";
_out = data.$sys.endSection(_out);
return _out;
}
