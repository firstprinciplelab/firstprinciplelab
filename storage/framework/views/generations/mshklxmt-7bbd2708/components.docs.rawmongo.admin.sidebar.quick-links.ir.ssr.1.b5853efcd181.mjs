'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "components.docs.rawmongo.admin.sidebar.quick-links",
  "file": "components/docs/rawmongo/admin/sidebar/quick-links.rnv",
  "hash": "b5853efcd181be1347b3c03f3ea766292fa5932d2f4a6e1f55ff81be198bd57b",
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

_out += "\n\n<div class=\"docs-sidebar-context-links d-grid gap-1 mt-3\">\n  <a class=\"btn btn-sm btn-text-secondary justify-content-start\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsBasePath)));
_out += "/rawmongo/admin/production-runbooks";
_out += "\"";
_out += ">\n    <i class=\"icon-base ti tabler-book-2 me-2\"></i>\n    Production runbooks\n  </a>\n  <a class=\"btn btn-sm btn-text-secondary justify-content-start\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsBasePath)));
_out += "/rawmongo/admin/contract-tests";
_out += "\"";
_out += ">\n    <i class=\"icon-base ti tabler-test-pipe me-2\"></i>\n    Contract tests\n  </a>\n</div>\n";
return _out;
}
