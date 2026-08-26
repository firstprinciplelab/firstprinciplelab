'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "auth-forgot-password-cover copy",
  "file": "auth-forgot-password-cover copy.rnv",
  "hash": "04117929eeae2d22178946c993b13767606c59a22137f240bb2ef27a38e7761e",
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
_out += "<!doctype html>\n\n<html\n  lang=\"en\"\n  class=\" layout-wide  customizer-hide\"\n  dir=\"ltr\"\n  data-skin=\"default\"\n  data-bs-theme=\"light\"\n  data-assets-path=\"../../assets/\"\n  data-template=\"vertical-menu-template\">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0\" />\n    <meta name=\"robots\" content=\"noindex, nofollow\" />\n    <title>Demo: Forgot Password Cover - Pages | Mama Africa VIP Bar & Resto</title>\n\n    <meta name=\"description\" content=\"\" />\n\n    <!-- Favicon -->\n    <link rel=\"icon\" type=\"image/x-icon\"";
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
_out += "></script>\n  </head>\n\n  <body>\n    <!-- Content -->\n\n    <div class=\"authentication-wrapper authentication-cover\">\n      <!-- Logo -->\n      <a href=\"index.html\" class=\"app-brand auth-cover-brand\">\n        <span class=\"app-brand-logo demo\">\n          <span class=\"text-primary\">\n            <svg width=\"32\" height=\"22\" viewBox=\"0 0 32 22\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n              <path\n                fill-rule=\"evenodd\"\n                clip-rule=\"evenodd\"\n                d=\"M0.00172773 0V6.85398C0.00172773 6.85398 -0.133178 9.01207 1.98092 10.8388L13.6912 21.9964L19.7809 21.9181L18.8042 9.88248L16.4951 7.17289L9.23799 0H0.00172773Z\"\n                fill=\"currentColor\" />\n              <path\n                opacity=\"0.06\"\n                fill-rule=\"evenodd\"\n                clip-rule=\"evenodd\"\n                d=\"M7.69824 16.4364L12.5199 3.23696L16.5541 7.25596L7.69824 16.4364Z\"\n                fill=\"#161616\" />\n              <path\n                opacity=\"0.06\"\n                fill-rule=\"evenodd\"\n                clip-rule=\"evenodd\"\n                d=\"M8.07751 15.9175L13.9419 4.63989L16.5849 7.28475L8.07751 15.9175Z\"\n                fill=\"#161616\" />\n              <path\n                fill-rule=\"evenodd\"\n                clip-rule=\"evenodd\"\n                d=\"M7.77295 16.3566L23.6563 0H32V6.88383C32 6.88383 31.8262 9.17836 30.6591 10.4057L19.7824 22H13.6938L7.77295 16.3566Z\"\n                fill=\"currentColor\" />\n            </svg>\n          </span>\n        </span>\n        <span class=\"app-brand-text demo text-heading fw-bold\">Vuexy</span>\n      </a>\n      <!-- /Logo -->\n      <div class=\"authentication-inner row m-0\">\n        <!-- /Left Text -->\n        <div class=\"d-none d-xl-flex col-xl-8 p-0\">\n          <div class=\"auth-cover-bg d-flex justify-content-center align-items-center\">\n            <img";
_out += "\n              src=\"";
_out += escape(__rv_u((data.asset('img/illustrations/auth-forgot-password-illustration-light.png'))));
_out += "\"";
_out += "\n              alt=\"auth-forgot-password-cover\"\n              class=\"my-5 auth-illustration d-lg-block d-none\"\n              data-app-light-img=\"illustrations/auth-forgot-password-illustration-light.png')}}\"\n              data-app-dark-img=\"illustrations/auth-forgot-password-illustration-dark.png')}}\" />\n            <img";
_out += "\n              src=\"";
_out += escape(__rv_u((data.asset('img/illustrations/bg-shape-image-light.png'))));
_out += "\"";
_out += "\n              alt=\"auth-forgot-password-cover\"\n              class=\"platform-bg\"\n              data-app-light-img=\"illustrations/bg-shape-image-light.png')}}\"\n              data-app-dark-img=\"illustrations/bg-shape-image-dark.png')}}\" />\n          </div>\n        </div>\n        <!-- /Left Text -->\n\n        <!-- Forgot Password -->\n        <div class=\"d-flex col-12 col-xl-4 align-items-center authentication-bg p-sm-12 p-6\">\n          <div class=\"w-px-400 mx-auto mt-12 mt-5\">\n            <h4 class=\"mb-1\">Forgot Password? 🔒</h4>\n            <p class=\"mb-6\">Enter your email and we'll send you instructions to reset your password</p>\n            <form id=\"formAuthentication\" class=\"mb-6\" action=\"auth-reset-password-cover.html\" method=\"GET\">\n              <div class=\"mb-6 form-control-validation\">\n                <label for=\"email\" class=\"form-label\">Email</label>\n                <input\n                  type=\"text\"\n                  class=\"form-control\"\n                  id=\"email\"\n                  name=\"email\"\n                  placeholder=\"Enter your email\"\n                  autofocus />\n              </div>\n              <button class=\"btn btn-primary d-grid w-100\">Send Reset Link</button>\n            </form>\n            <div class=\"text-center\">\n              <a href=\"auth-login-cover.html\" class=\"d-flex justify-content-center\">\n                <i class=\"icon-base ti tabler-chevron-left scaleX-n1-rtl me-1_5\"></i>\n                Back to login\n              </a>\n            </div>\n          </div>\n        </div>\n        <!-- /Forgot Password -->\n      </div>\n    </div>\n\n    <!-- / Content -->\n\n    <!-- Core JS -->\n    <!-- build:js assets/vendor/js/theme.js  -->\n\n    <script";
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
_out += escape(__rv_u((data.asset('js/pages-auth.js' ))));
_out += "\"";
_out += "></script>\n  </body>\n</html>\n";
return _out;
}
