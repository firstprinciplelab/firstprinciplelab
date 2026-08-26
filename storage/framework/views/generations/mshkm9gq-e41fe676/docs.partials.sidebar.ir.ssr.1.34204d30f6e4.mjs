'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "docs.partials.sidebar",
  "file": "docs/partials/sidebar.rnv",
  "hash": "34204d30f6e45de740448a438a71568c13b14bd552d197730a068f0e4f6e9bfc",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "components/partials/sidebar-nav"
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
}

_out += "\n\n";
data.$sys.startComponent('components/partials/sidebar-nav', {
  items: (Array.isArray(data.items) && data.items.length) ? data.items : data.docsNavTree,
  docsNavTree: data.docsNavTree,
  docsSection: data.docsSection,
  docsNode: data.docsNode,
  docsBasePath: data.docsBasePath,
  docsCurrentPath: data.docsCurrentPath
}, _out.length);
_out += "\n";
_out = await data.$sys.endComponent(_out);
_out += "\n";
return _out;
}
