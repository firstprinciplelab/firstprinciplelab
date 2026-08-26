'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-ecommerce-category-list",
  "file": "app-ecommerce-category-list.rnv",
  "hash": "8d4614c8e7d3421ad8443a2fd1acb71017ce207e7567cd223316df3715f6e368",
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
_out += "\n Category List\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/typography.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/katex.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/editor.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/app-ecommerce.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"app-ecommerce-category\"\n  id=\"category-list-page\"\n  data-categories-url=\"/admin/categories/datatable\"\n  data-store-url=\"/admin/categories\"\n  data-show-url=\"/admin/categories/:id\"\n  data-update-url=\"/admin/categories/:id\"\n  data-status-url=\"/admin/categories/:id/status\"\n  data-delete-url=\"/admin/categories/:id\"\n  data-upload-url=\"/admin/categories/media\"\n>\n  <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n      <h4 class=\"mb-1\">Categories</h4>\n      <p class=\"mb-0\">Manage product categories, stock grouping, and category revenue.</p>\n    </div>\n    <div class=\"d-flex gap-3\">\n      <a href=\"/app-ecommerce-product-list\" class=\"btn btn-label-secondary\">\n        <i class=\"icon-base ti tabler-package me-1\"></i> Products\n      </a>\n      <a href=\"/app-sales-create\" class=\"btn btn-success\">\n        <i class=\"icon-base ti tabler-cash-register me-1\"></i> Sell / Place Order\n      </a>\n    </div>\n  </div>\n\n  <div id=\"category-list-alert\"></div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card\">\n        <div class=\"card-body d-flex align-items-center gap-4\">\n          <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-primary\"><i class=\"icon-base ti tabler-category icon-28px\"></i></span></div>\n          <div>\n            <p class=\"mb-0 text-muted\">Total Categories</p>\n            <h5 class=\"mb-0\" id=\"category-summary-total\">0</h5>\n          </div>\n        </div>\n      </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card\">\n        <div class=\"card-body d-flex align-items-center gap-4\">\n          <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-success\"><i class=\"icon-base ti tabler-check icon-28px\"></i></span></div>\n          <div>\n            <p class=\"mb-0 text-muted\">Published</p>\n            <h5 class=\"mb-0\" id=\"category-summary-active\">0</h5>\n          </div>\n        </div>\n      </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card\">\n        <div class=\"card-body d-flex align-items-center gap-4\">\n          <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-info\"><i class=\"icon-base ti tabler-box icon-28px\"></i></span></div>\n          <div>\n            <p class=\"mb-0 text-muted\">Products</p>\n            <h5 class=\"mb-0\" id=\"category-summary-products\">0</h5>\n          </div>\n        </div>\n      </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card\">\n        <div class=\"card-body d-flex align-items-center gap-4\">\n          <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-warning\"><i class=\"icon-base ti tabler-cash icon-28px\"></i></span></div>\n          <div>\n            <p class=\"mb-0 text-muted\">Revenue</p>\n             ";
if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), 'admin|super-admin')) {
_out += "\n              <h5 class=\"mb-0\" id=\"category-summary-revenue\">RWF 0</h5>\n             ";
} else {
_out += "\n              <h5 class=\"mb-0\" id=\"category-summary-revenues\" disabled>RWF ******</h5>\n             ";
}
_out += "\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"card\">\n    <div class=\"card-datatable\">\n      <table class=\"datatables-category-list table\">\n        <thead>\n          <tr>\n            <th></th>\n            <th></th>\n            <th>Categories</th>\n            <th class=\"text-nowrap text-sm-end\">Total Products &nbsp;</th>\n            <th class=\"text-nowrap text-sm-end\">Total Revenue</th>\n            <th>Status</th>\n            <th class=\"text-lg-center\" style=\"min-width: 190px;\">Actions</th>\n          </tr>\n        </thead>\n      </table>\n    </div>\n  </div>\n\n  <div\n    class=\"offcanvas offcanvas-end\"\n    tabindex=\"-1\"\n    id=\"offcanvasEcommerceCategoryList\"\n    aria-labelledby=\"offcanvasEcommerceCategoryListLabel\"\n  >\n    <div class=\"offcanvas-header py-6\">\n      <h5 id=\"offcanvasEcommerceCategoryListLabel\" class=\"offcanvas-title\">Add Category</h5>\n      <button type=\"button\" class=\"btn-close text-reset\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n    </div>\n\n    <div class=\"offcanvas-body border-top\">\n      \n      <form\n  class=\"pt-0\"\n  id=\"eCommerceCategoryListForm\"\n  action=\"/admin/categories\"\n  method=\"POST\"\n  novalidate\n  onsubmit=\"return false;\"\n>\n        <div id=\"category-form-alert\" class=\"mb-4\"></div>\n        <input type=\"hidden\" id=\"ecommerce-category-id\" name=\"id\" value=\"\" />\n        <input type=\"hidden\" id=\"ecommerce-category-image-url\" name=\"image\" value=\"\" />\n\n        <div class=\"mb-6 form-control-validation\">\n          <label class=\"form-label\" for=\"ecommerce-category-title\">Title</label>\n          <input\n            type=\"text\"\n            class=\"form-control\"\n            id=\"ecommerce-category-title\"\n            placeholder=\"Enter category title\"\n            name=\"categoryTitle\"\n            aria-label=\"category title\"\n          />\n        </div>\n\n        <div class=\"mb-6 form-control-validation\">\n          <label class=\"form-label\" for=\"ecommerce-category-slug\">Slug</label>\n          <input\n            type=\"text\"\n            id=\"ecommerce-category-slug\"\n            class=\"form-control\"\n            placeholder=\"category-slug\"\n            aria-label=\"slug\"\n            name=\"slug\"\n          />\n        </div>\n\n        <div class=\"mb-6\">\n          <label class=\"form-label\" for=\"ecommerce-category-image\">Attachment</label>\n          <input class=\"form-control\" type=\"file\" id=\"ecommerce-category-image\" accept=\".jpg,.jpeg,.png,.gif,.webp\" />\n          <small class=\"text-muted\">Optional. JPG, PNG, GIF, or WEBP up to 5MB.</small>\n        </div>\n\n        <div class=\"mb-6 ecommerce-select2-dropdown\">\n          <label class=\"form-label\" for=\"ecommerce-category-parent-category\">Parent category</label>\n          <select\n            id=\"ecommerce-category-parent-category\"\n            name=\"parent_category_id\"\n            class=\"select2 form-select\"\n            data-placeholder=\"Select parent category\"\n          >\n            <option value=\"\">No parent category</option>\n          </select>\n        </div>\n\n        <div class=\"mb-6\">\n          <label class=\"form-label\">Description</label>\n          <div class=\"form-control p-0 py-1\">\n            <div class=\"comment-editor border-0\" id=\"ecommerce-category-description\"></div>\n            <div class=\"comment-toolbar border-0 rounded\">\n              <div class=\"d-flex justify-content-end\">\n                <span class=\"ql-formats me-0\">\n                  <button type=\"button\" class=\"ql-bold\"></button>\n                  <button type=\"button\" class=\"ql-italic\"></button>\n                  <button type=\"button\" class=\"ql-underline\"></button>\n                  <button type=\"button\" class=\"ql-list\" value=\"ordered\"></button>\n                  <button type=\"button\" class=\"ql-list\" value=\"bullet\"></button>\n                  <button type=\"button\" class=\"ql-link\"></button>\n                  <button type=\"button\" class=\"ql-image\"></button>\n                </span>\n              </div>\n            </div>\n          </div>\n        </div>\n\n        <div class=\"mb-6 ecommerce-select2-dropdown\">\n          <label class=\"form-label\" for=\"ecommerce-category-status\">Select category status</label>\n          <select\n            id=\"ecommerce-category-status\"\n            name=\"status\"\n            class=\"select2 form-select\"\n            data-placeholder=\"Select category status\"\n          >\n            <option value=\"active\">Published</option>\n            <option value=\"scheduled\">Scheduled</option>\n            <option value=\"inactive\">Inactive</option>\n          </select>\n        </div>\n\n        <div class=\"mb-6\">\n          <button type=\"submit\" id=\"btn-save-category\" class=\"btn btn-primary me-sm-3 me-1 data-submit\">Save Category</button>\n          <button type=\"reset\" class=\"btn btn-label-danger\" data-bs-dismiss=\"offcanvas\">Discard</button>\n        </div>\n      </form>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/popular.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/auto-focus.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/katex.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/quill.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <script>\n const user = ";
_out += data.$sys.json(data.user);
_out += ";\n</script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-ecommerce-category-list.js'))));
_out += "?v=rawnode-categories-4";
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
