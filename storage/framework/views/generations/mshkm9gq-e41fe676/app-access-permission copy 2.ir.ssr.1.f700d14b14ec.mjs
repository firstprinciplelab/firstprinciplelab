'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-access-permission copy 2",
  "file": "app-access-permission copy 2.rnv",
  "hash": "f700d14b14ec3cfc8b49474108a1bc258dbd13d00d2ab5ea99e59b5dc5528c47",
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
data.$sys.startSection('title', 'Mama Africa VIP', _out.length);
_out += "\nPermissions \n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildstyle', _out.length);
_out += "\n <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<!-- Permission Table -->\n<div class=\"card\">\n    <div class=\"card-datatable table-responsive\">\n        <table class=\"datatables-permissions table border-top\">\n            <thead>\n                <tr>\n                    <th></th>\n                    <th></th>\n                    <th>Name</th>\n                    <th>Assigned To</th>\n                    <th>Created Date</th>\n                    <th>Actions</th>\n                </tr>\n            </thead>\n        </table>\n    </div>\n</div>\n<!--/ Permission Table -->\n\n<!-- Modal -->\n<!-- Add Permission Modal -->\n<div class=\"modal fade\" id=\"addPermissionModal\" tabindex=\"-1\" aria-hidden=\"true\">\n    <div class=\"modal-dialog modal-dialog-centered modal-simple\">\n        <div class=\"modal-content\">\n            <div class=\"modal-body\">\n                <button type=\"button\" class=\"btn-close btn-pinned\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n                <div class=\"text-center mb-6\">\n                    <h3>Add New Permission</h3>\n                    <p class=\"text-body-secondary\">Permissions you may use and assign to your users.</p>\n                </div>\n                <form id=\"addPermissionForm\" class=\"row\" onsubmit=\"return false\">\n                    <div class=\"col-12 form-control-validation mb-4\">\n                        <label class=\"form-label\" for=\"modalPermissionName\">Permission Name</label>\n                        <input\n                            type=\"text\"\n                            id=\"modalPermissionName\"\n                            name=\"modalPermissionName\"\n                            class=\"form-control\"\n                            placeholder=\"Permission Name\"\n                            autofocus\n                        />\n                    </div>\n                    <div class=\"col-12 mb-2\">\n                        <div class=\"form-check\">\n                            <input class=\"form-check-input\" type=\"checkbox\" id=\"corePermission\" />\n                            <label class=\"form-check-label\" for=\"corePermission\"> Set as core permission </label>\n                        </div>\n                    </div>\n                    <div class=\"col-12 text-center demo-vertical-spacing\">\n                        <button type=\"submit\" class=\"btn btn-primary me-sm-4 me-1\">Create Permission</button>\n                        <button type=\"reset\" class=\"btn btn-label-secondary\" data-bs-dismiss=\"modal\" aria-label=\"Close\">\n                            Discard\n                        </button>\n                    </div>\n                </form>\n            </div>\n        </div>\n    </div>\n</div>\n<!--/ Add Permission Modal -->\n\n<!-- Edit Permission Modal -->\n<div class=\"modal fade\" id=\"editPermissionModal\" tabindex=\"-1\" aria-hidden=\"true\">\n    <div class=\"modal-dialog modal-dialog-centered modal-simple\">\n        <div class=\"modal-content\">\n            <div class=\"modal-body\">\n                <button type=\"button\" class=\"btn-close btn-pinned\" data-bs-dismiss=\"modal\" aria-label=\"Close\"></button>\n                <div class=\"text-center mb-6\">\n                    <h3>Edit Permission</h3>\n                    <p class=\"text-body-secondary\">Edit permission as per your requirements.</p>\n                </div>\n                <div class=\"alert alert-warning\" role=\"alert\">\n                    <h6 class=\"alert-heading mb-2\">Warning</h6>\n                    <p class=\"mb-0\">\n                        By editing the permission name, you might break the system permissions functionality. Please\n                        ensure you're absolutely certain before proceeding.\n                    </p>\n                </div>\n                <form id=\"editPermissionForm\" class=\"row\" onsubmit=\"return false\">\n                    <div class=\"col-sm-9 form-control-validation\">\n                        <label class=\"form-label\" for=\"editPermissionName\">Permission Name</label>\n                        <input\n                            type=\"text\"\n                            id=\"editPermissionName\"\n                            name=\"editPermissionName\"\n                            class=\"form-control\"\n                            placeholder=\"Permission Name\"\n                            tabindex=\"-1\"\n                        />\n                    </div>\n                    <div class=\"col-sm-3 mb-4\">\n                        <label class=\"form-label invisible d-none d-sm-inline-block\">Button</label>\n                        <button type=\"submit\" class=\"btn btn-primary mt-1 mt-sm-0\">Update</button>\n                    </div>\n                    <div class=\"col-12\">\n                        <div class=\"form-check\">\n                            <input class=\"form-check-input\" type=\"checkbox\" id=\"editCorePermission\" />\n                            <label class=\"form-check-label\" for=\"editCorePermission\"> Set as core permission </label>\n                        </div>\n                    </div>\n                </form>\n            </div>\n        </div>\n    </div>\n</div>\n<!--/ Edit Permission Modal -->\n\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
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
_out += " data-rn-page-script></script>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-access-permission.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/modal-add-permission.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/modal-edit-permission.js'))));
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
