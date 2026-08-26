'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "components.docs.partials.sidebar-nav",
  "file": "components/docs/partials/sidebar-nav.rnv",
  "hash": "8346e63eed7443f908a7af2b0b2300c418b8ea2b97fc0955e6baa67c23dda5fa",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "docs.partials.nav-tree"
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
_out += "<!-- resources/views/components/docs/partials/sidebar-nav.rnv -->\n";
{
  const __rn_d = data;
  if (__rn_d["items"] === undefined) __rn_d["items"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("items");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("items");
  if (__rn_d["docsNavTree"] === undefined) __rn_d["docsNavTree"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNavTree");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNavTree");
  if (__rn_d["docsBasePath"] === undefined) __rn_d["docsBasePath"] = ('/docs/1.x');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBasePath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBasePath");
  if (__rn_d["docsCurrentPath"] === undefined) __rn_d["docsCurrentPath"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsCurrentPath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsCurrentPath");
  if (__rn_d["docsSection"] === undefined) __rn_d["docsSection"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSection");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSection");
  if (__rn_d["docsNode"] === undefined) __rn_d["docsNode"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNode");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNode");
}

_out += "\n\n";
if ((data.items && data.items.length) || (data.docsNavTree && data.docsNavTree.length)) {
_out += "\n  ";
data.$sys.startComponent('docs.partials.nav-tree', {
    items: (data.items && data.items.length) ? data.items : data.docsNavTree,
    level: 0,
    maxDepth: 24,
    docsBasePath: data.docsBasePath,
    docsCurrentPath: data.docsCurrentPath,
    docsSection: data.docsSection,
    docsNode: data.docsNode
  }, _out.length);
_out += "\n  ";
_out = await data.$sys.endComponent(_out);
_out += "\n";
} else {
_out += "\n  <div class=\"docs-sidebar-empty px-4 py-4 text-body-secondary\">\n    <i class=\"icon-base ti tabler-list-search me-1\"></i>\n    No documentation navigation was supplied.\n  </div>\n";
}
_out += "\n";
return _out;
}
