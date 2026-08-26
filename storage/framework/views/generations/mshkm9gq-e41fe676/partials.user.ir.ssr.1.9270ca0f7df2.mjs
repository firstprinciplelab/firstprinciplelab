'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "partials.user",
  "file": "partials/user.rnv",
  "hash": "9270ca0f7df2b89ddef86f108fbf6a22791e57ec726e48cfdefd24e11fc29aca",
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
_out += "<li class=\"nav-item navbar-dropdown dropdown-user dropdown\">\n                  <a\n                    class=\"nav-link dropdown-toggle hide-arrow p-0\"\n                    href=\"javascript:void(0);\"\n                    data-bs-toggle=\"dropdown\">\n                    <div class=\"avatar avatar-online\">\n                      <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                    </div>\n                  </a>\n                  <ul class=\"dropdown-menu dropdown-menu-end\">\n                    <li>\n                      <a class=\"dropdown-item mt-0\" href=\"pages-account-settings-account.html\">\n                        <div class=\"d-flex align-items-center\">\n                          <div class=\"flex-shrink-0 me-2\">\n                            <div class=\"avatar avatar-online\">\n                              <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                            </div>\n                          </div>\n                          <div class=\"flex-grow-1\">\n                            <h6 class=\"mb-0\">John Doe</h6>\n                            <small class=\"text-body-secondary\">Admin</small>\n                          </div>\n                        </div>\n                      </a>\n                    </li>\n                    <li>\n                      <div class=\"dropdown-divider my-1 mx-n2\"></div>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-profile-user.html\">\n                        <i class=\"icon-base ti tabler-user me-3 icon-md\"></i\n                        ><span class=\"align-middle\">My Profile</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-account-settings-account.html\">\n                        <i class=\"icon-base ti tabler-settings me-3 icon-md\"></i\n                        ><span class=\"align-middle\">Settings</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-account-settings-billing.html\">\n                        <span class=\"d-flex align-items-center align-middle\">\n                          <i class=\"flex-shrink-0 icon-base ti tabler-file-dollar me-3 icon-md\"></i\n                          ><span class=\"flex-grow-1 align-middle\">Billing</span>\n                          <span class=\"flex-shrink-0 badge bg-danger d-flex align-items-center justify-content-center\"\n                            >4</span\n                          >\n                        </span>\n                      </a>\n                    </li>\n                    <li>\n                      <div class=\"dropdown-divider my-1 mx-n2\"></div>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-pricing.html\">\n                        <i class=\"icon-base ti tabler-currency-dollar me-3 icon-md\"></i\n                        ><span class=\"align-middle\">Pricing</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-faq.html\">\n                        <i class=\"icon-base ti tabler-question-mark me-3 icon-md\"></i\n                        ><span class=\"align-middle\">FAQ</span>\n                      </a>\n                    </li>\n                    <li>\n                      <div class=\"d-grid px-2 pt-2 pb-1\">\n                        <a class=\"btn btn-sm btn-danger d-flex\" href=\"auth-login-cover.html\" target=\"_blank\">\n                          <small class=\"align-middle\">Logout</small>\n                          <i class=\"icon-base ti tabler-logout ms-2 icon-14px\"></i>\n                        </a>\n                      </div>\n                    </li>\n                    \n                  </ul>\n                </li>";
return _out;
}
