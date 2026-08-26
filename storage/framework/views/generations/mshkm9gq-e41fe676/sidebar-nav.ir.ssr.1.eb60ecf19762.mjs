'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "sidebar-nav",
  "file": "sidebar-nav.rnv",
  "hash": "eb60ecf197621b39c4ac494e5205c8b18e9bf58bd6b10d22370fc72e8d4808ef",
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
_out += "<ul class=\"menu-inner py-1\">\n   \n    <!-- e-commerce-app menu start -->\n    <li class=\"menu-item active open\">\n        <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n            <i class=\"menu-icon icon-base ti tabler-shopping-cart\"></i>\n            <div data-i18n=\"eCommerce\">eCommerce</div>\n        </a>\n        <ul class=\"menu-sub\">\n            <li class=\"menu-item active\">\n                <a href=\"/app-ecommerce-dashboard\" class=\"menu-link\">\n                    <div data-i18n=\"Dashboard\">Dashboard</div>\n                </a>\n            </li>\n            <li class=\"menu-item\">\n                <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n                    <div data-i18n=\"Products\">Products</div>\n                </a>\n                <ul class=\"menu-sub\">\n                    <li class=\"menu-item\">\n                        <a href=\"/app-ecommerce-product-list\" class=\"menu-link\">\n                            <div data-i18n=\"Product List\">Product List</div>\n                        </a>\n                    </li>\n                    <li class=\"menu-item\">\n                        <a href=\"/app-ecommerce-product-add\" class=\"menu-link\">\n                            <div data-i18n=\"Add Product\">Add Product</div>\n                        </a>\n                    </li>\n                    <li class=\"menu-item\">\n                        <a href=\"/app-ecommerce-category-list\" class=\"menu-link\">\n                            <div data-i18n=\"Category List\">Category List</div>\n                        </a>\n                    </li>\n                </ul>\n            </li>\n            <li class=\"menu-item\">\n                <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n                    <div data-i18n=\"Order\">Order</div>\n                </a>\n                <ul class=\"menu-sub\">\n                    <li class=\"menu-item\">\n                        <a href=\"/app-ecommerce-order-list\" class=\"menu-link\">\n                            <div data-i18n=\"Order List\">Order List</div>\n                        </a>\n                    </li>\n                    <li class=\"menu-item\">\n                        <a href=\"/app-ecommerce-order-details\" class=\"menu-link\">\n                            <div data-i18n=\"Order Details\">Order Details</div>\n                        </a>\n                    </li>\n                </ul>\n            </li>\n           \n        </ul>\n    </li>\n    <li class=\"menu-item\">\n        <a href=\"javascript:void(0);\" class=\"menu-link menu-toggle\">\n            <i class=\"menu-icon icon-base ti tabler-users\"></i>\n            <div data-i18n=\"Users\">Users</div>\n        </a>\n        <ul class=\"menu-sub\">\n            <li class=\"menu-item\">\n                <a href=\"/app-user-list\" class=\"menu-link\">\n                    <div data-i18n=\"List\">List</div>\n                </a>\n            </li>\n        </ul>\n    </li>\n\n</ul>\n";
return _out;
}
