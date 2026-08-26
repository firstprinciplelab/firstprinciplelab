'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "components.docs.partials.sidebar-nav-original",
  "file": "components/docs/partials/sidebar-nav-original.rnv",
  "hash": "c3bc1473a9e1a1ee5e389c86b1ba6e3269092c84f58cf8bf7732ca06f0b95d80",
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
{
  const __rn_d = data;
  if (__rn_d["items"] === undefined) __rn_d["items"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("items");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("items");
  if (__rn_d["docsNavTree"] === undefined) __rn_d["docsNavTree"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNavTree");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNavTree");
  if (__rn_d["docsSection"] === undefined) __rn_d["docsSection"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSection");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSection");
  if (__rn_d["docsNode"] === undefined) __rn_d["docsNode"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNode");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNode");
  if (__rn_d["docsBasePath"] === undefined) __rn_d["docsBasePath"] = ('/docs/1.x');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBasePath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBasePath");
  if (__rn_d["docsCurrentPath"] === undefined) __rn_d["docsCurrentPath"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsCurrentPath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsCurrentPath");
  if (__rn_d["maxDepth"] === undefined) __rn_d["maxDepth"] = (24);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("maxDepth");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("maxDepth");
}

_out += "\n\n";
if (Array.isArray(data.items) && data.items.length) {
_out += "\n  ";
data.$sys.startComponent('docs.partials.nav-tree', {
    items: data.items,
    level: 0,
    maxDepth: data.maxDepth,
    docsBasePath: data.docsBasePath,
    docsCurrentPath: data.docsCurrentPath,
    docsSection: data.docsSection,
    docsNode: data.docsNode
  }, _out.length);
_out += "\n  ";
_out = await data.$sys.endComponent(_out);
_out += "\n";
} else if (Array.isArray(data.docsNavTree) && data.docsNavTree.length) {
_out += "\n  ";
data.$sys.startComponent('docs.partials.nav-tree', {
    items: data.docsNavTree,
    level: 0,
    maxDepth: data.maxDepth,
    docsBasePath: data.docsBasePath,
    docsCurrentPath: data.docsCurrentPath,
    docsSection: data.docsSection,
    docsNode: data.docsNode
  }, _out.length);
_out += "\n  ";
_out = await data.$sys.endComponent(_out);
_out += "\n";
} else {
_out += "\n  <div class=\"docs-sidebar-empty px-4 py-5 text-center text-body-secondary\">\n    <i class=\"icon-base ti tabler-list-tree icon-lg mb-2\"></i>\n    <p class=\"mb-1 fw-medium text-heading\">Navigation not configured</p>\n    <small>Add a <code>nav</code> tree to this documentation context.</small>\n  </div>\n";
}
_out += "\n";
return _out;
}
