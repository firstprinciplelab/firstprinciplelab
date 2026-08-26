'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "layouts.drafts.rmvc-0",
  "file": "layouts/drafts/rmvc-0.rnv",
  "hash": "eb61dbbeebccfb59ece232f3afe97954528512fead6e988a0d9c0fd48e2759f6",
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
        "id": 17,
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
_out += "\n  lang=\"";
_out += escape(__rv_u((data.lang || 'en')));
_out += "\"";
_out += "\n  class=\"layout-navbar-fixed layout-menu-fixed layout-compact\"";
_out += "\n  dir=\"";
_out += escape(__rv_u((data.direction || 'ltr')));
_out += "\"";
_out += "\n  data-skin=\"default\"";
_out += "\n  data-bs-theme=\"";
_out += escape(__rv_u((data.theme || 'dark')));
_out += "\"";
_out += "\n  data-assets-path=\"/assets/\"\n  data-template=\"vertical-menu-template-dark\"\n  data-rmvc=\"1\"";
_out += "\n  data-rmvc-api-mode=\"";
_out += escape(__rv_u((data.rmvcApiMode || 'http')));
_out += "\"";
_out += "\n  data-rmvc-realtime=\"";
_out += escape(__rv_u((data.rmvcRealtime ? 'true' : 'false')));
_out += "\"";
_out += ">\n<head>\n  <meta charset=\"utf-8\">\n  <meta\n    name=\"viewport\"\n    content=\"width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0\">\n  <meta name=\"description\" content=\"@yield('description', description || 'RawNode Reactive MVC application')\">\n  <meta name=\"csrf-token\"";
_out += " content=\"";
_out += escape(__rv_u((data.csrfToken || data.csrf || '')));
_out += "\"";
_out += ">\n\n  <title>";
_out += data.$sys.yield('title', data.title || 'RawNode Reactive MVC');
_out += "</title>\n\n  <link rel=\"icon\" type=\"image/x-icon\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('img/favicon/favicon.ico'))));
_out += "\"";
_out += ">\n  <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n  <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>\n  <link\n    href=\"https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700&display=swap\"\n    rel=\"stylesheet\">\n\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/fonts/iconify-icons.css'))));
_out += "\"";
_out += ">\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.css'))));
_out += "\"";
_out += ">\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/pickr/pickr-themes.css'))));
_out += "\"";
_out += ">\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/core.css'))));
_out += "\"";
_out += ">\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/demo.css'))));
_out += "\"";
_out += ">\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += ">\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/rmvc.css'))));
_out += "\"";
_out += ">\n\n  ";
_out += data.$sys.stack('styles');
_out += "\n\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/helpers.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/template-customizer.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/config.js'))));
_out += "\"";
_out += "></script>\n\n  <!-- Native browser aliases must be emitted before the first module script. -->\n  ";
_out += data.importmap(null, data.$sys);
_out += "\n  ";
_out += data.importmap_preload(['#mvc', '#reactivity', '#ws'], data.$sys);
_out += "\n\n  ";
_out += data.$sys.yield('head');
_out += "\n</head>\n\n<body>\n  <div id=\"rmvc-progress\" class=\"rmvc-progress\" aria-hidden=\"true\">\n    <span></span>\n  </div>\n\n  <div id=\"rn-layout\" class=\"layout-wrapper layout-content-navbar\" data-rmvc-shell>\n    <div class=\"layout-container\">\n      <aside id=\"layout-menu\" class=\"layout-menu menu-vertical menu\">\n        <div class=\"app-brand demo\">\n          <a href=\"/rmvc\" class=\"app-brand-link\" data-rmvc-link>\n            <span class=\"app-brand-logo demo\">\n              <span class=\"text-primary\">\n                <i class=\"icon-base ti tabler-bolt icon-28px\"></i>\n              </span>\n            </span>\n            <span class=\"app-brand-text demo menu-text fw-bold ms-3\">RawNode</span>\n          </a>\n\n          <a href=\"javascript:void(0);\" class=\"layout-menu-toggle menu-link text-large ms-auto\" data-no-router>\n            <i class=\"icon-base ti menu-toggle-icon d-none d-xl-block\"></i>\n            <i class=\"icon-base ti tabler-x d-block d-xl-none\"></i>\n          </a>\n        </div>\n\n        <div class=\"menu-inner-shadow\"></div>\n\n        <ul class=\"menu-inner py-1\">\n          <li class=\"menu-header small text-uppercase\">\n            <span class=\"menu-header-text\">Reactive MVC</span>\n          </li>\n\n          <li class=\"menu-item\" data-rmvc-menu-item>\n            <a href=\"/rmvc\" class=\"menu-link\" data-rmvc-link>\n              <i class=\"menu-icon icon-base ti tabler-layout-dashboard\"></i>\n              <div>Dashboard</div>\n            </a>\n          </li>\n\n          <li class=\"menu-item\" data-rmvc-menu-item>\n            <a href=\"/rmvc/projects\" class=\"menu-link\" data-rmvc-link>\n              <i class=\"menu-icon icon-base ti tabler-folders\"></i>\n              <div>Projects</div>\n              <span class=\"badge bg-label-primary ms-auto\" data-project-count>0</span>\n            </a>\n          </li>\n\n          <li class=\"menu-item\" data-rmvc-menu-item>\n            <a href=\"/rmvc/projects/create\" class=\"menu-link\" data-rmvc-link>\n              <i class=\"menu-icon icon-base ti tabler-file-plus\"></i>\n              <div>New Project</div>\n            </a>\n          </li>\n\n          <li class=\"menu-item\" data-rmvc-menu-item>\n            <a href=\"/rmvc/settings\" class=\"menu-link\" data-rmvc-link>\n              <i class=\"menu-icon icon-base ti tabler-settings\"></i>\n              <div>Settings</div>\n            </a>\n          </li>\n\n          <li class=\"menu-item\" data-rmvc-menu-item>\n            <a href=\"/rmvc/diagnostics\" class=\"menu-link\" data-rmvc-link>\n              <i class=\"menu-icon icon-base ti tabler-activity-heartbeat\"></i>\n              <div>Diagnostics</div>\n            </a>\n          </li>\n\n          <li class=\"menu-header small text-uppercase\">\n            <span class=\"menu-header-text\">RawNode</span>\n          </li>\n\n          <li class=\"menu-item\">\n            <a href=\"/docs\" class=\"menu-link\" data-no-router>\n              <i class=\"menu-icon icon-base ti tabler-book-2\"></i>\n              <div>Documentation</div>\n            </a>\n          </li>\n        </ul>\n      </aside>\n\n      <div class=\"menu-mobile-toggler d-xl-none rounded-1\">\n        <a href=\"javascript:void(0);\" class=\"layout-menu-toggle menu-link text-large text-bg-secondary p-2 rounded-1\" data-no-router>\n          <i class=\"ti tabler-menu icon-base\"></i>\n          <i class=\"ti tabler-chevron-right icon-base\"></i>\n        </a>\n      </div>\n\n      <div class=\"layout-page\">\n        <nav\n          class=\"layout-navbar container-xxl navbar-detached navbar navbar-expand-xl align-items-center bg-navbar-theme\"\n          id=\"layout-navbar\">\n          <div class=\"layout-menu-toggle navbar-nav align-items-xl-center me-3 me-xl-0 d-xl-none\">\n            <a class=\"nav-item nav-link px-0 me-xl-6\" href=\"javascript:void(0)\" data-no-router>\n              <i class=\"icon-base ti tabler-menu-2 icon-md\"></i>\n            </a>\n          </div>\n\n          <div class=\"navbar-nav-right d-flex align-items-center justify-content-end\" id=\"navbar-collapse\">\n            <div class=\"navbar-nav align-items-center me-auto\">\n              <div class=\"nav-item\">\n                <span class=\"nav-link px-0 fw-medium\" data-rmvc-breadcrumb>Dashboard</span>\n              </div>\n            </div>\n\n            <ul class=\"navbar-nav flex-row align-items-center ms-md-auto\">\n              <li class=\"nav-item dropdown me-2\">\n                <a\n                  class=\"nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill\"\n                  href=\"javascript:void(0);\"\n                  data-bs-toggle=\"dropdown\"\n                  data-no-router\n                  aria-label=\"Choose theme\">\n                  <i class=\"icon-base ti tabler-moon-stars icon-22px text-heading\"></i>\n                </a>\n                <ul class=\"dropdown-menu dropdown-menu-end\">\n                  <li><button type=\"button\" class=\"dropdown-item\" data-theme-choice=\"light\">Light</button></li>\n                  <li><button type=\"button\" class=\"dropdown-item\" data-theme-choice=\"dark\">Dark</button></li>\n                  <li><button type=\"button\" class=\"dropdown-item\" data-theme-choice=\"system\">System</button></li>\n                </ul>\n              </li>\n\n              <li class=\"nav-item navbar-dropdown dropdown-user dropdown\">\n                <a class=\"nav-link dropdown-toggle hide-arrow p-0\" href=\"javascript:void(0);\" data-bs-toggle=\"dropdown\" data-no-router>\n                  <div class=\"avatar avatar-online\">\n                    <span class=\"avatar-initial rounded-circle bg-label-primary\" data-rmvc-avatar>RN</span>\n                  </div>\n                </a>\n                <ul class=\"dropdown-menu dropdown-menu-end\">\n                  <li>\n                    <div class=\"dropdown-item-text\">\n                      <div class=\"d-flex align-items-center\">\n                        <div class=\"avatar avatar-online me-3\">\n                          <span class=\"avatar-initial rounded-circle bg-label-primary\" data-rmvc-avatar>RN</span>\n                        </div>\n                        <div>\n                          <h6 class=\"mb-0\" data-rmvc-user-name>RawNode Developer</h6>\n                          <small class=\"text-body-secondary\">RMVC Demo</small>\n                        </div>\n                      </div>\n                    </div>\n                  </li>\n                  <li><div class=\"dropdown-divider my-1\"></div></li>\n                  <li>\n                    <a class=\"dropdown-item\" href=\"/rmvc/settings\" data-rmvc-link>\n                      <i class=\"icon-base ti tabler-settings me-3\"></i>\n                      Settings\n                    </a>\n                  </li>\n                </ul>\n              </li>\n            </ul>\n          </div>\n        </nav>\n\n        <div class=\"content-wrapper\">\n          <main\n            id=\"app\"\n            class=\"container-xxl flex-grow-1 container-p-y\"\n            data-router-outlet\n            data-rmvc-outlet\n            tabindex=\"-1\"\n            aria-live=\"polite\">\n            ";
_out += data.$sys.yield('content');
_out += "\n          </main>\n\n          <footer class=\"content-footer footer bg-footer-theme\">\n            <div class=\"container-xxl\">\n              <div class=\"footer-container d-flex align-items-center justify-content-between py-4 flex-md-row flex-column\">\n                <div class=\"text-body\">\n                  &copy; ";
_out += "<!--rv:t:17-->";
_out += escape(__rv_u((data.year || 2026)));
_out += "<!--/rv:t:17-->";
_out += " RawNode. Primitive Node.js. Engineered Beyond.\n                </div>\n                <div class=\"d-none d-lg-inline-block\">\n                  <a href=\"/docs\" class=\"footer-link me-4\" data-no-router>Documentation</a>\n                  <a href=\"/rmvc/diagnostics\" class=\"footer-link\" data-rmvc-link>Runtime diagnostics</a>\n                </div>\n              </div>\n            </div>\n          </footer>\n\n          <div class=\"content-backdrop fade\"></div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"layout-overlay layout-menu-toggle\"></div>\n    <div class=\"drag-target\"></div>\n  </div>\n\n  <div\n    id=\"rmvc-toast-stack\"\n    class=\"toast-container position-fixed top-0 end-0 p-4\"\n    aria-live=\"polite\"\n    aria-atomic=\"true\"></div>\n\n  <!-- Persistent Vuexy runtime. Page-specific libraries belong to route assets. -->\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jquery/jquery.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/popper/popper.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/bootstrap.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/pickr/pickr.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/hammer/hammer.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/i18n/i18n.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/menu.js'))));
_out += "\"";
_out += "></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/main.js'))));
_out += "\"";
_out += "></script>\n\n  ";
_out += data.$sys.stack('vendor-scripts');
_out += "\n  ";
_out += data.$sys.stack('scripts');
_out += "\n\n  <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/rmvc/app.js'))));
_out += "\"";
_out += "></script>\n</body>\n</html>\n";
return _out;
}
