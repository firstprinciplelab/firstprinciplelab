'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "components.partials.meta",
  "file": "components/partials/meta.rnv",
  "hash": "491d245af712da01b8e115bf6ebe27c77bb0442f9074e0d1652d33354fab5dfc",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "components/docs/partials/meta"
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
_out += "<!-- resources/views/components/partials/meta.rnv -->\n";
{
  const __rn_d = data;
  if (__rn_d["docsSection"] === undefined) __rn_d["docsSection"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSection");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSection");
  if (__rn_d["docsNode"] === undefined) __rn_d["docsNode"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNode");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNode");
  if (__rn_d["docsShell"] === undefined) __rn_d["docsShell"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsShell");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsShell");
  if (__rn_d["docsChrome"] === undefined) __rn_d["docsChrome"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsChrome");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsChrome");
  if (__rn_d["docsBasePath"] === undefined) __rn_d["docsBasePath"] = ('/docs/1.x');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBasePath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBasePath");
  if (__rn_d["docsVersion"] === undefined) __rn_d["docsVersion"] = ('1.x');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsVersion");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsVersion");
  if (__rn_d["meta"] === undefined) __rn_d["meta"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("meta");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("meta");
}

_out += "\n\n";
data.$sys.startComponent('components/docs/partials/meta', {
  docsSection: data.docsSection,
  docsNode: data.docsNode,
  docsShell: data.docsShell,
  docsChrome: data.docsChrome,
  docsBasePath: data.docsBasePath,
  docsVersion: data.docsVersion,
  meta: data.meta
}, _out.length);
_out += "\n";
_out = await data.$sys.endComponent(_out);
_out += "\n";
return _out;
}
