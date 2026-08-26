'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "docs.partials.toc",
  "file": "docs/partials/toc.rnv",
  "hash": "b7c6f09f2857dcf033edaa1aee7f279c9f4550e4806cae4b5608d8aa28fae126",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      }
    ]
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
  if (__rn_d["minLevel"] === undefined) __rn_d["minLevel"] = (2);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("minLevel");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("minLevel");
  if (__rn_d["maxLevel"] === undefined) __rn_d["maxLevel"] = (4);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("maxLevel");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("maxLevel");
}

_out += "\n\n";
for (let item of (data.items ?? [])) {
_out += "\n  ";
if ((item.level ?? 2) >= (data.minLevel ?? 2) && (item.level ?? 2) <= (data.maxLevel ?? 4)) {
_out += "\n    <a\n      class=\"docs-toc-link\"";
_out += "\n      data-level=\"";
_out += escape(__rv_u((item.level ?? 2)));
_out += "\"";
_out += "\n      href=\"";
_out += "#";
_out += escape(__rv_u((item.id)));
_out += "\"";
_out += "\n    >\n      ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((item.text ?? item.title ?? 'Section')));
_out += "<!--/rv:t:2-->";
_out += "\n    </a>\n  ";
}
_out += "\n";
}
_out += "\n";
return _out;
}
