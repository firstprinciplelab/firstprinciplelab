'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-user-list copy 2",
  "file": "app-user-list copy 2.rnv",
  "hash": "ce959c4adad75f572dd1be427fbc4d5eff95260fd57047197d0a53653eb41884",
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
data.$sys.startSection('title', 'Dashboard - eCommerce Dashboard | Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n\n    <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " />\n\n    <!-- endbuild -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables.bootstrap5.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-responsive-bs5/responsive.bootstrap5.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-buttons-bs5/buttons.bootstrap5.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div class=\"row g-6 mb-6\">\n    <div class=\"col-sm-6 col-xl-3\">\n        <div class=\"card\">\n            <div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Session</span>\n                        <div class=\"d-flex align-items-center my-1\">\n                            <h4 class=\"mb-0 me-2\">21,459</h4>\n                            <p class=\"text-success mb-0\">(+29%)</p>\n                        </div>\n                        <small class=\"mb-0\">Total Users</small>\n                    </div>\n                    <div class=\"avatar\">\n                        <span class=\"avatar-initial rounded bg-label-primary\">\n                            <i class=\"icon-base ti tabler-users icon-26px\"></i>\n                        </span>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n        <div class=\"card\">\n            <div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Paid Users</span>\n                        <div class=\"d-flex align-items-center my-1\">\n                            <h4 class=\"mb-0 me-2\">4,567</h4>\n                            <p class=\"text-success mb-0\">(+18%)</p>\n                        </div>\n                        <small class=\"mb-0\">Last week analytics </small>\n                    </div>\n                    <div class=\"avatar\">\n                        <span class=\"avatar-initial rounded bg-label-danger\">\n                            <i class=\"icon-base ti tabler-user-plus icon-26px\"></i>\n                        </span>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n        <div class=\"card\">\n            <div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Active Users</span>\n                        <div class=\"d-flex align-items-center my-1\">\n                            <h4 class=\"mb-0 me-2\">19,860</h4>\n                            <p class=\"text-danger mb-0\">(-14%)</p>\n                        </div>\n                        <small class=\"mb-0\">Last week analytics</small>\n                    </div>\n                    <div class=\"avatar\">\n                        <span class=\"avatar-initial rounded bg-label-success\">\n                            <i class=\"icon-base ti tabler-user-check icon-26px\"></i>\n                        </span>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n    <div class=\"col-sm-6 col-xl-3\">\n        <div class=\"card\">\n            <div class=\"card-body\">\n                <div class=\"d-flex align-items-start justify-content-between\">\n                    <div class=\"content-left\">\n                        <span class=\"text-heading\">Pending Users</span>\n                        <div class=\"d-flex align-items-center my-1\">\n                            <h4 class=\"mb-0 me-2\">237</h4>\n                            <p class=\"text-success mb-0\">(+42%)</p>\n                        </div>\n                        <small class=\"mb-0\">Last week analytics</small>\n                    </div>\n                    <div class=\"avatar\">\n                        <span class=\"avatar-initial rounded bg-label-warning\">\n                            <i class=\"icon-base ti tabler-user-search icon-26px\"></i>\n                        </span>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n<!-- Users List Table -->\n<div class=\"card\">\n    <div class=\"card-header border-bottom\">\n        <h5 class=\"card-title mb-0\">Filters</h5>\n        <div class=\"d-flex justify-content-between align-items-center row pt-4 gap-4 gap-md-0\">\n            <div class=\"col-md-4 user_role\"></div>\n            <div class=\"col-md-4 user_plan\"></div>\n            <div class=\"col-md-4 user_status\"></div>\n        </div>\n    </div>\n    <div class=\"card-datatable\">\n        <table class=\"datatables-users table\">\n            <thead class=\"border-top\">\n                <tr>\n                    <th></th>\n                    <th></th>\n                    <th>User</th>\n                    <th>Role</th>\n                    <th>Plan</th>\n                    <th>Billing</th>\n                    <th>Status</th>\n                    <th>Actions</th>\n                </tr>\n            </thead>\n        </table>\n    </div>\n    <!-- Offcanvas to add new user -->\n    <div class=\"offcanvas offcanvas-end\" tabindex=\"-1\" id=\"offcanvasAddUser\" aria-labelledby=\"offcanvasAddUserLabel\">\n        <div class=\"offcanvas-header border-bottom\">\n            <h5 id=\"offcanvasAddUserLabel\" class=\"offcanvas-title\">Add User</h5>\n            <button type=\"button\" class=\"btn-close text-reset\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n        </div>\n        <div class=\"offcanvas-body mx-0 flex-grow-0 p-6 h-100\">\n            <form class=\"add-new-user pt-0\" id=\"addNewUserForm\" onsubmit=\"return false\">\n                <div class=\"mb-6 form-control-validation\">\n                    <label class=\"form-label\" for=\"add-user-fullname\">Full Name</label>\n                    <input\n                        type=\"text\"\n                        class=\"form-control\"\n                        id=\"add-user-fullname\"\n                        placeholder=\"John Doe\"\n                        name=\"userFullname\"\n                        aria-label=\"John Doe\"\n                    />\n                </div>\n                <div class=\"mb-6 form-control-validation\">\n                    <label class=\"form-label\" for=\"add-user-email\">Email</label>\n                    <input\n                        type=\"text\"\n                        id=\"add-user-email\"\n                        class=\"form-control\"\n                        placeholder=\"john.doe@example.com\"\n                        aria-label=\"john.doe@example.com\"\n                        name=\"userEmail\"\n                    />\n                </div>\n                <div class=\"mb-6\">\n                    <label class=\"form-label\" for=\"add-user-contact\">Contact</label>\n                    <input\n                        type=\"text\"\n                        id=\"add-user-contact\"\n                        class=\"form-control phone-mask\"\n                        placeholder=\"+1 (609) 988-44-11\"\n                        aria-label=\"john.doe@example.com\"\n                        name=\"userContact\"\n                    />\n                </div>\n                <div class=\"mb-6\">\n                    <label class=\"form-label\" for=\"add-user-company\">Company</label>\n                    <input\n                        type=\"text\"\n                        id=\"add-user-company\"\n                        class=\"form-control\"\n                        placeholder=\"Web Developer\"\n                        aria-label=\"jdoe1\"\n                        name=\"companyName\"\n                    />\n                </div>\n                <div class=\"mb-6\">\n                    <label class=\"form-label\" for=\"country\">Country</label>\n                    <select id=\"country\" class=\"select2 form-select\">\n                        <option value=\"\">Select</option>\n                        <option value=\"Australia\">Australia</option>\n                        <option value=\"Bangladesh\">Bangladesh</option>\n                        <option value=\"Belarus\">Belarus</option>\n                        <option value=\"Brazil\">Brazil</option>\n                        <option value=\"Canada\">Canada</option>\n                        <option value=\"China\">China</option>\n                        <option value=\"France\">France</option>\n                        <option value=\"Germany\">Germany</option>\n                        <option value=\"India\">India</option>\n                        <option value=\"Indonesia\">Indonesia</option>\n                        <option value=\"Israel\">Israel</option>\n                        <option value=\"Italy\">Italy</option>\n                        <option value=\"Japan\">Japan</option>\n                        <option value=\"Korea\">Korea, Republic of</option>\n                        <option value=\"Mexico\">Mexico</option>\n                        <option value=\"Philippines\">Philippines</option>\n                        <option value=\"Russia\">Russian Federation</option>\n                        <option value=\"South Africa\">South Africa</option>\n                        <option value=\"Thailand\">Thailand</option>\n                        <option value=\"Turkey\">Turkey</option>\n                        <option value=\"Ukraine\">Ukraine</option>\n                        <option value=\"United Arab Emirates\">United Arab Emirates</option>\n                        <option value=\"United Kingdom\">United Kingdom</option>\n                        <option value=\"United States\">United States</option>\n                    </select>\n                </div>\n                <div class=\"mb-6\">\n                    <label class=\"form-label\" for=\"user-role\">User Role</label>\n                    <select id=\"user-role\" class=\"form-select\">\n                        <option value=\"subscriber\">Subscriber</option>\n                        <option value=\"editor\">Editor</option>\n                        <option value=\"maintainer\">Maintainer</option>\n                        <option value=\"author\">Author</option>\n                        <option value=\"admin\">Admin</option>\n                    </select>\n                </div>\n                <div class=\"mb-6\">\n                    <label class=\"form-label\" for=\"user-plan\">Select Plan</label>\n                    <select id=\"user-plan\" class=\"form-select\">\n                        <option value=\"basic\">Basic</option>\n                        <option value=\"enterprise\">Enterprise</option>\n                        <option value=\"company\">Company</option>\n                        <option value=\"team\">Team</option>\n                    </select>\n                </div>\n                <button type=\"submit\" class=\"btn btn-primary me-3 data-submit\">Submit</button>\n                <button type=\"reset\" class=\"btn btn-label-danger\" data-bs-dismiss=\"offcanvas\">Cancel</button>\n            </form>\n        </div>\n    </div>\n</div>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n   <!-- endbuild -->\n\n    <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/datatables-bs5/datatables-bootstrap5.js'))));
_out += "\"";
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += "></script>\n    <script";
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
_out += "></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/cleave-zen/cleave-zen.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-user-list.js'))));
_out += "\"";
_out += "></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
