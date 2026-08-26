'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "layouts.app",
  "file": "layouts/app.rnv",
  "hash": "c0382b68dac35114a9b55f27e011a169974186c5ba35c0f2079062a8923558a3",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "components.navigation.app-menu"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 6,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 24,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 32,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 33,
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
_out += "<!doctype html>\n<!-- resources/views/layouts/app.rnv -->\n<html";
_out += "\n  lang=\"";
_out += escape(__rv_u((data.lang ?? 'en')));
_out += "\"";
_out += "\n  class=\" layout-navbar-fixed layout-menu-fixed layout-compact \"";
_out += "\n  dir=\"";
_out += escape(__rv_u((data.direction ?? 'ltr')));
_out += "\"";
_out += "\n  data-skin=\"";
_out += escape(__rv_u((data.skin ?? 'default')));
_out += "\"";
_out += "\n  data-bs-theme=\"";
_out += escape(__rv_u((data.theme ?? 'light')));
_out += "\"";
_out += "\n  data-assets-path=\"../../assets/\"\n  data-template=\"vertical-menu-template\"\n  data-rn-sdspa=\"enabled\"\n  data-rn-sdspa-target=\"#app\"\n  data-rn-sdspa-layout-target=\"#rn-layout\">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0\" />\n    <meta name=\"robots\"";
_out += " content=\"";
_out += escape(__rv_u((data.robots ?? 'noindex, nofollow')));
_out += "\"";
_out += " data-rn-head />\n    <meta name=\"csrf-token\"";
_out += " content=\"";
_out += escape(__rv_u((data.csrfToken ?? data.csrf ?? '')));
_out += "\"";
_out += " data-rn-head-shell />\n\n    <title>";
_out += "<!--rv:t:6-->";
_out += escape(__rv_u((data.page?.title ?? data.title ?? data.appName ?? 'RawNode')));
_out += "<!--/rv:t:6-->";
_out += "</title>\n\n    <meta\n      name=\"description\"";
_out += "\n      content=\"";
_out += escape(__rv_u((data.page?.description ?? data.description ?? '')));
_out += "\"";
_out += "\n      data-rn-head />\n\n    <!-- Favicon -->\n    <link rel=\"icon\" type=\"image/x-icon\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('img/favicon/favicon.ico'))));
_out += "\"";
_out += " />\n\n    <!-- Fonts -->\n    <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\" />\n    <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin />\n    <link\n      href=\"https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700&ampdisplay=swap\"\n      rel=\"stylesheet\" />\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/fonts/iconify-icons.css'))));
_out += "\"";
_out += " />\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@algolia/autocomplete-js.js'))));
_out += "\"";
_out += "></script>\n\n    <!-- Core CSS -->\n    <!-- build:css assets/vendor/css/theme.css  -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.css'))));
_out += "\"";
_out += " />\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/pickr/pickr-themes.css'))));
_out += "\"";
_out += " />\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/core.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/demo.css'))));
_out += "\"";
_out += " />\n\n    <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " />\n\n    <!-- endbuild -->\n\n    <!-- Page styles remain in the original Vuexy cascade position. -->\n    ";
_out += data.$sys.yield('vendorstyle');
_out += "\n    ";
_out += data.$sys.yield('pagestyle');
_out += "\n    ";
_out += data.$sys.stack('styles');
_out += "\n\n    <!-- Helpers -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/helpers.js'))));
_out += "\"";
_out += "></script>\n    <!--! Template customizer & Theme config files MUST be included after core stylesheets and helpers.js in the <head> section -->\n\n    <!--? Template customizer: To hide customizer set displayCustomizer value false in config.js.  -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/template-customizer.js'))));
_out += "\"";
_out += "></script>\n\n    <!--? Config:  Mandatory theme config file contain global vars & default theme options, Set your preferred theme option in this file.  -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/config.js'))));
_out += "\"";
_out += "></script>\n\n    ";
_out += data.importmap(null, data.$sys);
_out += "\n    ";
_out += data.importmap_preload(['#sdspa'], data.$sys);
_out += "\n\n    ";
_out += data.$sys.yield('head');
_out += "\n  </head>\n\n  <body data-rn-sdspa-body>\n    <!-- Layout wrapper -->\n    <div\n      id=\"rn-layout\"\n      class=\"layout-wrapper layout-content-navbar  \"\n      data-rn-layout=\"layouts.app\"";
_out += "\n      data-rn-layout-version=\"";
_out += escape(__rv_u((data.appLayoutVersion ?? '1')));
_out += "\"";
_out += "\n      data-rn-layout-key=\"";
_out += escape(__rv_u((data.appLayoutKey ?? 'rawnode.app.vuexy.vertical')));
_out += "\"";
_out += "\n      data-rn-build=\"";
_out += escape(__rv_u((data.appBuildId ?? data.buildId ?? 'app-development')));
_out += "\"";
_out += "\n      data-rn-shell-build=\"";
_out += escape(__rv_u((data.appBuildId ?? data.buildId ?? 'app-development')));
_out += "\"";
_out += "\n      data-rn-sdspa-shell>\n      <div class=\"layout-container\">\n        <!-- Menu -->\n\n        <aside id=\"layout-menu\" class=\"layout-menu menu-vertical menu\" data-rn-key=\"app-sidebar\" data-rn-sdspa-region=\"sidebar\">\n          <div class=\"app-brand demo \">\n            <a";
_out += " href=\"";
_out += escape(__rv_u((data.homeUrl ?? '/')));
_out += "\"";
_out += " class=\"app-brand-link\">\n              <span class=\"app-brand-logo demo\">\n                <span class=\"text-primary\">\n                  <svg width=\"32\" height=\"22\" viewBox=\"0 0 32 22\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n                    <path\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M0.00172773 0V6.85398C0.00172773 6.85398 -0.133178 9.01207 1.98092 10.8388L13.6912 21.9964L19.7809 21.9181L18.8042 9.88248L16.4951 7.17289L9.23799 0H0.00172773Z\"\n                      fill=\"currentColor\" />\n                    <path\n                      opacity=\"0.06\"\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M7.69824 16.4364L12.5199 3.23696L16.5541 7.25596L7.69824 16.4364Z\"\n                      fill=\"#161616\" />\n                    <path\n                      opacity=\"0.06\"\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M8.07751 15.9175L13.9419 4.63989L16.5849 7.28475L8.07751 15.9175Z\"\n                      fill=\"#161616\" />\n                    <path\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M7.77295 16.3566L23.6563 0H32V6.88383C32 6.88383 31.8262 9.17836 30.6591 10.4057L19.7824 22H13.6938L7.77295 16.3566Z\"\n                      fill=\"currentColor\" />\n                  </svg>\n                </span>\n              </span>\n              <span class=\"app-brand-text demo menu-text fw-bold ms-3\">";
_out += "<!--rv:t:24-->";
_out += escape(__rv_u((data.appName ?? 'RawNode')));
_out += "<!--/rv:t:24-->";
_out += "</span>\n            </a>\n\n            <a href=\"javascript:void(0);\" class=\"layout-menu-toggle menu-link text-large ms-auto\">\n              <i class=\"icon-base ti menu-toggle-icon d-none d-xl-block\"></i>\n              <i class=\"icon-base ti tabler-x d-block d-xl-none\"></i>\n            </a>\n          </div>\n\n          <div class=\"menu-inner-shadow\"></div>\n\n          \n\n          ";
if (data.appMenu && data.appMenu.length) {
_out += "\n  ";
data.$sys.startComponent('components.navigation.app-menu', {
    items: data.appMenu,
    level: 0,
    maxDepth: 12
  }, _out.length);
_out += "\n  ";
_out = await data.$sys.endComponent(_out);
_out += "\n";
} else {
_out += "\n  <ul\n    class=\"menu-inner py-1\"\n    data-app-menu\n    data-rn-key=\"app-navigation\"\n  >\n    <li class=\"menu-item\">\n      <a href=\"/app/dashboard\" class=\"menu-link\">\n        <i class=\"menu-icon icon-base ti tabler-smart-home\"></i>\n        <div>Dashboard</div>\n      </a>\n    </li>\n  </ul>\n";
}
_out += "\n        </aside>\n\n        <div class=\"menu-mobile-toggler d-xl-none rounded-1\">\n          <a href=\"javascript:void(0);\" class=\"layout-menu-toggle menu-link text-large text-bg-secondary p-2 rounded-1\">\n            <i class=\"ti tabler-menu icon-base\"></i>\n            <i class=\"ti tabler-chevron-right icon-base\"></i>\n          </a>\n        </div>\n        <!-- / Menu -->\n\n        <!-- Layout container -->\n        <div class=\"layout-page\">\n          <!-- Navbar -->\n\n          <nav\n            class=\"layout-navbar container-xxl navbar-detached navbar navbar-expand-xl align-items-center bg-navbar-theme\"\n            id=\"layout-navbar\"\n            data-rn-key=\"app-navbar\"\n            data-rn-sdspa-region=\"navbar\">\n            <div class=\"layout-menu-toggle navbar-nav align-items-xl-center me-3 me-xl-0   d-xl-none \">\n              <a class=\"nav-item nav-link px-0 me-xl-6\" href=\"javascript:void(0)\">\n                <i class=\"icon-base ti tabler-menu-2 icon-md\"></i>\n              </a>\n            </div>\n\n            <div class=\"navbar-nav-right d-flex align-items-center justify-content-end\" id=\"navbar-collapse\">\n              <!-- Search -->\n              <div class=\"navbar-nav align-items-center\">\n                <div class=\"nav-item navbar-search-wrapper px-md-0 px-2 mb-0\">\n                  <a class=\"nav-item nav-link search-toggler d-flex align-items-center px-0\" href=\"javascript:void(0);\">\n                    <span class=\"d-inline-block text-body-secondary fw-normal\" id=\"autocomplete\"></span>\n                  </a>\n                </div>\n              </div>\n\n              <!-- /Search -->\n\n              <ul class=\"navbar-nav flex-row align-items-center ms-md-auto\">\n                <li class=\"nav-item dropdown-language dropdown me-2 me-xl-0\">\n                  <a class=\"nav-link dropdown-toggle hide-arrow\" href=\"javascript:void(0);\" data-bs-toggle=\"dropdown\">\n                    <i class=\"icon-base ti tabler-language icon-22px text-heading\"></i>\n                  </a>\n                  <ul class=\"dropdown-menu dropdown-menu-end\">\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"en\" data-text-direction=\"ltr\">\n                        <span>English</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"fr\" data-text-direction=\"ltr\">\n                        <span>French</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"ar\" data-text-direction=\"rtl\">\n                        <span>Arabic</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"de\" data-text-direction=\"ltr\">\n                        <span>German</span>\n                      </a>\n                    </li>\n                  </ul>\n                </li>\n                <!--/ Language -->\n\n                <!-- Style Switcher -->\n                <li class=\"nav-item dropdown\">\n                  <a\n                    class=\"nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill\"\n                    id=\"nav-theme\"\n                    href=\"javascript:void(0);\"\n                    data-bs-toggle=\"dropdown\">\n                    <i class=\"icon-base ti tabler-sun icon-22px theme-icon-active text-heading\"></i>\n                    <span class=\"d-none ms-2\" id=\"nav-theme-text\">Toggle theme</span>\n                  </a>\n                  <ul class=\"dropdown-menu dropdown-menu-end\" aria-labelledby=\"nav-theme-text\">\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center active\"\n                        data-bs-theme-value=\"light\"\n                        aria-pressed=\"false\">\n                        <span><i class=\"icon-base ti tabler-sun icon-22px me-3\" data-icon=\"sun\"></i>Light</span>\n                      </button>\n                    </li>\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center\"\n                        data-bs-theme-value=\"dark\"\n                        aria-pressed=\"true\">\n                        <span\n                          ><i class=\"icon-base ti tabler-moon-stars icon-22px me-3\" data-icon=\"moon-stars\"></i\n                          >Dark</span\n                        >\n                      </button>\n                    </li>\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center\"\n                        data-bs-theme-value=\"system\"\n                        aria-pressed=\"false\">\n                        <span\n                          ><i\n                            class=\"icon-base ti tabler-device-desktop-analytics icon-22px me-3\"\n                            data-icon=\"device-desktop-analytics\"></i\n                          >System</span\n                        >\n                      </button>\n                    </li>\n                  </ul>\n                </li>\n                <!-- / Style Switcher-->\n\n                <!-- Quick links  -->\n                <li class=\"nav-item dropdown-shortcuts navbar-dropdown dropdown\">\n                  <a\n                    class=\"nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill\"\n                    href=\"javascript:void(0);\"\n                    data-bs-toggle=\"dropdown\"\n                    data-bs-auto-close=\"outside\"\n                    aria-expanded=\"false\">\n                    <i class=\"icon-base ti tabler-layout-grid-add icon-22px text-heading\"></i>\n                  </a>\n                  <div class=\"dropdown-menu dropdown-menu-end p-0\">\n                    <div class=\"dropdown-menu-header border-bottom\">\n                      <div class=\"dropdown-header d-flex align-items-center py-3\">\n                        <h6 class=\"mb-0 me-auto\">Shortcuts</h6>\n                        <a\n                          href=\"javascript:void(0)\"\n                          class=\"dropdown-shortcuts-add py-2 btn btn-text-secondary rounded-pill btn-icon\"\n                          data-bs-toggle=\"tooltip\"\n                          data-bs-placement=\"top\"\n                          title=\"Add shortcuts\"\n                          ><i class=\"icon-base ti tabler-plus icon-20px text-heading\"></i\n                        ></a>\n                      </div>\n                    </div>\n                    <div class=\"dropdown-shortcuts-list scrollable-container\">\n                      <div class=\"row row-bordered overflow-visible g-0\">\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-calendar icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"app-calendar.html\" class=\"stretched-link\">Calendar</a>\n                          <small>Appointments</small>\n                        </div>\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-file-dollar icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"app-invoice-list.html\" class=\"stretched-link\">Invoice App</a>\n                          <small>Manage Accounts</small>\n                        </div>\n                      </div>\n                      <div class=\"row row-bordered overflow-visible g-0\">\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-user icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"app-user-list.html\" class=\"stretched-link\">User App</a>\n                          <small>Manage Users</small>\n                        </div>\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-users icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"app-access-roles.html\" class=\"stretched-link\">Role Management</a>\n                          <small>Permission</small>\n                        </div>\n                      </div>\n                      <div class=\"row row-bordered overflow-visible g-0\">\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-device-desktop-analytics icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"index.html\" class=\"stretched-link\">Dashboard</a>\n                          <small>User Dashboard</small>\n                        </div>\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-settings icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"pages-account-settings-account.html\" class=\"stretched-link\">Setting</a>\n                          <small>Account Settings</small>\n                        </div>\n                      </div>\n                      <div class=\"row row-bordered overflow-visible g-0\">\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-help-circle icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"pages-faq.html\" class=\"stretched-link\">FAQs</a>\n                          <small>FAQs & Articles</small>\n                        </div>\n                        <div class=\"dropdown-shortcuts-item col\">\n                          <span class=\"dropdown-shortcuts-icon rounded-circle mb-3\">\n                            <i class=\"icon-base ti tabler-square icon-26px text-heading\"></i>\n                          </span>\n                          <a href=\"modal-examples.html\" class=\"stretched-link\">Modals</a>\n                          <small>Useful Popups</small>\n                        </div>\n                      </div>\n                    </div>\n                  </div>\n                </li>\n                <!-- Quick links -->\n\n                <!-- Notification -->\n                <li class=\"nav-item dropdown-notifications navbar-dropdown dropdown me-3 me-xl-2\">\n                  <a\n                    class=\"nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill\"\n                    href=\"javascript:void(0);\"\n                    data-bs-toggle=\"dropdown\"\n                    data-bs-auto-close=\"outside\"\n                    aria-expanded=\"false\">\n                    <span class=\"position-relative\">\n                      <i class=\"icon-base ti tabler-bell icon-22px text-heading\"></i>\n                      <span class=\"badge rounded-pill bg-danger badge-dot badge-notifications border\"></span>\n                    </span>\n                  </a>\n                  <ul class=\"dropdown-menu dropdown-menu-end p-0\">\n                    <li class=\"dropdown-menu-header border-bottom\">\n                      <div class=\"dropdown-header d-flex align-items-center py-3\">\n                        <h6 class=\"mb-0 me-auto\">Notification</h6>\n                        <div class=\"d-flex align-items-center h6 mb-0\">\n                          <span class=\"badge bg-label-primary me-2\">8 New</span>\n                          <a\n                            href=\"javascript:void(0)\"\n                            class=\"dropdown-notifications-all p-2 btn btn-icon\"\n                            data-bs-toggle=\"tooltip\"\n                            data-bs-placement=\"top\"\n                            title=\"Mark all as read\"\n                            ><i class=\"icon-base ti tabler-mail-opened text-heading\"></i\n                          ></a>\n                        </div>\n                      </div>\n                    </li>\n                    <li class=\"dropdown-notifications-list scrollable-container\">\n                      <ul class=\"list-group list-group-flush\">\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"small mb-1\">Congratulation Lettie 🎉</h6>\n                              <small class=\"mb-1 d-block text-body\">Won the monthly best seller gold badge</small>\n                              <small class=\"text-body-secondary\">1h ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <span class=\"avatar-initial rounded-circle bg-label-danger\">CF</span>\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">Charles Franklin</h6>\n                              <small class=\"mb-1 d-block text-body\">Accepted your connection</small>\n                              <small class=\"text-body-secondary\">12hr ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item marked-as-read\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/2.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">New Message ✉️</h6>\n                              <small class=\"mb-1 d-block text-body\">You have new message from Natalie</small>\n                              <small class=\"text-body-secondary\">1h ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <span class=\"avatar-initial rounded-circle bg-label-success\"\n                                  ><i class=\"icon-base ti tabler-shopping-cart\"></i\n                                ></span>\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">Whoo! You have new order 🛒</h6>\n                              <small class=\"mb-1 d-block text-body\">ACME Inc. made new order $1,154</small>\n                              <small class=\"text-body-secondary\">1 day ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item marked-as-read\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/9.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">Application has been approved 🚀</h6>\n                              <small class=\"mb-1 d-block text-body\"\n                                >Your ABC project application has been approved.</small\n                              >\n                              <small class=\"text-body-secondary\">2 days ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item marked-as-read\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <span class=\"avatar-initial rounded-circle bg-label-success\"\n                                  ><i class=\"icon-base ti tabler-chart-pie\"></i\n                                ></span>\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">Monthly report is generated</h6>\n                              <small class=\"mb-1 d-block text-body\">July monthly financial report is generated </small>\n                              <small class=\"text-body-secondary\">3 days ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item marked-as-read\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/5.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">Send connection request</h6>\n                              <small class=\"mb-1 d-block text-body\">Peter sent you connection request</small>\n                              <small class=\"text-body-secondary\">4 days ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/6.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">New message from Jane</h6>\n                              <small class=\"mb-1 d-block text-body\">Your have new message from Jane</small>\n                              <small class=\"text-body-secondary\">5 days ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                        <li class=\"list-group-item list-group-item-action dropdown-notifications-item marked-as-read\">\n                          <div class=\"d-flex\">\n                            <div class=\"flex-shrink-0 me-3\">\n                              <div class=\"avatar\">\n                                <span class=\"avatar-initial rounded-circle bg-label-warning\"\n                                  ><i class=\"icon-base ti tabler-alert-triangle\"></i\n                                ></span>\n                              </div>\n                            </div>\n                            <div class=\"flex-grow-1\">\n                              <h6 class=\"mb-1 small\">CPU is running high</h6>\n                              <small class=\"mb-1 d-block text-body\"\n                                >CPU Utilization Percent is currently at 88.63%,</small\n                              >\n                              <small class=\"text-body-secondary\">5 days ago</small>\n                            </div>\n                            <div class=\"flex-shrink-0 dropdown-notifications-actions\">\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-read\"\n                                ><span class=\"badge badge-dot\"></span\n                              ></a>\n                              <a href=\"javascript:void(0)\" class=\"dropdown-notifications-archive\"\n                                ><span class=\"icon-base ti tabler-x\"></span\n                              ></a>\n                            </div>\n                          </div>\n                        </li>\n                      </ul>\n                    </li>\n                    <li class=\"border-top\">\n                      <div class=\"d-grid p-4\">\n                        <a class=\"btn btn-primary btn-sm d-flex\" href=\"javascript:void(0);\">\n                          <small class=\"align-middle\">View all notifications</small>\n                        </a>\n                      </div>\n                    </li>\n                  </ul>\n                </li>\n                <!--/ Notification -->\n\n                <!-- User -->\n                <li class=\"nav-item navbar-dropdown dropdown-user dropdown\">\n                  <a\n                    class=\"nav-link dropdown-toggle hide-arrow p-0\"\n                    href=\"javascript:void(0);\"\n                    data-bs-toggle=\"dropdown\">\n                    <div class=\"avatar avatar-online\">\n                      <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                    </div>\n                  </a>\n                  <ul class=\"dropdown-menu dropdown-menu-end\">\n                    <li>\n                      <a class=\"dropdown-item mt-0\" href=\"pages-account-settings-account.html\">\n                        <div class=\"d-flex align-items-center\">\n                          <div class=\"flex-shrink-0 me-2\">\n                            <div class=\"avatar avatar-online\">\n                              <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt class=\"rounded-circle\" />\n                            </div>\n                          </div>\n                          <div class=\"flex-grow-1\">\n                            <h6 class=\"mb-0\">John Doe</h6>\n                            <small class=\"text-body-secondary\">Admin</small>\n                          </div>\n                        </div>\n                      </a>\n                    </li>\n                    <li>\n                      <div class=\"dropdown-divider my-1 mx-n2\"></div>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-profile-user.html\">\n                        <i class=\"icon-base ti tabler-user me-3 icon-md\"></i\n                        ><span class=\"align-middle\">My Profile</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-account-settings-account.html\">\n                        <i class=\"icon-base ti tabler-settings me-3 icon-md\"></i\n                        ><span class=\"align-middle\">Settings</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-account-settings-billing.html\">\n                        <span class=\"d-flex align-items-center align-middle\">\n                          <i class=\"flex-shrink-0 icon-base ti tabler-file-dollar me-3 icon-md\"></i\n                          ><span class=\"flex-grow-1 align-middle\">Billing</span>\n                          <span class=\"flex-shrink-0 badge bg-danger d-flex align-items-center justify-content-center\"\n                            >4</span\n                          >\n                        </span>\n                      </a>\n                    </li>\n                    <li>\n                      <div class=\"dropdown-divider my-1 mx-n2\"></div>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-pricing.html\">\n                        <i class=\"icon-base ti tabler-currency-dollar me-3 icon-md\"></i\n                        ><span class=\"align-middle\">Pricing</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"pages-faq.html\">\n                        <i class=\"icon-base ti tabler-question-mark me-3 icon-md\"></i\n                        ><span class=\"align-middle\">FAQ</span>\n                      </a>\n                    </li>\n                    <li>\n                      <div class=\"d-grid px-2 pt-2 pb-1\">\n                        <a class=\"btn btn-sm btn-danger d-flex\" href=\"auth-login-cover.html\" target=\"_blank\">\n                          <small class=\"align-middle\">Logout</small>\n                          <i class=\"icon-base ti tabler-logout ms-2 icon-14px\"></i>\n                        </a>\n                      </div>\n                    </li>\n                  </ul>\n                </li>\n                <!--/ User -->\n              </ul>\n            </div>\n          </nav>\n\n          <!-- / Navbar -->\n\n          <!-- Content wrapper -->\n          <div class=\"content-wrapper\">\n            <!-- Content -->\n            \n\n                        <main\n              id=\"app\"\n              class=\"container-xxl flex-grow-1 container-p-y\"\n              data-rn-key=\"app-page\"\n              data-rn-sdspa-target\n              data-rn-sdspa-region=\"content\"\n              tabindex=\"-1\">\n              \n              ";
_out += data.$sys.yield('content');
_out += "\n\n              ";
_out += "<!--rv:h:32-->";
_out += __rv_raw(__rv_u((data.slot || data.slot || '')), "html");
_out += "<!--/rv:h:32-->";
_out += "\n            </main>\n            <!-- / Content -->\n\n            <!-- Footer -->\n            <footer id=\"layout-footer\" class=\"content-footer footer bg-footer-theme\" data-rn-key=\"app-footer\" data-rn-sdspa-region=\"footer\">\n              <div class=\"container-xxl\">\n                <div\n                  class=\"footer-container d-flex align-items-center justify-content-between py-4 flex-md-row flex-column\">\n                  <div class=\"text-body\">\n                    &#169; ";
_out += "<!--rv:t:33-->";
_out += escape(__rv_u((data.currentYear ?? '2026')));
_out += "<!--/rv:t:33-->";
_out += ", made with ❤️ by\n                    <a href=\"https://pixinvent.com\" target=\"_blank\" rel=\"noopener noreferrer\" class=\"footer-link\">Pixinvent</a>\n                  </div>\n                  <div class=\"d-none d-lg-inline-block\">\n                    <a href=\"https://themeforest.net/licenses/standard\" class=\"footer-link me-4\" target=\"_blank\"\n                      >License</a\n                    >\n                    <a href=\"https://themeforest.net/user/pixinvent/portfolio\" target=\"_blank\" class=\"footer-link me-4\"\n                      >More Themes</a\n                    >\n\n                    <a\n                      href=\"https://demos.pixinvent.com/vuexy-html-admin-template/documentation/\"\n                      target=\"_blank\"\n                      class=\"footer-link me-4\"\n                      >Documentation</a\n                    >\n\n                    <a href=\"https://pixinvent.ticksy.com/\" target=\"_blank\" class=\"footer-link d-none d-sm-inline-block\"\n                      >Support</a\n                    >\n                  </div>\n                </div>\n              </div>\n            </footer>\n            <!-- / Footer -->\n\n            <div class=\"content-backdrop fade\"></div>\n          </div>\n          <!-- Content wrapper -->\n        </div>\n        <!-- / Layout page -->\n      </div>\n\n      <!-- Overlay -->\n      <div class=\"layout-overlay layout-menu-toggle\"></div>\n\n      <!-- Drag Target Area To SlideIn Menu On Small Screens -->\n      <div class=\"drag-target\"></div>\n    </div>\n    <!-- / Layout wrapper -->\n\n    <!-- Core JS -->\n    <!-- build:js assets/vendor/js/theme.js  -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jquery/jquery.js'))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/popper/popper.js'))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/bootstrap.js'))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.js'))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/pickr/pickr.js'))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.js'))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/hammer/hammer.js'))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/i18n/i18n.js'))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/menu.js'))));
_out += "\"";
_out += "></script>\n\n    <!-- endbuild -->\n\n    <!-- Page-specific vendor scripts belong to the rendered page. -->\n    ";
_out += data.$sys.yield('vendorscript');
_out += "\n\n    <!-- Main JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/main.js'))));
_out += "\"";
_out += "></script>\n\n    <!-- Vuexy lifecycle bridge; RawNode SDSPA remains the sole navigation owner. -->\n    <script\n      type=\"module\"";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-vuexy-shell.js'))));
_out += "\"";
_out += "\n      data-rn-core>\n    </script>\n\n    <!--\n      Direct-document/legacy page scripts may use this yield. Canonical SDSPA\n      page behavior should be supplied through the route's modules/pageModules\n      descriptor so it can be imported, mounted, and unmounted transactionally.\n    -->\n    ";
_out += data.$sys.yield('pagescript');
_out += "\n    ";
_out += data.$sys.stack('scripts');
_out += "\n  </body>\n</html>\n";
return _out;
}
