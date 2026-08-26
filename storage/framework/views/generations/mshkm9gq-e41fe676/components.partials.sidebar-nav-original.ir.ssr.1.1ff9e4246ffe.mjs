'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "components.partials.sidebar-nav-original",
  "file": "components/partials/sidebar-nav-original.rnv",
  "hash": "1ff9e4246ffe0dd15b4aea17b8d62feda05407f40547bdadda611f8c696c9850",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "components/docs/partials/sidebar-nav"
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
data.$sys.startComponent('components/docs/partials/sidebar-nav', {
  items: data.items,
  docsNavTree: data.docsNavTree,
  docsSection: data.docsSection,
  docsNode: data.docsNode,
  docsBasePath: data.docsBasePath,
  docsCurrentPath: data.docsCurrentPath,
  maxDepth: data.maxDepth
}, _out.length);
_out += "\n";
_out = await data.$sys.endComponent(_out);
_out += "\n";
return _out;
}
