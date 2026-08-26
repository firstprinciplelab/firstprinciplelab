'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "sdspa.pages.example",
  "file": "sdspa/pages/example.rnv",
  "hash": "ecdb701d1e4a23227e536023d0393124475e16509da1fa6e02008292016a2e4e",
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
        "id": 5,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 6,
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
        "id": 11,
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
_out += "<!-- resources/views/sdspa/pages/example.rnv -->\n\n<section\n  class=\"sdspa-example-page\"";
_out += "\n  data-sdspa-example-page=\"";
_out += escape(__rv_u((data.pageId ?? '')));
_out += "\"";
_out += "\n  aria-labelledby=\"sdspa-example-title\"\n>\n  <nav\n    aria-label=\"breadcrumb\"\n    class=\"mb-4\"\n  >\n    <ol class=\"breadcrumb mb-0\">\n      <li class=\"breadcrumb-item\">\n        <a href=\"/app/dashboard\">\n          Dashboard\n        </a>\n      </li>\n\n      <li class=\"breadcrumb-item\">\n        <a href=\"/app/sdspa/overview\">\n          SDSPA Examples\n        </a>\n      </li>\n\n      <li\n        class=\"breadcrumb-item active\"\n        aria-current=\"page\"\n      >\n        ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.title ?? 'SDSPA Page')));
_out += "<!--/rv:t:1-->";
_out += "\n      </li>\n    </ol>\n  </nav>\n\n  <div class=\"row g-6\">\n    <div class=\"col-12\">\n      <div class=\"card\">\n        <div class=\"card-body p-6\">\n          <div\n            class=\"d-flex flex-column flex-md-row align-items-md-start gap-4\"\n          >\n            <div class=\"avatar avatar-lg\">\n              <span class=\"avatar-initial rounded bg-label-primary\">\n                <i";
_out += "\n                  class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((data.icon ?? 'tabler-arrows-exchange')));
_out += "\"";
_out += "\n                  aria-hidden=\"true\"\n                ></i>\n              </span>\n            </div>\n\n            <div class=\"flex-grow-1\">\n              <div\n                class=\"d-flex flex-wrap align-items-center gap-2 mb-2\"\n              >\n                <span class=\"badge bg-label-primary\">\n                  Router.";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.routeMethod ?? 'sdspa')));
_out += "<!--/rv:t:3-->";
_out += "()\n                </span>\n\n                <span class=\"badge bg-label-success\">\n                  layouts.app\n                </span>\n\n                <span class=\"badge bg-label-secondary\">\n                  #app\n                </span>\n              </div>\n\n              <h1\n                id=\"sdspa-example-title\"\n                class=\"mb-2\"\n              >\n                ";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.title ?? 'SDSPA Page')));
_out += "<!--/rv:t:4-->";
_out += "\n              </h1>\n\n              <p class=\"text-body-secondary fs-5 mb-4\">\n                ";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.description ?? 'RawNode server-driven page.')));
_out += "<!--/rv:t:5-->";
_out += "\n              </p>\n\n              <div class=\"alert alert-success mb-5\">\n                <div class=\"d-flex align-items-start gap-2\">\n                  <i\n                    class=\"icon-base ti tabler-circle-check mt-1\"\n                    aria-hidden=\"true\"\n                  ></i>\n\n                  <div>\n                    <strong>\n                      The persistent Vuexy shell is active.\n                    </strong>\n\n                    <div>\n                      RawNode committed this page into\n                      <code>#app</code> while preserving\n                      <code>#rn-layout</code>.\n                    </div>\n                  </div>\n                </div>\n              </div>\n\n              <dl class=\"row mb-5\">\n                <dt class=\"col-sm-4 col-lg-3\">\n                  Route API\n                </dt>\n\n                <dd class=\"col-sm-8 col-lg-9\">\n                  <code>\n                    Router.";
_out += "<!--rv:t:6-->";
_out += escape(__rv_u((data.routeMethod ?? 'sdspa')));
_out += "<!--/rv:t:6-->";
_out += "()\n                  </code>\n                </dd>\n\n                <dt class=\"col-sm-4 col-lg-3\">\n                  Current URL\n                </dt>\n\n                <dd class=\"col-sm-8 col-lg-9\">\n                  <code>";
_out += "<!--rv:t:7-->";
_out += escape(__rv_u((data.currentPath ?? '/')));
_out += "<!--/rv:t:7-->";
_out += "</code>\n                </dd>\n\n                <dt class=\"col-sm-4 col-lg-3\">\n                  Layout\n                </dt>\n\n                <dd class=\"col-sm-8 col-lg-9\">\n                  <code>layouts.app</code>\n                </dd>\n\n                <dt class=\"col-sm-4 col-lg-3\">\n                  Shell target\n                </dt>\n\n                <dd class=\"col-sm-8 col-lg-9\">\n                  <code>#rn-layout</code>\n                </dd>\n\n                <dt class=\"col-sm-4 col-lg-3\">\n                  Page target\n                </dt>\n\n                <dd class=\"col-sm-8 col-lg-9 mb-0\">\n                  <code>#app</code>\n                </dd>\n              </dl>\n\n              <div class=\"d-flex flex-wrap gap-3\">\n                ";
for (let link of (data.links ?? [])) {
_out += "\n                  <a";
_out += "\n                    href=\"";
_out += escape(__rv_u((link.href ?? '/app/sdspa/overview')));
_out += "\"";
_out += "\n                    class=\"";
_out += "btn ";
_out += escape(__rv_u(((link.primary ?? false) ? 'btn-primary' : 'btn-outline-secondary')));
_out += "\"";
_out += "\n                  >\n                    ";
if (link.icon) {
_out += "\n                      <i";
_out += "\n                        class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((link.icon)));
_out += " me-2";
_out += "\"";
_out += "\n                        aria-hidden=\"true\"\n                      ></i>\n                    ";
}
_out += "\n\n                    ";
_out += "<!--rv:t:11-->";
_out += escape(__rv_u((link.label ?? 'Open Page')));
_out += "<!--/rv:t:11-->";
_out += "\n                  </a>\n                ";
}
_out += "\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <h2 class=\"h5\">\n            Server authority\n          </h2>\n\n          <p class=\"text-body-secondary mb-0\">\n            RawNode Router, middleware, View, security policy, page descriptor,\n            layout identity, and response protocol remain authoritative for\n            every navigation.\n          </p>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-md-6\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <h2 class=\"h5\">\n            Browser responsibility\n          </h2>\n\n          <p class=\"text-body-secondary mb-0\">\n            The browser fetches the destination, validates its descriptor,\n            preserves the compatible shell, commits the fragment, updates\n            history, and restores focus and scroll.\n          </p>\n        </div>\n      </div>\n    </div>\n  </div>\n</section>";
return _out;
}
