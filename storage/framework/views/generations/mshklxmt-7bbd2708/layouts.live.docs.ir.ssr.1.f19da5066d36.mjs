'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "layouts.live.docs",
  "file": "layouts/live/docs.rnv",
  "hash": "f19da5066d36c17932f158f6d6428879b67e5d99ff554675899c6b7b786f5f64",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.docs"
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
_out += "\n\n";
{
  const __rn_d = data;
  if (__rn_d["liveDocsPage"] === undefined) __rn_d["liveDocsPage"] = (true);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("liveDocsPage");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("liveDocsPage");
  if (__rn_d["liveDocsMode"] === undefined) __rn_d["liveDocsMode"] = ('page');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("liveDocsMode");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("liveDocsMode");
}

_out += "\n";
data.$sys.setExtends('layouts.docs');
_out += "\n";
return _out;
}
