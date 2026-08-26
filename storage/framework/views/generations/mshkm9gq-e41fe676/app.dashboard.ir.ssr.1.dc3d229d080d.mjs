'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app.dashboard",
  "file": "app/dashboard.rnv",
  "hash": "dc3d229d080db63c5eee02264fb4d208a8eb9c1c2cdfbd9589f400192e46141f",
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
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<section\n  class=\"app-dashboard\"\n  data-app-page=\"dashboard\"\n  aria-labelledby=\"app-dashboard-title\"\n>\n  <div class=\"d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-6\">\n    <div>\n      <span class=\"badge bg-label-primary mb-2\">\n        RawNode SDSPA\n      </span>\n\n      <h1\n        id=\"app-dashboard-title\"\n        class=\"mb-1\"\n      >\n        Application Dashboard\n      </h1>\n\n      <p class=\"text-body-secondary mb-0\">\n        The Vuexy shell, sidebar, navbar, theme state, and footer remain mounted\n        while application pages are committed into <code>#app</code>.\n      </p>\n    </div>\n\n    <a\n      href=\"/app/reports\"\n      class=\"btn btn-primary\"\n    >\n      <i class=\"icon-base ti tabler-chart-bar me-2\"></i>\n      Open Reports\n    </a>\n  </div>\n\n  <div class=\"row g-6\">\n    <div class=\"col-sm-6 col-xl-4\">\n      <a\n        href=\"/app/customers\"\n        class=\"card h-100 text-decoration-none\"\n      >\n        <div class=\"card-body\">\n          <div class=\"avatar mb-4\">\n            <span class=\"avatar-initial rounded bg-label-primary\">\n              <i class=\"icon-base ti tabler-users\"></i>\n            </span>\n          </div>\n\n          <h2 class=\"h5 text-body mb-2\">\n            Customers\n          </h2>\n\n          <p class=\"text-body-secondary mb-0\">\n            Navigate through RawNode SDSPA without replacing the Vuexy shell.\n          </p>\n        </div>\n      </a>\n    </div>\n\n    <div class=\"col-sm-6 col-xl-4\">\n      <a\n        href=\"/app/orders\"\n        class=\"card h-100 text-decoration-none\"\n      >\n        <div class=\"card-body\">\n          <div class=\"avatar mb-4\">\n            <span class=\"avatar-initial rounded bg-label-success\">\n              <i class=\"icon-base ti tabler-shopping-cart\"></i>\n            </span>\n          </div>\n\n          <h2 class=\"h5 text-body mb-2\">\n            Orders\n          </h2>\n\n          <p class=\"text-body-secondary mb-0\">\n            Load a server-authoritative page into the existing application outlet.\n          </p>\n        </div>\n      </a>\n    </div>\n\n    <div class=\"col-sm-6 col-xl-4\">\n      <a\n        href=\"/app/settings/security\"\n        class=\"card h-100 text-decoration-none\"\n      >\n        <div class=\"card-body\">\n          <div class=\"avatar mb-4\">\n            <span class=\"avatar-initial rounded bg-label-warning\">\n              <i class=\"icon-base ti tabler-shield-lock\"></i>\n            </span>\n          </div>\n\n          <h2 class=\"h5 text-body mb-2\">\n            Security\n          </h2>\n\n          <p class=\"text-body-secondary mb-0\">\n            Keep access control on the server while navigation remains seamless.\n          </p>\n        </div>\n      </a>\n    </div>\n  </div>\n</section>\n";
_out = data.$sys.endSection(_out);
return _out;
}
