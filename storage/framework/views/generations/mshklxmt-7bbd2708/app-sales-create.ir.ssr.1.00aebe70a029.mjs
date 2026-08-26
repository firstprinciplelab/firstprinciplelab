'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-sales-create",
  "file": "app-sales-create.rnv",
  "hash": "00aebe70a02933b6d3ce6666c80f91818a7991d2a6b13f5982089c1e5f312ea0",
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
_out += "\nSell / Place Order\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  id=\"pos-order-page\"\n  data-products-url=\"/admin/sales/products\"\n  data-store-url=\"/admin/orders\"\n  data-orders-url=\"/app-ecommerce-order-list\"\n>\n  <div class=\"d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-6 row-gap-4\">\n    <div>\n      <h4 class=\"mb-1\">Sell / Place Order</h4>\n      <p class=\"mb-0\">Record sales with a Live draft, server-verified prices, and automatic stock updates.</p>\n    </div>\n    ";
if (await data.__view_hasAnyRole(((data.$auth && data.$auth.user) || data.$user || data.user || (data.auth && data.auth.user) || (data.__auth && data.__auth.user) || null), 'admin|super-admin')) {
_out += "\n    <div class=\"d-flex gap-3\">\n      <a href=\"/app-ecommerce-product-list\" class=\"btn btn-label-secondary\">\n        <i class=\"icon-base ti tabler-packages me-1\"></i> Products\n      </a>\n      <a href=\"/app-ecommerce-order-list\" class=\"btn btn-label-primary\">\n        <i class=\"icon-base ti tabler-list-details me-1\"></i> Orders\n      </a>\n    </div>\n    ";
}
_out += "\n  </div>\n\n  ";
_out += await data.__live('AppSalesCreate', { user: data.user || null, userId: (data.user && (data.user.id || data.user._id)) || '', userName: (data.user && (data.user.name || data.user.email)) || '', userRole: (data.user && data.user.role) || '' });
_out += "\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script>\n  document.addEventListener('mav:order-created', function (event) {\n    try {\n      console.info('[Mama Africa POS] Order created:', event.detail || {});\n    } catch {}\n  });\n</script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
