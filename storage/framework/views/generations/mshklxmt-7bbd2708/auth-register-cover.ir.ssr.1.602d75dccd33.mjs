'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "auth-register-cover",
  "file": "auth-register-cover.rnv",
  "hash": "602d75dccd33a80aed8ce982e354b25843838e5e9160d767a9969076809d137a",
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
_out += "<!doctype html>\n\n<html\n  lang=\"en\"\n  class=\" layout-wide  customizer-hide\"\n  dir=\"ltr\"\n  data-skin=\"default\"\n  data-bs-theme=\"light\"\n  data-assets-path=\"../../assets/\"\n  data-template=\"vertical-menu-template\">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0\" />\n    <meta name=\"robots\" content=\"noindex, nofollow\" />\n    <title>Create Account | Mama Africa VIP</title>\n\n    <meta name=\"description\" content=\"\" />\n\n    <!-- Favicon -->\n    <link rel=\"icon\" type=\"image/x-icon\"";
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
_out += " />\n\n    <!-- endbuild -->\n\n    <!-- Vendor -->\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " />\n\n    <!-- Page CSS -->\n    <!-- Page -->\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/page-auth.css'))));
_out += "\"";
_out += " />\n\n    <!-- Helpers -->\n    <script";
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
_out += "></script>\n  </head>\n\n  <body>\n    <!-- Content -->\n\n    <div class=\"authentication-wrapper authentication-cover\">\n      <!-- Logo -->\n      <a href=\"/\" class=\"app-brand auth-cover-brand\">\n        <span class=\"app-brand-logo demo\">\n          <span class=\"text-primary\">\n            ";
_out += await data.$sys.include('partials.logos.sidebar-nav');
_out += "\n          </span>\n        </span>\n        <span class=\"app-brand-text demo text-heading fw-bold\">Mama Africa VIP</span>\n      </a>\n      <!-- /Logo -->\n      <div class=\"authentication-inner row m-0\">\n        <!-- /Left Text -->\n        <div class=\"d-none d-xl-flex col-xl-8 p-0\">\n          <div class=\"auth-cover-bg d-flex justify-content-center align-items-center\">\n            <img";
_out += "\n              src=\"";
_out += escape(__rv_u((data.asset('img/illustrations/auth-register-illustration-light.png'))));
_out += "\"";
_out += "\n              alt=\"auth-register-cover\"\n              class=\"my-5 auth-illustration\"\n              data-app-light-img=\"illustrations/auth-register-illustration-light.png\"\n              data-app-dark-img=\"illustrations/auth-register-illustration-dark.png\" />\n            <img";
_out += "\n              src=\"";
_out += escape(__rv_u((data.asset('img/illustrations/bg-shape-image-light.png'))));
_out += "\"";
_out += "\n              alt=\"auth-register-cover\"\n              class=\"platform-bg\"\n              data-app-light-img=\"illustrations/bg-shape-image-light.png\"\n              data-app-dark-img=\"illustrations/bg-shape-image-dark.png\" />\n          </div>\n        </div>\n        <!-- /Left Text -->\n\n        <!-- Register -->\n        <div class=\"d-flex col-12 col-xl-4 align-items-center authentication-bg p-sm-12 p-6\">\n          <div class=\"w-px-400 mx-auto mt-12 pt-5\">\n            <h4 class=\"mb-1\">Create your account 🚀</h4>\n            <p class=\"mb-6\">Join Mama Africa VIP and verify your email to activate your account.</p>\n\n<form\n              id=\"formAuthentication\"\n              class=\"mb-6\"\n              action=\"/auth/register\"\n              method=\"POST\"\n              data-auth-mode=\"register\"\n              data-register-url=\"/auth/register\"\n              data-redirect-url=\"/auth-verify-email-cover\"\n              data-alert-target=\"#auth-register-alert\">\n              <div id=\"auth-register-alert\"></div>\n\n              <div class=\"row g-4 mb-4\">\n                <div class=\"col-sm-6 form-control-validation\">\n                  <label for=\"first_name\" class=\"form-label\">First name</label>\n                  <input\n                    type=\"text\"\n                    class=\"form-control\"\n                    id=\"first_name\"\n                    name=\"first_name\"\n                    placeholder=\"John\"\n                    autocomplete=\"given-name\"\n                    autofocus />\n                </div>\n                <div class=\"col-sm-6 form-control-validation\">\n                  <label for=\"last_name\" class=\"form-label\">Last name</label>\n                  <input\n                    type=\"text\"\n                    class=\"form-control\"\n                    id=\"last_name\"\n                    name=\"last_name\"\n                    placeholder=\"Doe\"\n                    autocomplete=\"family-name\" />\n                </div>\n              </div>\n\n              <div class=\"mb-4 form-control-validation\">\n                <label for=\"username\" class=\"form-label\">Username</label>\n                <input\n                  type=\"text\"\n                  class=\"form-control\"\n                  id=\"username\"\n                  name=\"username\"\n                  placeholder=\"johndoe\"\n                  autocomplete=\"username\" />\n              </div>\n\n              <div class=\"mb-4 form-control-validation\">\n                <label for=\"email\" class=\"form-label\">Email</label>\n                <input\n                  type=\"email\"\n                  class=\"form-control\"\n                  id=\"email\"\n                  name=\"email\"\n                  placeholder=\"john@example.com\"\n                  autocomplete=\"email\" />\n              </div>\n\n              <div class=\"mb-4 form-control-validation\">\n                <label for=\"phone\" class=\"form-label\">Phone number</label>\n                <input\n                  type=\"tel\"\n                  class=\"form-control numeral-mask\"\n                  id=\"phone\"\n                  name=\"phone\"\n                  placeholder=\"+1 555 123 4567\"\n                  autocomplete=\"tel\" />\n              </div>\n\n              <div class=\"mb-4 form-password-toggle form-control-validation\">\n                <label class=\"form-label\" for=\"password\">Password</label>\n                <div class=\"input-group input-group-merge\">\n                  <input\n                    type=\"password\"\n                    id=\"password\"\n                    class=\"form-control\"\n                    name=\"password\"\n                    placeholder=\"&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;\"\n                    autocomplete=\"new-password\"\n                    aria-describedby=\"password\" />\n                  <span class=\"input-group-text cursor-pointer\"><i class=\"icon-base ti tabler-eye-off\"></i></span>\n                </div>\n              </div>\n\n              <div class=\"mb-4 form-password-toggle form-control-validation\">\n                <label class=\"form-label\" for=\"password_confirmation\">Confirm password</label>\n                <div class=\"input-group input-group-merge\">\n                  <input\n                    type=\"password\"\n                    id=\"password_confirmation\"\n                    class=\"form-control\"\n                    name=\"password_confirmation\"\n                    placeholder=\"&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;&#xb7;\"\n                    autocomplete=\"new-password\"\n                    aria-describedby=\"password_confirmation\" />\n                  <span class=\"input-group-text cursor-pointer\"><i class=\"icon-base ti tabler-eye-off\"></i></span>\n                </div>\n              </div>\n\n              <div class=\"mb-6 mt-6\">\n                <div class=\"form-check mb-6 ms-2 form-control-validation\">\n                  <input class=\"form-check-input\" type=\"checkbox\" id=\"terms-conditions\" name=\"terms\" />\n                  <label class=\"form-check-label\" for=\"terms-conditions\">\n                    I agree to\n                    <a href=\"javascript:void(0);\">privacy policy & terms</a>\n                  </label>\n                </div>\n              </div>\n\n              <button type=\"submit\" class=\"btn btn-primary d-grid w-100\">Sign up</button>\n            </form>\n\n            <p class=\"text-center\">\n              <span>Already have an account?</span>\n              <a href=\"/auth-login-cover\">\n                <span>Sign in instead</span>\n              </a>\n            </p>\n\n            <div class=\"divider my-6\">\n              <div class=\"divider-text\">or</div>\n            </div>\n\n            <div class=\"d-flex justify-content-center\">\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-facebook me-1_5\">\n                <i class=\"icon-base ti tabler-brand-facebook-filled icon-20px\"></i>\n              </a>\n\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-twitter me-1_5\">\n                <i class=\"icon-base ti tabler-brand-twitter-filled icon-20px\"></i>\n              </a>\n\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-github me-1_5\">\n                <i class=\"icon-base ti tabler-brand-github-filled icon-20px\"></i>\n              </a>\n\n              <a href=\"javascript:;\" class=\"btn btn-icon rounded-circle btn-text-google-plus\">\n                <i class=\"icon-base ti tabler-brand-google-filled icon-20px\"></i>\n              </a>\n            </div>\n          </div>\n        </div>\n        <!-- /Register -->\n      </div>\n    </div>\n\n    <!-- / Content -->\n\n    <!-- Core JS -->\n    <!-- build:js assets/vendor/js/theme.js  -->\n\n    <script";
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
_out += "></script>\n\n    <!-- endbuild -->\n\n    <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/popular.js'))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/bootstrap5.js'))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/auto-focus.js'))));
_out += "\"";
_out += "></script>\n\n    <!-- Main JS -->\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/main.js'))));
_out += "\"";
_out += "></script>\n\n    <!-- Page JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/pages-auth.js'))));
_out += "\"";
_out += "></script>\n  </body>\n</html>\n";
return _out;
}
