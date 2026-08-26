'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "components.docs.rawmongo.admin.sidebar.footer",
  "file": "components/docs/rawmongo/admin/sidebar/footer.rnv",
  "hash": "5236b07e7bafab6fc0a6b1776ac9585fbb6009402d61294939ba79af231b6cb5",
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
{
  const __rn_d = data;
  if (__rn_d["docsBasePath"] === undefined) __rn_d["docsBasePath"] = ('/docs/1.x');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBasePath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBasePath");
}

_out += "\n\n<div class=\"d-grid gap-2\">\n  <a class=\"btn btn-sm btn-label-danger\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsBasePath)));
_out += "/rawmongo/admin/security";
_out += "\"";
_out += ">\n    <i class=\"icon-base ti tabler-shield-lock me-1\"></i>\n    Security guide\n  </a>\n  <a class=\"btn btn-sm btn-text-secondary\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsBasePath)));
_out += "/api/rawmongo/admin";
_out += "\"";
_out += ">\n    <i class=\"icon-base ti tabler-braces me-1\"></i>\n    Admin API reference\n  </a>\n</div>\n";
return _out;
}
