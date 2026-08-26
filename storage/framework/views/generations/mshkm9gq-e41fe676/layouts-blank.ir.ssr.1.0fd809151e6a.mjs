'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "layouts-blank",
  "file": "layouts-blank.rnv",
  "hash": "0fd809151e6ae0c1bda8eaf6886738ca23fb543887e5db8d4d4fe7273524c53d",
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
_out += "<!doctype html>\n\n<html\n  lang=\"en\"\n  class=\" layout-wide \"\n  dir=\"ltr\"\n  data-skin=\"default\"\n  data-bs-theme=\"light\"\n  data-assets-path=\"../../assets/\"\n  data-template=\"vertical-menu-template\">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, user-scalable=no, minimum-scale=1.0, maximum-scale=1.0\" />\n    <meta name=\"robots\" content=\"noindex, nofollow\" />\n    <title>Demo: Blank layout - Layouts | Vuexy - Bootstrap Dashboard PRO</title>\n\n    <meta name=\"description\" content=\"\" />\n\n    <!-- Favicon -->\n    <link rel=\"icon\" type=\"image/x-icon\" href=\"../../assets/img/favicon/favicon.ico\" />\n\n    <!-- Fonts -->\n    <link rel=\"preconnect\" href=\"https://fonts.googleapis.com\" />\n    <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin />\n    <link\n      href=\"https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700&ampdisplay=swap\"\n      rel=\"stylesheet\" />\n\n    <link rel=\"stylesheet\" href=\"../../assets/vendor/fonts/iconify-icons.css\" />\n\n    <script src=\"../../assets/vendor/libs/@algolia/autocomplete-js.js\"></script>\n\n    <!-- Core CSS -->\n    <!-- build:css assets/vendor/css/theme.css  -->\n\n    <link rel=\"stylesheet\" href=\"../../assets/vendor/libs/node-waves/node-waves.css\" />\n\n    <link rel=\"stylesheet\" href=\"../../assets/vendor/libs/pickr/pickr-themes.css\" />\n\n    <link rel=\"stylesheet\" href=\"../../assets/vendor/css/core.css\" />\n    <link rel=\"stylesheet\" href=\"../../assets/css/demo.css\" />\n\n    <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\" href=\"../../assets/vendor/libs/perfect-scrollbar/perfect-scrollbar.css\" />\n\n    <!-- endbuild -->\n\n    <!-- Page CSS -->\n\n    <!-- Helpers -->\n    <script src=\"../../assets/vendor/js/helpers.js\"></script>\n    <!--! Template customizer & Theme config files MUST be included after core stylesheets and helpers.js in the <head> section -->\n\n    <!--? Template customizer: To hide customizer set displayCustomizer value false in config.js.  -->\n    <script src=\"../../assets/vendor/js/template-customizer.js\"></script>\n\n    <!--? Config:  Mandatory theme config file contain global vars & default theme options, Set your preferred theme option in this file.  -->\n\n    <script src=\"../../assets/js/config.js\"></script>\n  </head>\n\n  <body>\n    <!-- Content -->\n\n    <h4 class=\"p-6\">Blank Page</h4>\n\n    <!-- / Content -->\n\n    <!-- Core JS -->\n    <!-- build:js assets/vendor/js/theme.js  -->\n\n    <script src=\"../../assets/vendor/libs/jquery/jquery.js\"></script>\n\n    <script src=\"../../assets/vendor/libs/popper/popper.js\"></script>\n    <script src=\"../../assets/vendor/js/bootstrap.js\"></script>\n    <script src=\"../../assets/vendor/libs/node-waves/node-waves.js\"></script>\n\n    <script src=\"../../assets/vendor/libs/pickr/pickr.js\"></script>\n\n    <script src=\"../../assets/vendor/libs/perfect-scrollbar/perfect-scrollbar.js\"></script>\n\n    <script src=\"../../assets/vendor/libs/hammer/hammer.js\"></script>\n\n    <script src=\"../../assets/vendor/libs/i18n/i18n.js\"></script>\n\n    <script src=\"../../assets/vendor/js/menu.js\"></script>\n\n    <!-- endbuild -->\n\n    <!-- Vendors JS -->\n\n    <!-- Main JS -->\n\n    <script src=\"../../assets/js/main.js\"></script>\n\n    <!-- Page JS -->\n  </body>\n</html>\n";
return _out;
}
