'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-access-roles",
  "file": "app-access-roles.rnv",
  "hash": "e4640bf5e244e75236c1254c07f02c206f97e95d962e9ce257770559317b9cb0",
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
data.$sys.startSection('title', _out.length);
_out += "\nAccess Roles\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"container-xxl flex-grow-1 container-p-y\"\n  id=\"access-roles-page\"\n  data-roles-url=\"/admin/access/roles/datatable\"\n  data-users-url=\"/admin/access/roles/users\"\n  data-permissions-url=\"/admin/access/roles/permissions\"\n  data-store-url=\"/admin/access/roles\"\n  data-show-url=\"/admin/access/roles/:id\"\n  data-update-url=\"/admin/access/roles/:id\"\n  data-delete-url=\"/admin/access/roles/:id\"\n>\n  <div class=\"d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between mb-6 gap-3\">\n    <div>\n      <h4 class=\"mb-1\">Roles List</h4>\n      <p class=\"mb-0 text-body-secondary\">\n        Manage Mama Africa VIP access roles, assigned permissions, and employee/admin boundaries.\n      </p>\n    </div>\n    <button type=\"button\" class=\"btn btn-primary add-new-role\" data-role-add>\n      <i class=\"icon-base ti tabler-plus me-1\"></i> Add Role\n    </button>\n  </div>\n\n  <div id=\"access-role-alert\" class=\"mb-4\"></div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex align-items-center justify-content-between\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">Total Roles</p>\n              <h4 class=\"mb-0\" id=\"access-role-total\">0</h4>\n            </div>\n            <span class=\"avatar avatar-lg\"><span class=\"avatar-initial rounded bg-label-primary\"><i class=\"icon-base ti tabler-users-group icon-28px\"></i></span></span>\n          </div>\n        </div>\n      </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex align-items-center justify-content-between\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">System Roles</p>\n              <h4 class=\"mb-0\" id=\"access-role-system\">0</h4>\n            </div>\n            <span class=\"avatar avatar-lg\"><span class=\"avatar-initial rounded bg-label-danger\"><i class=\"icon-base ti tabler-shield-lock icon-28px\"></i></span></span>\n          </div>\n        </div>\n      </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex align-items-center justify-content-between\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">Assigned Users</p>\n              <h4 class=\"mb-0\" id=\"access-role-assigned-users\">0</h4>\n            </div>\n            <span class=\"avatar avatar-lg\"><span class=\"avatar-initial rounded bg-label-success\"><i class=\"icon-base ti tabler-user-check icon-28px\"></i></span></span>\n          </div>\n        </div>\n      </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\">\n        <div class=\"card-body\">\n          <div class=\"d-flex align-items-center justify-content-between\">\n            <div>\n              <p class=\"mb-1 text-body-secondary\">Permissions</p>\n              <h4 class=\"mb-0\" id=\"access-role-permissions\">0</h4>\n            </div>\n            <span class=\"avatar avatar-lg\"><span class=\"avatar-initial rounded bg-label-info\"><i class=\"icon-base ti tabler-key icon-28px\"></i></span></span>\n          </div>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"row g-6\" id=\"access-role-cards\">\n    <div class=\"col-12\">\n      <div class=\"card\"><div class=\"card-body text-center text-body-secondary py-5\">Loading roles…</div></div>\n    </div>\n  </div>\n\n  <div class=\"card mt-6\">\n    <div class=\"card-header d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2\">\n      <div>\n        <h5 class=\"card-title mb-1\">Users with roles</h5>\n        <p class=\"mb-0 text-body-secondary\">Review employee/admin role assignments.</p>\n      </div>\n      <a href=\"/app-user-list\" class=\"btn btn-label-primary btn-sm\">\n        <i class=\"icon-base ti tabler-users me-1\"></i> Manage Users\n      </a>\n    </div>\n    <div class=\"card-datatable table-responsive\">\n      <table class=\"datatables-users table border-top\">\n        <thead>\n          <tr>\n            <th>User</th>\n            <th>Roles</th>\n            <th>Phone</th>\n            <th>Status</th>\n          </tr>\n        </thead>\n        <tbody>\n          <tr><td colspan=\"4\" class=\"text-center py-5 text-body-secondary\">Loading users…</td></tr>\n        </tbody>\n      </table>\n    </div>\n  </div>\n\n  <div class=\"modal fade\" id=\"accessRoleModal\" tabindex=\"-1\" aria-hidden=\"true\">\n    <div class=\"modal-dialog modal-xl modal-simple modal-dialog-centered modal-add-new-role\">\n      <div class=\"modal-content\">\n        <div class=\"modal-body\">\n          <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n          <div class=\"text-center mb-6\">\n            <h4 class=\"role-title mb-2\" id=\"accessRoleModalTitle\">Add New Role</h4>\n            <p class=\"text-body-secondary mb-0\">Set role details and assign Access permissions.</p>\n          </div>\n\n          <div id=\"access-role-form-alert\" class=\"mb-4\"></div>\n\n          <form id=\"accessRoleForm\" class=\"row g-4\" action=\"/admin/access/roles\" method=\"POST\" data-no-sdspa data-rn-ajax onsubmit=\"return false;\" novalidate>\n            <input type=\"hidden\" id=\"access-role-id\" name=\"id\" value=\"\" />\n\n            <div class=\"col-md-6 form-control-validation\">\n              <label class=\"form-label\" for=\"access-role-name\">Role Name</label>\n              <input type=\"text\" id=\"access-role-name\" name=\"name\" class=\"form-control\" placeholder=\"staff, admin, manager\" />\n              <small class=\"text-body-secondary\">Role names are lowercase and hyphenated automatically.</small>\n            </div>\n\n            <div class=\"col-md-3\">\n              <label class=\"form-label\" for=\"access-role-guard\">Guard</label>\n              <input type=\"text\" id=\"access-role-guard\" name=\"guard\" class=\"form-control\" value=\"web\" />\n            </div>\n\n            <div class=\"col-md-3 d-flex align-items-end\">\n              <label class=\"form-check mb-2\">\n                <input class=\"form-check-input\" type=\"checkbox\" id=\"access-role-system\" name=\"system\" value=\"1\" />\n                <span class=\"form-check-label\">System role</span>\n              </label>\n            </div>\n\n            <div class=\"col-12\">\n              <label class=\"form-label\" for=\"access-role-description\">Description</label>\n              <textarea id=\"access-role-description\" name=\"description\" rows=\"2\" class=\"form-control\" placeholder=\"What should this role do?\"></textarea>\n            </div>\n\n            <div class=\"col-12\">\n              <div class=\"d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-2 mb-3\">\n                <div>\n                  <h5 class=\"mb-1\">Role Permissions</h5>\n                  <p class=\"text-body-secondary mb-0\">Select the permissions this role should receive.</p>\n                </div>\n                <label class=\"form-check m-0\">\n                  <input class=\"form-check-input\" type=\"checkbox\" id=\"access-role-select-all\" />\n                  <span class=\"form-check-label\">Select all</span>\n                </label>\n              </div>\n              <div id=\"access-role-permission-list\" class=\"border rounded p-4\" style=\"max-height: 420px; overflow:auto;\">\n                <div class=\"text-center py-5 text-body-secondary\">Loading permissions…</div>\n              </div>\n            </div>\n\n            <div class=\"col-12 text-center mt-4\">\n              <button type=\"button\" id=\"btn-save-role\" class=\"btn btn-primary me-sm-4 me-1\">Save Role</button>\n              <button type=\"reset\" class=\"btn btn-label-secondary\" data-bs-dismiss=\"modal\" aria-label=\"Close\">Cancel</button>\n            </div>\n          </form>\n        </div>\n      </div>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/popular.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/auto-focus.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-access-roles.js'))));
_out += "?v=rawnode-access-roles-1";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
