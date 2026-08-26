'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "auth-login-cover",
  "file": "auth-login-cover.rnv",
  "hash": "313b06aa40a171ad8045ec191eaa10748b7cc3e36f467de7d3309a50a4a554af",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "partials.logos.sidebar-nav"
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
_out += "<!doctype html>\n\n<html\n  lang=\"en\"\n  class=\" layout-wide  customizer-hide\"\n  dir=\"ltr\"\n  data-skin=\"default\"\n  data-bs-theme=\"light\"\n  data-assets-path=\"../../assets/\"\n  data-template=\"vertical-menu-template\">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0\" />\n    <meta name=\"robots\" content=\"noindex, nofollow\" />\n    <title>Login | Mama Africa VIP</title>\n\n    <meta name=\"description\" content=\"\" />\n\n    <!-- Favicon -->\n    <link rel=\"icon\" type=\"image/x-icon\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('img/favicon/favicon.ico' ))));
_out += "\"";
_out += " />\n\n    <!-- Fonts -->\n    <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\" />\n    <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin />\n    <link\n      href=\"https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700&ampdisplay=swap\"\n      rel=\"stylesheet\" />\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/fonts/iconify-icons.css' ))));
_out += "\"";
_out += " />\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@algolia/autocomplete-js.js' ))));
_out += "\"";
_out += "></script>\n\n    <!-- Core CSS -->\n    <!-- build:css assets/vendor/css/theme.css  -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.css' ))));
_out += "\"";
_out += " />\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/pickr/pickr-themes.css' ))));
_out += "\"";
_out += " />\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/core.css' ))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('css/demo.css' ))));
_out += "\"";
_out += " />\n\n    <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css' ))));
_out += "\"";
_out += " />\n\n    <!-- endbuild -->\n\n    <!-- Vendor -->\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css' ))));
_out += "\"";
_out += " />\n\n    <!-- Page CSS -->\n    <!-- Page -->\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/page-auth.css' ))));
_out += "\"";
_out += " />\n\n    <!-- Helpers -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/helpers.js' ))));
_out += "\"";
_out += "></script>\n    <!--! Template customizer & Theme config files MUST be included after core stylesheets and helpers.js in the <head> section -->\n\n    <!--? Template customizer: To hide customizer set displayCustomizer value false in config.js.  -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/template-customizer.js' ))));
_out += "\"";
_out += "></script>\n\n    <!--? Config:  Mandatory theme config file contain global vars & default theme options, Set your preferred theme option in this file.  -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/config.js' ))));
_out += "\"";
_out += "></script>\n  </head>\n\n  <body>\n    <!-- Content -->\n\n    <div class=\"authentication-wrapper authentication-cover\">\n      <!-- Logo -->\n      <a href=\"/\" class=\"app-brand auth-cover-brand\">\n        <span class=\"app-brand-logo demo\">\n          <span class=\"text-primary\">\n            ";
_out += await data.$sys.include('partials.logos.sidebar-nav');
_out += "\n          </span>\n        </span>\n        <span class=\"app-brand-text demo text-heading fw-bold\">Mama Africa VIP</span>\n      </a>\n      <!-- /Logo -->\n      <div class=\"authentication-inner row m-0\">\n        <!-- /Left Text -->\n        <div class=\"d-none d-xl-flex col-xl-8 p-0\">\n          <div class=\"auth-cover-bg d-flex justify-content-center align-items-center\">\n            <img";
_out += "\n              src=\"";
_out += escape(__rv_u((data.asset('img/illustrations/auth-login-illustration-light.png'))));
_out += "\"";
_out += "\n              alt=\"auth-login-cover\"\n              class=\"my-5 auth-illustration\"\n              data-app-light-img=\"illustrations/auth-login-illustration-light.png\"\n              data-app-dark-img=\"illustrations/auth-login-illustration-dark.png\" />\n            <img";
_out += "\n              src=\"";
_out += escape(__rv_u((data.asset('img/illustrations/bg-shape-image-light.png' ))));
_out += "\"";
_out += "\n              alt=\"auth-login-cover\"\n              class=\"platform-bg\"\n              data-app-light-img=\"illustrations/bg-shape-image-light.png\"\n              data-app-dark-img=\"illustrations/bg-shape-image-dark.png\" />\n          </div>\n        </div>\n        <!-- /Left Text -->\n\n        <!-- Login -->\n        <div class=\"d-flex col-12 col-xl-4 align-items-center authentication-bg p-sm-12 p-6\">\n          <div class=\"w-px-400 mx-auto mt-12 pt-5\">\n            <h4 class=\"mb-1\">Welcome back! 👋</h4>\n            <p class=\"mb-6\">Please sign in to manage your account.</p>\n\n            <div id=\"auth-login-alert\"></div>\n\n            <form\n              id=\"formAuthentication\"\n              class=\"mb-6\"\n              action=\"/auth/login\"\n              method=\"POST\"\n              data-auth-mode=\"login\"\n              data-login-url=\"/auth/login\"\n              data-redirect-url=\"/app-ecommerce-dashboard\"\n              data-alert-target=\"#auth-login-alert\">\n              <div class=\"mb-6 form-control-validation\">\n                <label for=\"email\" class=\"form-label\">Email or Username</label>\n                <input\n                  type=\"text\"\n                  class=\"form-control\"\n                  id=\"email\"\n                  name=\"login\"\n                  placeholder=\"Enter your email or username\"\n                  autofocus />\n              </div>\n              <div class=\"mb-6 form-password-toggle form-control-validation\">\n                <label class=\"form-label\" for=\"password\">Password</label>\n                <div class=\"input-group input-group-merge\">\n                  <input\n                    type=\"password\"\n                    id=\"password\"\n                    class=\"form-control\"\n                    name=\"password\"\n                    placeholder=\"&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;\"\n                    aria-describedby=\"password\" />\n                  <span class=\"input-group-text cursor-pointer\"><i class=\"icon-base ti tabler-eye-off\"></i></span>\n                </div>\n              </div>\n              <div class=\"my-8\">\n                <div class=\"d-flex justify-content-between\">\n                  <div class=\"form-check mb-0 ms-2\">\n                    <input class=\"form-check-input\" type=\"checkbox\" id=\"remember-me\" name=\"remember\" value=\"1\" />\n                    <label class=\"form-check-label\" for=\"remember-me\"> Remember Me </label>\n                  </div>\n                  <a href=\"/auth-forgot-password-cover\">\n                    <p class=\"mb-0\">Forgot Password?</p>\n                  </a>\n                </div>\n              </div>\n              <button type=\"submit\" class=\"btn btn-primary d-grid w-100\">Sign in</button>\n            </form>\n\n            <p class=\"text-center\">\n              <span>New on our platform?</span>\n              <a href=\"/auth-register-cover\">\n                <span>Create an account</span>\n              </a>\n            </p>\n\n            <div class=\"divider my-6\">\n              <div class=\"divider-text\">or</div>\n            </div>\n\n            <div class=\"d-flex justify-content-center\">\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-facebook me-1_5\">\n                <i class=\"icon-base ti tabler-brand-facebook-filled icon-20px\"></i>\n              </a>\n\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-twitter me-1_5\">\n                <i class=\"icon-base ti tabler-brand-twitter-filled icon-20px\"></i>\n              </a>\n\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-github me-1_5\">\n                <i class=\"icon-base ti tabler-brand-github-filled icon-20px\"></i>\n              </a>\n\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-google-plus\">\n                <i class=\"icon-base ti tabler-brand-google-filled icon-20px\"></i>\n              </a>\n            </div>\n          </div>\n        </div>\n        <!-- /Login -->\n      </div>\n    </div>\n\n    <!-- / Content -->\n\n    <!-- Core JS -->\n    <!-- build:js assets/vendor/js/theme.js  -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jquery/jquery.js' ))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/popper/popper.js' ))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/bootstrap.js' ))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.js' ))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/pickr/pickr.js' ))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.js' ))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/hammer/hammer.js' ))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/i18n/i18n.js' ))));
_out += "\"";
_out += "></script>\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/menu.js' ))));
_out += "\"";
_out += "></script>\n\n    <!-- endbuild -->\n\n    <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/popular.js' ))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/bootstrap5.js' ))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/auto-focus.js' ))));
_out += "\"";
_out += "></script>\n\n    <!-- Main JS -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/main.js' ))));
_out += "\"";
_out += "></script>\n\n    <!-- Page JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/pages-auth.js?v=auth-login-1' ))));
_out += "\"";
_out += "></script>\n  </body>\n</html>\n";
return _out;
}
