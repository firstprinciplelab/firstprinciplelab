'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-user-list",
  "file": "app-user-list.rnv",
  "hash": "cea59a4fee0e63fb85bc42f4968b859991745ea0b44c11d363de06d7dc73a5fc",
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
_out += "\nUser List\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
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
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n    id=\"user-list-page\"\n    data-users-url=\"/admin/users/datatable\"\n    data-store-url=\"/admin/users\"\n    data-show-url=\"/admin/users/:id\"\n    data-update-url=\"/admin/users/:id\"\n    data-status-url=\"/admin/users/:id/status\"\n    data-verify-url=\"/admin/users/:id/verify-email\"\n    data-delete-url=\"/admin/users/:id\"\n    data-view-url=\"/app-user-view-account?id=:id\"\n>\n    <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n        <div>\n            <h4 class=\"mb-1\">Users</h4>\n            <p class=\"mb-0\">Manage bar staff, admins, and customer accounts.</p>\n        </div>\n        <div class=\"d-flex gap-3\">\n            <a href=\"/auth-register-cover\" class=\"btn btn-label-secondary\">\n                <i class=\"icon-base ti tabler-user-plus me-1\"></i> Public Signup\n            </a>\n            <button class=\"btn btn-primary\" type=\"button\" data-bs-toggle=\"offcanvas\" data-bs-target=\"#offcanvasAddUser\">\n                <i class=\"icon-base ti tabler-plus me-1\"></i> Add User\n            </button>\n        </div>\n    </div>\n\n    <div id=\"user-list-alert\"></div>\n\n    <div class=\"row g-6 mb-6\">\n        <div class=\"col-sm-6 col-xl-3\">\n            <div class=\"card h-100\"><div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Total Users</span>\n                        <h4 class=\"my-1\" id=\"users-total\">0</h4>\n                        <small class=\"mb-0\">All registered accounts</small>\n                    </div>\n                    <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-primary\"><i class=\"icon-base ti tabler-users icon-26px\"></i></span></div>\n                </div>\n            </div></div>\n        </div>\n        <div class=\"col-sm-6 col-xl-3\">\n            <div class=\"card h-100\"><div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Team Members</span>\n                        <h4 class=\"my-1\" id=\"users-staff\">0</h4>\n                        <small class=\"mb-0\">Admins and staff</small>\n                    </div>\n                    <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-info\"><i class=\"icon-base ti tabler-user-star icon-26px\"></i></span></div>\n                </div>\n            </div></div>\n        </div>\n        <div class=\"col-sm-6 col-xl-3\">\n            <div class=\"card h-100\"><div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Active Users</span>\n                        <h4 class=\"my-1\" id=\"users-active\">0</h4>\n                        <small class=\"mb-0\"><span id=\"users-verified\">0</span> email verified</small>\n                    </div>\n                    <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-success\"><i class=\"icon-base ti tabler-user-check icon-26px\"></i></span></div>\n                </div>\n            </div></div>\n        </div>\n        <div class=\"col-sm-6 col-xl-3\">\n            <div class=\"card h-100\"><div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Needs Attention</span>\n                        <h4 class=\"my-1\"><span id=\"users-pending\">0</span> / <span id=\"users-disabled\">0</span></h4>\n                        <small class=\"mb-0\">Pending / disabled</small>\n                    </div>\n                    <div class=\"avatar\"><span class=\"avatar-initial rounded bg-label-warning\"><i class=\"icon-base ti tabler-user-question icon-26px\"></i></span></div>\n                </div>\n            </div></div>\n        </div>\n    </div>\n\n    <div class=\"card\">\n        <div class=\"card-header border-bottom\">\n            <h5 class=\"card-title mb-0\">Filters</h5>\n            <div class=\"d-flex justify-content-between align-items-center row pt-4 gap-4 gap-md-0\">\n                <div class=\"col-md-4\">\n                    <select id=\"user-role-filter\" class=\"form-select text-capitalize\">\n                        <option value=\"\">Select Role</option>\n                        <option value=\"admin\">Admin</option>\n                        <option value=\"staff\">Staff</option>\n                        <option value=\"customer\">Customer</option>\n                    </select>\n                </div>\n                <div class=\"col-md-4\">\n                    <select id=\"user-verified-filter\" class=\"form-select text-capitalize\">\n                        <option value=\"\">Select Verification</option>\n                        <option value=\"verified\">Verified</option>\n                        <option value=\"unverified\">Unverified</option>\n                    </select>\n                </div>\n                <div class=\"col-md-4\">\n                    <select id=\"user-status-filter\" class=\"form-select text-capitalize\">\n                        <option value=\"\">Select Status</option>\n                        <option value=\"active\">Active</option>\n                        <option value=\"pending\">Pending</option>\n                        <option value=\"disabled\">Disabled</option>\n                    </select>\n                </div>\n            </div>\n        </div>\n\n        <div class=\"card-datatable\">\n            <table class=\"datatables-users table\">\n                <thead class=\"border-top\">\n                    <tr>\n                        <th></th>\n                        <th></th>\n                        <th>User</th>\n                        <th>Role</th>\n                        <th>Phone</th>\n                        <th>Email</th>\n                        <th>Status</th>\n                        <th>Actions</th>\n                    </tr>\n                </thead>\n            </table>\n        </div>\n\n        <div class=\"offcanvas offcanvas-end\" tabindex=\"-1\" id=\"offcanvasAddUser\" aria-labelledby=\"offcanvasAddUserLabel\">\n            <div class=\"offcanvas-header border-bottom\">\n                <h5 id=\"offcanvasAddUserLabel\" class=\"offcanvas-title\">Add User</h5>\n                <button type=\"button\" class=\"btn-close text-reset\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n            </div>\n            <div class=\"offcanvas-body mx-0 flex-grow-0 p-6 h-100\">\n                <form class=\"add-new-user pt-0\" id=\"addNewUserForm\" autocomplete=\"off\">\n                    <div class=\"mb-6 form-control-validation\">\n                        <label class=\"form-label\" for=\"add-user-first-name\">First Name</label>\n                        <input type=\"text\" class=\"form-control\" id=\"add-user-first-name\" name=\"first_name\" placeholder=\"Aline\" required />\n                    </div>\n                    <div class=\"mb-6 form-control-validation\">\n                        <label class=\"form-label\" for=\"add-user-last-name\">Last Name</label>\n                        <input type=\"text\" class=\"form-control\" id=\"add-user-last-name\" name=\"last_name\" placeholder=\"Uwase\" required />\n                    </div>\n                    <div class=\"mb-6 form-control-validation\">\n                        <label class=\"form-label\" for=\"add-user-username\">Username</label>\n                        <input type=\"text\" id=\"add-user-username\" class=\"form-control\" placeholder=\"aline.uwase\" name=\"username\" required />\n                    </div>\n                    <div class=\"mb-6 form-control-validation\">\n                        <label class=\"form-label\" for=\"add-user-email\">Email</label>\n                        <input type=\"email\" id=\"add-user-email\" class=\"form-control\" placeholder=\"aline@example.com\" name=\"email\" required />\n                    </div>\n                    <div class=\"mb-6 form-control-validation\">\n                        <label class=\"form-label\" for=\"add-user-contact\">Phone</label>\n                        <input type=\"text\" id=\"add-user-contact\" class=\"form-control phone-mask\" placeholder=\"+250 7xx xxx xxx\" name=\"phone\" />\n                    </div>\n                    <div class=\"mb-6 form-control-validation\">\n                        <label class=\"form-label\" for=\"add-user-password\">Password</label>\n                        <input type=\"password\" id=\"add-user-password\" class=\"form-control\" name=\"password\" placeholder=\"At least 8 characters\" required />\n                    </div>\n                    <div class=\"mb-6\">\n                        <label class=\"form-label\" for=\"user-role\">User Role</label>\n                        <select id=\"user-role\" class=\"form-select\" name=\"role\">\n                            <option value=\"staff\">Staff</option>\n                            <option value=\"admin\">Admin</option>\n                            <option value=\"customer\">Customer</option>\n                        </select>\n                    </div>\n                    <div class=\"mb-6\">\n                        <label class=\"form-label\" for=\"user-status\">Status</label>\n                        <select id=\"user-status\" class=\"form-select\" name=\"status\">\n                            <option value=\"active\">Active</option>\n                            <option value=\"pending\">Pending</option>\n                            <option value=\"disabled\">Disabled</option>\n                        </select>\n                    </div>\n                    <div class=\"form-check mb-6\">\n                        <input class=\"form-check-input\" type=\"checkbox\" id=\"add-user-email-verified\" name=\"email_verified\" checked />\n                        <label class=\"form-check-label\" for=\"add-user-email-verified\">Mark email as verified</label>\n                    </div>\n                    <button type=\"submit\" class=\"btn btn-primary me-3 data-submit\">Submit</button>\n                    <button type=\"reset\" class=\"btn btn-label-danger\" data-bs-dismiss=\"offcanvas\">Cancel</button>\n                </form>\n            </div>\n        </div>\n    </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/popular.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/auto-focus.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/cleave-zen/cleave-zen.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-user-list.js?v=rawnode-users-1'))));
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
