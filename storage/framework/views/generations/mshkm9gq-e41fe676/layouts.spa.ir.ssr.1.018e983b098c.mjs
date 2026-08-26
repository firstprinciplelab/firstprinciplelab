'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "layouts.spa",
  "file": "layouts/spa.rnv",
  "hash": "018e983b098cd75c51f751fad01d7d3da8ff307e2a82cad248bdde541f32234d",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "partials.sidebar-nav",
    "partials.user-dropdown"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 14,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 15,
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
_out += "<!doctype html>\n\n<html\n  lang=\"en\"";
_out += "\n  class=\"";
_out += "layout-navbar-fixed layout-menu-fixed layout-compact rn-sdspa-ready ";
_out += escape(__rv_u((data.htmlClass ?? '')));
_out += "\"";
_out += "\n  dir=\"ltr\"\n  data-skin=\"default\"\n  data-bs-theme=\"dark\"\n  data-assets-path=\"../../assets/\"\n  data-template=\"vertical-menu-template-dark\"\n  data-rn-layout-key=\"vuexy.vertical.dark\"\n  data-rn-sdspa=\"enabled\"\n  data-rn-sdspa-target=\"#app\"\n  data-rn-sdspa-layout-target=\"#rn-layout\">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0\" />\n    <meta name=\"robots\" content=\"noindex, nofollow\" />\n    <title>";
_out += data.$sys.yield('title', 'Dashboard');
_out += " | Mama Africa VIP</title>\n\n    <meta name=\"description\"";
_out += " content=\"";
_out += escape(__rv_u((data.description ?? 'Mama Africa VIP admin dashboard powered by RawNode SDSPA.')));
_out += "\"";
_out += " data-rn-head />\n    <meta name=\"application-name\" content=\"Mama Africa VIP\" />\n    <meta name=\"theme-color\" content=\"#161d31\" data-rn-head data-rn-spa-head />\n    <meta name=\"rn-sdspa-target\" content=\"#app\" />\n    <meta name=\"rn-sdspa-layout-target\" content=\"#rn-layout\" />\n    <meta name=\"rn-template\" content=\"vuexy.vertical.dark\" />\n    ";
_out += data.$sys.yield('meta');
_out += "\n    ";
_out += data.$sys.stack('meta');
_out += "\n\n    <!-- Favicon -->\n    <link rel=\"icon\" type=\"image/x-icon\"";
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
_out += " data-rn-core></script>\n\n    <!-- Core CSS -->\n    <!-- build:css assets/vendor/css/theme.css  -->\n\n    <link rel=\"stylesheet\"";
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
_out += " />\n\n    <!-- Vendors CSS -->\n    ";
_out += data.$sys.yield('vendorstyle');
_out += "\n    ";
_out += data.$sys.stack('vendorstyle');
_out += "\n  \n    <!-- Page CSS -->\n    ";
_out += data.$sys.yield('pagestyle');
_out += "\n    ";
_out += data.$sys.stack('pagestyle');
_out += "\n    ";
_out += data.$sys.stack('head');
_out += "\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/rawnode-sdspa-shell.css'))));
_out += "\"";
_out += " />\n    <!-- Helpers -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/helpers.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <!--! Template customizer & Theme config files MUST be included after core stylesheets and helpers.js in the <head> section -->\n\n    <!--? Template customizer: To hide customizer set displayCustomizer value false in config.js.  -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/template-customizer.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <!--? Config:  Mandatory theme config file contain global vars & default theme options, Set your preferred theme option in this file.  -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/config.js'))));
_out += "\"";
_out += " data-rn-core></script>\n  </head>\n\n  <body";
_out += " class=\"";
_out += escape(__rv_u((data.bodyClass ?? '')));
_out += "\"";
_out += " data-rn-sdspa-body data-rn-vuexy-shell=\"vertical-menu-template-dark\">\n    <a class=\"rn-skip-link\" href=\"#app\">Skip to content</a>\n    <div id=\"rn-sdspa-progress\" class=\"rn-sdspa-progress\" aria-hidden=\"true\"><span></span></div>\n    <div id=\"rn-sdspa-announcer\" class=\"visually-hidden\" aria-live=\"polite\" aria-atomic=\"true\"></div>\n\n    <!-- Layout wrapper -->\n    <div\n      id=\"rn-layout\"\n      class=\"layout-wrapper layout-content-navbar\"\n      data-rn-layout=\"vuexy.vertical.dark\"\n      data-rn-sdspa-shell\n      data-rn-sdspa-region=\"layout\">\n      <div class=\"layout-container\">\n        <!-- Menu -->\n\n        <aside id=\"layout-menu\" class=\"layout-menu menu-vertical menu\" data-rn-sdspa-region=\"sidebar\" aria-label=\"Primary navigation\">\n          <div class=\"app-brand demo \">\n            <a href=\"/admin/dashboard\" class=\"app-brand-link\" aria-label=\"Mama Africa VIP dashboard\">\n              <span class=\"app-brand-logo demo\">\n                <span class=\"text-primary\">\n                  <svg width=\"32\" height=\"22\" viewBox=\"0 0 32 22\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n                    <path\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M0.00172773 0V6.85398C0.00172773 6.85398 -0.133178 9.01207 1.98092 10.8388L13.6912 21.9964L19.7809 21.9181L18.8042 9.88248L16.4951 7.17289L9.23799 0H0.00172773Z\"\n                      fill=\"currentColor\" />\n                    <path\n                      opacity=\"0.06\"\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M7.69824 16.4364L12.5199 3.23696L16.5541 7.25596L7.69824 16.4364Z\"\n                      fill=\"#161616\" />\n                    <path\n                      opacity=\"0.06\"\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M8.07751 15.9175L13.9419 4.63989L16.5849 7.28475L8.07751 15.9175Z\"\n                      fill=\"#161616\" />\n                    <path\n                      fill-rule=\"evenodd\"\n                      clip-rule=\"evenodd\"\n                      d=\"M7.77295 16.3566L23.6563 0H32V6.88383C32 6.88383 31.8262 9.17836 30.6591 10.4057L19.7824 22H13.6938L7.77295 16.3566Z\"\n                      fill=\"currentColor\" />\n                  </svg>\n                </span>\n              </span>\n              <span class=\"app-brand-text demo menu-text fw-bold ms-3\">Mama Africa</span>\n            </a>\n\n            <a href=\"javascript:void(0);\" class=\"layout-menu-toggle menu-link text-large ms-auto\" data-rn-no-sdspa aria-label=\"Toggle navigation menu\">\n              <i class=\"icon-base ti menu-toggle-icon d-none d-xl-block\"></i>\n              <i class=\"icon-base ti tabler-x d-block d-xl-none\"></i>\n            </a>\n          </div>\n\n          <div class=\"menu-inner-shadow\"></div>\n\n          ";
_out += await data.$sys.include('partials.sidebar-nav');
_out += "\n        </aside>\n\n        <div class=\"menu-mobile-toggler d-xl-none rounded-1\">\n          <a href=\"javascript:void(0);\" class=\"layout-menu-toggle menu-link text-large text-bg-secondary p-2 rounded-1\" data-rn-no-sdspa aria-label=\"Open navigation menu\">\n            <i class=\"ti tabler-menu icon-base\"></i>\n            <i class=\"ti tabler-chevron-right icon-base\"></i>\n          </a>\n        </div>\n        <!-- / Menu -->\n\n        <!-- Layout container -->\n        <div class=\"layout-page\">\n          <!-- Navbar -->\n\n          <nav\n            class=\"layout-navbar container-xxl navbar-detached navbar navbar-expand-xl align-items-center bg-navbar-theme\"\n            id=\"layout-navbar\" data-rn-sdspa-region=\"navbar\">\n            <div class=\"layout-menu-toggle navbar-nav align-items-xl-center me-3 me-xl-0   d-xl-none \">\n              <a class=\"nav-item nav-link px-0 me-xl-6\" href=\"javascript:void(0)\">\n                <i class=\"icon-base ti tabler-menu-2 icon-md\"></i>\n              </a>\n            </div>\n\n            <div class=\"navbar-nav-right d-flex align-items-center justify-content-end\" id=\"navbar-collapse\">\n              <!-- Search -->\n              <div class=\"navbar-nav align-items-center\">\n                <div class=\"nav-item navbar-search-wrapper px-md-0 px-2 mb-0\">\n                  <a class=\"nav-item nav-link search-toggler d-flex align-items-center px-0\" href=\"javascript:void(0);\">\n                    <span class=\"d-inline-block text-body-secondary fw-normal\" id=\"autocomplete\"></span>\n                  </a>\n                </div>\n              </div>\n\n              <!-- /Search -->\n\n              <ul class=\"navbar-nav flex-row align-items-center ms-md-auto\">\n                <li class=\"nav-item dropdown-language dropdown me-2 me-xl-0\">\n                  <a class=\"nav-link dropdown-toggle hide-arrow\" href=\"javascript:void(0);\" data-bs-toggle=\"dropdown\">\n                    <i class=\"icon-base ti tabler-language icon-22px text-heading\"></i>\n                  </a>\n                  <ul class=\"dropdown-menu dropdown-menu-end\">\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"en\" data-text-direction=\"ltr\">\n                        <span>English</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"fr\" data-text-direction=\"ltr\">\n                        <span>French</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"ar\" data-text-direction=\"rtl\">\n                        <span>Arabic</span>\n                      </a>\n                    </li>\n                    <li>\n                      <a class=\"dropdown-item\" href=\"javascript:void(0);\" data-language=\"de\" data-text-direction=\"ltr\">\n                        <span>German</span>\n                      </a>\n                    </li>\n                  </ul>\n                </li>\n                <!--/ Language -->\n\n                <!-- Style Switcher -->\n                <li class=\"nav-item dropdown\">\n                  <a\n                    class=\"nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill\"\n                    id=\"nav-theme\"\n                    href=\"javascript:void(0);\"\n                    data-bs-toggle=\"dropdown\">\n                    <i class=\"icon-base ti tabler-sun icon-22px theme-icon-active text-heading\"></i>\n                    <span class=\"d-none ms-2\" id=\"nav-theme-text\">Toggle theme</span>\n                  </a>\n                  <ul class=\"dropdown-menu dropdown-menu-end\" aria-labelledby=\"nav-theme-text\">\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center active\"\n                        data-bs-theme-value=\"light\"\n                        aria-pressed=\"false\">\n                        <span><i class=\"icon-base ti tabler-sun icon-22px me-3\" data-icon=\"sun\"></i>Light</span>\n                      </button>\n                    </li>\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center\"\n                        data-bs-theme-value=\"dark\"\n                        aria-pressed=\"true\">\n                        <span\n                          ><i class=\"icon-base ti tabler-moon-stars icon-22px me-3\" data-icon=\"moon-stars\"></i\n                          >Dark</span\n                        >\n                      </button>\n                    </li>\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center\"\n                        data-bs-theme-value=\"system\"\n                        aria-pressed=\"false\">\n                        <span\n                          ><i\n                            class=\"icon-base ti tabler-device-desktop-analytics icon-22px me-3\"\n                            data-icon=\"device-desktop-analytics\"></i\n                          >System</span\n                        >\n                      </button>\n                    </li>\n                  </ul>\n                </li>\n                <!-- / Style Switcher-->\n\n                <!-- Quick links  -->\n                \n                <!-- Quick links -->\n\n                <!-- Notification -->\n                \n                <!--/ Notification -->\n\n                <!-- User -->\n                ";
_out += await data.$sys.include('partials.user-dropdown');
_out += "\n                <!--/ User -->\n              </ul>\n            </div>\n          </nav>\n\n          <!-- / Navbar -->\n\n          <!-- Content wrapper -->\n          <div class=\"content-wrapper\">\n            <!-- Content -->\n            <main\n              id=\"app\"\n              class=\"container-xxl flex-grow-1 container-p-y\"\n              data-rn-sdspa-target\n              data-rn-sdspa-region=\"content\"\n              role=\"main\"\n              tabindex=\"-1\"\n              aria-live=\"polite\"\n              aria-busy=\"false\">\n              ";
_out += data.$sys.yield('content');
_out += "\n              ";
_out += "<!--rv:h:14-->";
_out += __rv_raw(__rv_u((data.slot ?? data.slot ?? '')), "html");
_out += "<!--/rv:h:14-->";
_out += "\n            </main>\n            <!-- / Content -->\n\n            <!-- Footer -->\n            <footer class=\"content-footer footer bg-footer-theme\" data-rn-sdspa-region=\"footer\">\n              <div class=\"container-xxl\">\n                <div\n                  class=\"footer-container d-flex align-items-center justify-content-between py-4 flex-md-row flex-column\">\n                  <div class=\"text-body\">\n                    &#169;\n                    ";
_out += "<!--rv:t:15-->";
_out += escape(__rv_u((new Date().getFullYear())));
_out += "<!--/rv:t:15-->";
_out += "\n                    , made with ❤️ by <a href=\"https://rawnode.org\" target=\"_blank\" class=\"footer-link\">RawNode LLC</a>\n                  </div>\n                  \n                </div>\n              </div>\n            </footer>\n            <!-- / Footer -->\n\n            <div class=\"content-backdrop fade\"></div>\n          </div>\n          <!-- Content wrapper -->\n        </div>\n        <!-- / Layout page -->\n      </div>\n\n      <!-- Overlay -->\n      <div class=\"layout-overlay layout-menu-toggle\"></div>\n\n      <!-- Drag Target Area To SlideIn Menu On Small Screens -->\n      <div class=\"drag-target\"></div>\n    </div>\n    <!-- / Layout wrapper -->\n\n    <!-- Core JS -->\n    <!-- build:js assets/vendor/js/theme.js  -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jquery/jquery.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/popper/popper.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/bootstrap.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/pickr/pickr.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/hammer/hammer.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/i18n/i18n.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/menu.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <!-- endbuild -->\n\n    <!-- Vendors JS -->\n    ";
_out += data.$sys.yield('vendorscript');
_out += "\n    ";
_out += data.$sys.stack('vendorscript');
_out += "\n    <!-- Main JS -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/main.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/sidebar-active.js'))));
_out += "\"";
_out += " type=\"module\" data-rn-core></script>\n\n    <script type=\"application/json\" id=\"rn-runtime-config\">\n      {\n        \"app\": {\n          \"name\": \"Mama Africa VIP\",\n          \"shell\": \"vuexy.vertical.dark\",\n          \"env\": \"development\"\n        },\n        \"sdspa\": {\n          \"enabled\": true,\n          \"target\": \"#app\",\n          \"layoutTarget\": \"#rn-layout\",\n          \"morph\": true,\n          \"preserveScroll\": true,\n          \"titleStrategy\": \"server\",\n          \"fallbackReload\": true,\n          \"debug\": false,\n          \"head\": {\n            \"enabled\": true,\n            \"attr\": \"data-rn-head\",\n            \"manageAttr\": \"data-rn-spa-head\",\n            \"allowInlineScripts\": false\n          },\n          \"navigation\": {\n            \"sameOrigin\": true,\n            \"interceptLinks\": true,\n            \"interceptForms\": true,\n            \"timeoutMs\": 30000,\n            \"allowedPrefixes\": [\"/\"],\n            \"deny\": [\"/admin/impersonate\", \"/logout\"]\n          },\n          \"history\": {\n            \"enabled\": true,\n            \"restoreOnPop\": true\n          },\n          \"scroll\": {\n            \"restore\": true,\n            \"topOnNavigate\": true\n          },\n          \"assets\": {\n            \"enabled\": true,\n            \"autoStyles\": true,\n            \"autoScripts\": true,\n            \"waitForStyles\": false,\n            \"reloadScripts\": true,\n            \"instantDomReady\": true,\n            \"failFast\": false,\n            \"replayEvents\": [\"rawnode:page:load\", \"rawnode:sdspa:page:load\"]\n          },\n          \"client\": {\n            \"autoStart\": true\n          }\n        },\n        \"live\": {\n          \"path\": \"/ws\",\n          \"authMode\": \"cookie\",\n          \"debug\": false,\n          \"spa\": {\n            \"enabled\": false\n          },\n          \"protocol\": {\n            \"version\": 2,\n            \"envelope\": false\n          },\n          \"diagnostics\": {\n            \"enabled\": true,\n            \"maxEvents\": 256,\n            \"emitPerformanceMarks\": false\n          }\n        },\n        \"vuexy\": {\n          \"activeMenuSelector\": \"#layout-menu .menu-link[href]\",\n          \"appTarget\": \"#app\",\n          \"progressTarget\": \"#rn-sdspa-progress\",\n          \"announcerTarget\": \"#rn-sdspa-announcer\"\n        }\n      }\n    </script>\n    <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-vuexy-sdspa.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-sdspa.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-reactive.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/live.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script type=\"module\"";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/reactive/isomorphic/client/boot.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    ";
_out += data.$sys.stack('scripts');
_out += "\n\n    <!-- Page JS -->\n    ";
_out += data.$sys.yield('pagescript');
_out += "\n    ";
_out += data.$sys.stack('pagescript');
_out += "\n  </body>\n</html>\n";
return _out;
}
