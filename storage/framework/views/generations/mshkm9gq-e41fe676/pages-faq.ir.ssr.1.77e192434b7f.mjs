'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "pages-faq",
  "file": "pages-faq.rnv",
  "hash": "77e192434b7fa2b12804aa33fe05c5d30fefc453424098cd1fc8efbe74232864",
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
data.$sys.startSection('title', 'Kanban | Mama Africa VIP', _out.length);
_out += "\n FAQ\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/page-faq.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"container-xxl flex-grow-1 container-p-y\"\n  id=\"faq-page\"\n  data-faqs-url=\"/admin/faqs\"\n>\n  <div class=\"faq-header d-flex flex-column justify-content-center align-items-center h-px-300 position-relative\">\n    <img";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('assets/img/pages/header.png'))));
_out += "\"";
_out += "\n      class=\"scaleX-n1-rtl faq-banner-img z-n1 rounded\"\n      alt=\"background image\"\n    />\n    <div class=\"d-flex align-items-center gap-2 mb-2\">\n      <h4 class=\"text-center mb-0\">Hello, how can we help?</h4>\n      <span id=\"faq-source-badge\" class=\"badge bg-label-secondary\">Loading</span>\n    </div>\n    <p class=\"text-center mb-0 px-4\">Search help articles or choose a category to quickly find the answer you need.</p>\n    <div class=\"input-wrapper mt-4 input-group input-group-merge\">\n      <span class=\"input-group-text\" id=\"faq-search-addon\"><i class=\"icon-base ti tabler-search icon-xs\"></i></span>\n      <input\n        type=\"text\"\n        class=\"form-control\"\n        id=\"faq-search-input\"\n        placeholder=\"Search articles...\"\n        aria-label=\"Search articles\"\n        aria-describedby=\"faq-search-addon\"\n        autocomplete=\"off\"\n      />\n    </div>\n    <small id=\"faq-result-count\" class=\"text-muted mt-3\">Loading answers...</small>\n  </div>\n\n  <div class=\"row mt-6\">\n    <div class=\"col-lg-3 col-md-4 col-12 mb-md-0 mb-4\">\n      <div class=\"d-flex justify-content-between flex-column nav-align-left mb-2 mb-md-0\">\n        <ul class=\"nav nav-pills flex-column gap-1\" id=\"faq-category-nav\" role=\"tablist\">\n          <li class=\"nav-item\">\n            <button class=\"nav-link active\" type=\"button\">\n              <i class=\"icon-base ti tabler-loader-2 icon-sm faq-nav-icon me-1_5\"></i>\n              <span class=\"align-middle\">Loading...</span>\n            </button>\n          </li>\n        </ul>\n\n        <div class=\"d-none d-md-block\">\n          <div class=\"mt-4\">\n            <img";
_out += "\n              src=\"";
_out += escape(__rv_u((data.asset('assets/img/illustrations/girl-sitting-with-laptop.png'))));
_out += "\"";
_out += "\n              class=\"img-fluid\"\n              width=\"270\"\n              alt=\"FAQ Image\"\n            />\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-lg-9 col-md-8 col-12\">\n      <div id=\"faq-empty-state\" class=\"alert alert-warning d-none\" role=\"alert\">\n        No FAQ answers matched your search. Try a different keyword.\n      </div>\n      <div class=\"tab-content p-0\" id=\"faq-category-content\">\n        <div class=\"card\">\n          <div class=\"card-body text-center py-6\">Loading FAQs...</div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row my-6\">\n    <div class=\"col-12 text-center my-6\">\n      <div class=\"badge bg-label-primary\">Question?</div>\n      <h4 class=\"my-2\">You still have a question?</h4>\n      <p class=\"mb-0\">If you cannot find the answer in our FAQ, contact the manager or system administrator.</p>\n    </div>\n  </div>\n  <div class=\"row justify-content-center gap-md-0 gap-6\">\n    <div class=\"col-md-6\">\n      <div class=\"py-6 rounded bg-faq-section text-center\">\n        <span class=\"badge bg-label-primary p-2\">\n          <i class=\"icon-base ti tabler-phone icon-26px mx-50 mt-50\"></i>\n        </span>\n        <h5 class=\"mt-4 mb-1\"><a class=\"text-heading\" href=\"tel:+250000000000\">+250 000 000 000</a></h5>\n        <p class=\"mb-0\">Manager / support contact</p>\n      </div>\n    </div>\n    <div class=\"col-md-6\">\n      <div class=\"py-6 rounded bg-faq-section text-center\">\n        <span class=\"badge bg-label-primary p-2\">\n          <i class=\"icon-base ti tabler-mail icon-26px mx-50 mt-50\"></i>\n        </span>\n        <h5 class=\"mt-4 mb-1\"><a class=\"text-heading\" href=\"mailto:support@rawnodejs.com\">support";
_out += "@rawnodejs";
_out += ".com</a></h5>\n        <p class=\"mb-0\">Best way to get a quick answer</p>\n      </div>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n   <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/pages-faq.js'))));
_out += "?v=rawnode-faq-1";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildscript', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
