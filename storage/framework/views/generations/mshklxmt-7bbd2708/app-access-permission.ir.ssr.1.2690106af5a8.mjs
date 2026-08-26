'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-access-permission",
  "file": "app-access-permission.rnv",
  "hash": "2690106af5a8baee6419e00c0da8c3d78ea507bd87e0ec7b8e297a3e3778ec0d",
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
_out += "\nPermissions\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"app-access-permission\"\n  id=\"access-permission-page\"\n  data-permissions-url=\"/admin/access/permissions/datatable\"\n  data-roles-url=\"/admin/access/roles/options\"\n  data-store-url=\"/admin/access/permissions\"\n  data-show-url=\"/admin/access/permissions/:id\"\n  data-update-url=\"/admin/access/permissions/:id\"\n  data-delete-url=\"/admin/access/permissions/:id\"\n>\n  <div id=\"access-permission-alert\" class=\"mb-4\"></div>\n\n  <div class=\"d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3 mb-6\">\n    <div>\n      <h4 class=\"mb-1\">Access Permissions</h4>\n      <p class=\"mb-0 text-body-secondary\">Create, assign, and manage RawNode Access permissions for Mama Africa VIP.</p>\n    </div>\n    <button type=\"button\" class=\"btn btn-primary\" data-open-add-permission>\n      <i class=\"icon-base ti tabler-plus me-1\"></i> Add Permission\n    </button>\n  </div>\n\n  <div class=\"row g-6 mb-6\">\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\"><div class=\"card-body\">\n        <div class=\"d-flex align-items-center gap-3\">\n          <span class=\"avatar avatar-md rounded bg-label-primary\"><i class=\"icon-base ti tabler-shield-lock\"></i></span>\n          <div><small class=\"text-body-secondary\">Total Permissions</small><h4 class=\"mb-0\" id=\"permissions-total\">0</h4></div>\n        </div>\n      </div></div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\"><div class=\"card-body\">\n        <div class=\"d-flex align-items-center gap-3\">\n          <span class=\"avatar avatar-md rounded bg-label-danger\"><i class=\"icon-base ti tabler-lock-cog\"></i></span>\n          <div><small class=\"text-body-secondary\">System</small><h4 class=\"mb-0\" id=\"permissions-system\">0</h4></div>\n        </div>\n      </div></div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\"><div class=\"card-body\">\n        <div class=\"d-flex align-items-center gap-3\">\n          <span class=\"avatar avatar-md rounded bg-label-success\"><i class=\"icon-base ti tabler-user-shield\"></i></span>\n          <div><small class=\"text-body-secondary\">Assigned</small><h4 class=\"mb-0\" id=\"permissions-assigned\">0</h4></div>\n        </div>\n      </div></div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n      <div class=\"card h-100\"><div class=\"card-body\">\n        <div class=\"d-flex align-items-center gap-3\">\n          <span class=\"avatar avatar-md rounded bg-label-info\"><i class=\"icon-base ti tabler-edit\"></i></span>\n          <div><small class=\"text-body-secondary\">Custom</small><h4 class=\"mb-0\" id=\"permissions-custom\">0</h4></div>\n        </div>\n      </div></div>\n    </div>\n  </div>\n\n  <div class=\"card\">\n    <div class=\"card-datatable table-responsive\">\n      <table class=\"datatables-permissions table border-top\">\n        <thead>\n          <tr>\n            <th></th>\n            <th></th>\n            <th>Name</th>\n            <th>Assigned To</th>\n            <th>Created Date</th>\n            <th>Actions</th>\n          </tr>\n        </thead>\n      </table>\n    </div>\n  </div>\n\n  <div class=\"modal fade\" id=\"addPermissionModal\" tabindex=\"-1\" aria-hidden=\"true\">\n    <div class=\"modal-dialog modal-dialog-centered modal-simple modal-lg\">\n      <div class=\"modal-content\">\n        <div class=\"modal-body\">\n          <button type=\"button\" class=\"btn-close btn-pinned\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n          <div class=\"text-center mb-6\">\n            <h3>Add New Permission</h3>\n            <p class=\"text-body-secondary\">Create a permission and assign it to one or more roles.</p>\n          </div>\n          <div id=\"add-permission-alert\"></div>\n          <form id=\"addPermissionForm\" class=\"row g-4\" data-no-sdspa data-rn-ajax onsubmit=\"return false;\">\n            <div class=\"col-12 form-control-validation\">\n              <label class=\"form-label\" for=\"modalPermissionName\">Permission Name</label>\n              <input type=\"text\" id=\"modalPermissionName\" name=\"modalPermissionName\" class=\"form-control\" placeholder=\"products.manage\" autocomplete=\"off\" />\n              <small class=\"text-muted\">Use dot names like <code>products.manage</code>, <code>orders.view</code>, or <code>pos.sell</code>.</small>\n            </div>\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"modalPermissionGroup\">Group</label>\n              <input type=\"text\" id=\"modalPermissionGroup\" class=\"form-control\" placeholder=\"products\" />\n            </div>\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"modalPermissionDescription\">Description</label>\n              <input type=\"text\" id=\"modalPermissionDescription\" class=\"form-control\" placeholder=\"Manage product catalog\" />\n            </div>\n            <div class=\"col-12\">\n              <label class=\"form-label d-block\">Assign To Roles</label>\n              <div id=\"add-permission-roles\" class=\"d-flex flex-wrap gap-2\"></div>\n            </div>\n            <div class=\"col-12\">\n              <div class=\"form-check\">\n                <input class=\"form-check-input\" type=\"checkbox\" id=\"corePermission\" />\n                <label class=\"form-check-label\" for=\"corePermission\">Set as system/core permission</label>\n              </div>\n            </div>\n            <div class=\"col-12 text-center demo-vertical-spacing\">\n              <button type=\"button\" id=\"btn-create-permission\" class=\"btn btn-primary me-sm-4 me-1\">Create Permission</button>\n              <button type=\"reset\" class=\"btn btn-label-secondary\" data-bs-dismiss=\"modal\" aria-label=\"Close\">Discard</button>\n            </div>\n          </form>\n        </div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"modal fade\" id=\"editPermissionModal\" tabindex=\"-1\" aria-hidden=\"true\">\n    <div class=\"modal-dialog modal-dialog-centered modal-simple modal-lg\">\n      <div class=\"modal-content\">\n        <div class=\"modal-body\">\n          <button type=\"button\" class=\"btn-close btn-pinned\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n          <div class=\"text-center mb-6\">\n            <h3>Edit Permission</h3>\n            <p class=\"text-body-secondary\">Edit permission details and role assignments.</p>\n          </div>\n          <div class=\"alert alert-warning\" role=\"alert\">\n            <h6 class=\"alert-heading mb-2\">Important</h6>\n            <p class=\"mb-0\">Renaming a permission can affect route and policy checks. Rename only when you know the routes using it.</p>\n          </div>\n          <div id=\"edit-permission-alert\"></div>\n          <form id=\"editPermissionForm\" class=\"row g-4\" data-no-sdspa data-rn-ajax onsubmit=\"return false;\">\n            <input type=\"hidden\" id=\"editPermissionId\" value=\"\" />\n            <div class=\"col-12 form-control-validation\">\n              <label class=\"form-label\" for=\"editPermissionName\">Permission Name</label>\n              <input type=\"text\" id=\"editPermissionName\" name=\"editPermissionName\" class=\"form-control\" placeholder=\"products.manage\" />\n            </div>\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"editPermissionGroup\">Group</label>\n              <input type=\"text\" id=\"editPermissionGroup\" class=\"form-control\" placeholder=\"products\" />\n            </div>\n            <div class=\"col-md-6\">\n              <label class=\"form-label\" for=\"editPermissionDescription\">Description</label>\n              <input type=\"text\" id=\"editPermissionDescription\" class=\"form-control\" placeholder=\"Manage product catalog\" />\n            </div>\n            <div class=\"col-12\">\n              <label class=\"form-label d-block\">Assign To Roles</label>\n              <div id=\"edit-permission-roles\" class=\"d-flex flex-wrap gap-2\"></div>\n            </div>\n            <div class=\"col-12\">\n              <div class=\"form-check\">\n                <input class=\"form-check-input\" type=\"checkbox\" id=\"editCorePermission\" />\n                <label class=\"form-check-label\" for=\"editCorePermission\">Set as system/core permission</label>\n              </div>\n            </div>\n            <div class=\"col-12 text-center demo-vertical-spacing\">\n              <button type=\"button\" id=\"btn-update-permission\" class=\"btn btn-primary me-sm-4 me-1\">Update</button>\n              <button type=\"reset\" class=\"btn btn-label-secondary\" data-bs-dismiss=\"modal\" aria-label=\"Close\">Discard</button>\n            </div>\n          </form>\n        </div>\n      </div>\n    </div>\n  </div>\n</div>\n";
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
_out += escape(__rv_u((data.asset('js/app-access-permission.js'))));
_out += "?v=rawnode-access-permission-1";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
