'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "partials.sidebar-nav",
  "file": "partials/sidebar-nav.rnv",
  "hash": "bacf43a868d69ea2294aed666687ab12ff35eddb19b1e2c4f18228f7dd3e6377",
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
if ((((data.auth && data.auth.check === true) || (data.__auth && data.__auth.check === true) || !!data.user || !!data.$user) || ((typeof data.auth_check === "function") && await data.auth_check()) || ((typeof data.authCheck === "function") && await data.authCheck()))) {
_out += "\n\n<ul class=\"menu-inner py-1\">\n\n            <li class=\"menu-item\">\n              <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n                <i class=\"menu-icon icon-base ti tabler-book\"></i>\n                <div data-i18n=\"Academy\">Academy</div>\n              </a>\n              <ul class=\"menu-sub\">\n                <li class=\"menu-item\">\n                  <a href=\"/learn/dashboard\" class=\"menu-link\">\n                    <div data-i18n=\"Dashboard\">Dashboard</div>\n                  </a>\n                </li>\n                <li class=\"menu-item\">\n                  <a href=\"/learn/courses\" class=\"menu-link\">\n                    <div data-i18n=\"My Course\">My Course</div>\n                  </a>\n                </li>\n                <li class=\"menu-item\">\n                  <a href=\"/learn/courses/details\" class=\"menu-link\">\n                    <div data-i18n=\"Course Details\">Course Details</div>\n                  </a>\n                </li>\n              </ul>\n            </li>\n    <!-- Dashboards -->\n    <li class=\"menu-item\">\n        <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n            <i class=\"menu-icon icon-base ti tabler-smart-home\"></i>\n            <div data-i18n=\"Dashboards\">Dashboards</div>\n            <div class=\"badge text-bg-danger rounded-pill ms-auto\">4</div>\n        </a>\n        <ul class=\"menu-sub\">\n            <!-- Dashboard Analytics -->\n            <li class=\"menu-item\">\n                <a href=\"/\" class=\"menu-link\">\n                    <div data-i18n=\"dashboard\">Dashboard</div>\n                </a>\n            </li>\n\n            <li class=\"menu-item\">\n                <a href=\"/dashboards-analytics\" class=\"menu-link\">\n                    <div data-i18n=\"Analytics\">Analytics</div>\n                </a>\n            </li>\n            <li class=\"menu-item\">\n                <a href=\"dashboards-crm\" class=\"menu-link\">\n                    <div data-i18n=\"CRM\">CRM</div>\n                </a>\n            </li>\n\n            <li class=\"menu-item\">\n                <a href=\"app-logistics-dashboard\" class=\"menu-link\">\n                    <div data-i18n=\"Logistics\">Logistics</div>\n                </a>\n            </li>\n            \n        </ul>\n    </li>\n\n    <!-- Apps & Pages -->\n    <li class=\"menu-header small\">\n        <span class=\"menu-header-text\" data-i18n=\"Apps & Pages\">Apps &amp; Pages</span>\n    </li>\n    \n    <li class=\"menu-item\">\n        <a href=\"/app-calendar\" class=\"menu-link\">\n            <i class=\"menu-icon icon-base ti tabler-calendar\"></i>\n            <div data-i18n=\"Calendar\">Calendar</div>\n        </a>\n    </li>\n    <li class=\"menu-item\">\n        <a href=\"/app-kanban\" class=\"menu-link\">\n            <i class=\"menu-icon icon-base ti tabler-layout-kanban\"></i>\n            <div data-i18n=\"Kanban\">Kanban</div>\n        </a>\n    </li>\n   \n    <li class=\"menu-item\">\n        <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n            <i class=\"menu-icon icon-base ti tabler-users\"></i>\n            <div data-i18n=\"Users\">Users</div>\n        </a>\n        <ul class=\"menu-sub\">\n            <li class=\"menu-item\">\n                <a href=\"app-user-list\" class=\"menu-link\">\n                    <div data-i18n=\"List\">List</div>\n                </a>\n            </li>\n\n            \n        </ul>\n    </li>\n    <li class=\"menu-item\">\n        <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n            <i class=\"menu-icon icon-base ti tabler-settings\"></i>\n            <div data-i18n=\"Roles & Permissions\">Roles & Permissions</div>\n        </a>\n        <ul class=\"menu-sub\">\n            <li class=\"menu-item\">\n                <a href=\"app-access-roles\" class=\"menu-link\">\n                    <div data-i18n=\"Roles\">Roles</div>\n                </a>\n            </li>\n            <li class=\"menu-item\">\n                <a href=\"app-access-permission\" class=\"menu-link\">\n                    <div data-i18n=\"Permission\">Permission</div>\n                </a>\n            </li>\n        </ul>\n    </li>\n\n\n</ul>\n\n\n";
}
_out += "\n\n";
if (!((((data.auth && data.auth.check === true) || (data.__auth && data.__auth.check === true) || !!data.user || !!data.$user) || ((typeof data.auth_check === "function") && await data.auth_check()) || ((typeof data.authCheck === "function") && await data.authCheck())))) {
_out += "\n<ul class=\"menu-inner py-1\">\n    <li class=\"menu-item\">\n        <a href=\"/auth-login-cover\" class=\"menu-link\">\n            <i class=\"menu-icon icon-base ti tabler-login\"></i>\n            <div data-i18n=\"Login\">Login</div>\n        </a>\n    </li>\n</ul>\n";
}
return _out;
}
