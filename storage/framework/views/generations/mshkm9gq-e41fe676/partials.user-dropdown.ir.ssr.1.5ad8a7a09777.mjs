'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "partials.user-dropdown",
  "file": "partials/user-dropdown.rnv",
  "hash": "5ad8a7a097771e27fe5db6beb3070a9bb3b8041e62b9bc2006a0ad54db5af070",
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
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 3,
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
_out += "<li class=\"nav-item navbar-dropdown dropdown-user dropdown\">\n    <a class=\"nav-link dropdown-toggle hide-arrow p-0\" href=\"javascript:void(0);\" data-bs-toggle=\"dropdown\">\n        <div class=\"avatar avatar-online\">\n            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n        </div>\n    </a>\n    <ul class=\"dropdown-menu dropdown-menu-end\">\n        <li>\n            <a class=\"dropdown-item mt-0\" href=\"pages-account-settings-account.html\">\n                <div class=\"d-flex align-items-center\">\n                    <div class=\"flex-shrink-0 me-2\">\n                        <div class=\"avatar avatar-online\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                        </div>\n                    </div>\n                    <div class=\"flex-grow-1\">\n                        <h6 class=\"mb-0\">";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.user?.name)));
_out += "<!--/rv:t:2-->";
_out += "</h6>\n                        <small class=\"text-body-secondary\">";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.user?.role)));
_out += "<!--/rv:t:3-->";
_out += "</small>\n                    </div>\n                </div>\n            </a>\n        </li>\n        <li>\n            <div class=\"dropdown-divider my-1 mx-n2\"></div>\n        </li>\n        \n        <li>\n            <div class=\"dropdown-divider my-1 mx-n2\"></div>\n        </li>\n        \n        <li>\n            <a class=\"dropdown-item\" href=\"/pages-faq\">\n                <i class=\"icon-base ti tabler-question-mark me-3 icon-md\"></i><span class=\"align-middle\">FAQ</span>\n            </a>\n        </li>\n        <li>\n            <div class=\"d-grid px-2 pt-2 pb-1\">\n                <a class=\"btn btn-sm btn-danger d-flex\" href=\"/auth/logout\" target=\"_blank\">\n                    <small class=\"align-middle\">Logout</small>\n                    <i class=\"icon-base ti tabler-logout ms-2 icon-14px\"></i>\n                </a>\n            </div>\n        </li>\n    </ul>\n</li>\n";
return _out;
}
