'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "docs-adassdf.partials.section-summary",
  "file": "docs-adassdf/partials/section-summary.rnv",
  "hash": "8ae8be338401810b5cd76308c6da20de5765679855c1c33247b41b1de469d6d6",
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
      },
      {
        "id": 3,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 5,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 7,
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
_out += "<!-- resources/views/docs/partials/section-summary.rnv -->\n";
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
  if (__rn_d["docsTrail"] === undefined) __rn_d["docsTrail"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsTrail");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsTrail");
}

_out += "\n\n";
if ((data.docsChrome?.sectionSummary?.enabled ?? true) !== false && (data.docsNode?.title ?? data.docsSection?.title)) {
_out += "\n  <div class=\"docs-sidebar-section\" data-docs-section-summary>\n    <div class=\"d-flex align-items-start gap-2\">\n      ";
if (data.docsChrome?.sectionSummary?.icon ?? data.docsNode?.icon ?? data.docsChrome?.logo?.icon) {
_out += "\n        <span";
_out += " class=\"";
_out += "docs-sidebar-section-icon bg-label-";
_out += escape(__rv_u((data.docsChrome?.sectionSummary?.tone ?? data.docsChrome?.logo?.tone ?? 'primary')));
_out += "\"";
_out += ">\n          <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((data.docsChrome?.sectionSummary?.icon ?? data.docsNode?.icon ?? data.docsChrome?.logo?.icon)));
_out += "\"";
_out += "></i>\n        </span>\n      ";
}
_out += "\n\n      <div class=\"min-w-0 flex-grow-1\">\n        <div class=\"docs-sidebar-section-title text-truncate\">\n          ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.docsChrome?.sectionSummary?.title ?? data.docsNode?.title ?? data.docsSection?.title)));
_out += "<!--/rv:t:2-->";
_out += "\n        </div>\n\n        ";
if (data.docsChrome?.sectionSummary?.subtitle ?? data.docsNode?.subtitle ?? data.docsSection?.subtitle) {
_out += "\n          <div class=\"docs-sidebar-section-subtitle\">\n            ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.docsChrome?.sectionSummary?.subtitle ?? data.docsNode?.subtitle ?? data.docsSection?.subtitle)));
_out += "<!--/rv:t:3-->";
_out += "\n          </div>\n        ";
}
_out += "\n      </div>\n\n      ";
if (data.docsChrome?.sectionSummary?.badge) {
_out += "\n        <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((data.docsChrome?.sectionSummary?.badgeTone ?? 'primary')));
_out += "\"";
_out += ">\n          ";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.docsChrome?.sectionSummary?.badge)));
_out += "<!--/rv:t:5-->";
_out += "\n        </span>\n      ";
}
_out += "\n    </div>\n\n    ";
if ((data.docsChrome?.sectionSummary?.showTrail ?? false) && Array.isArray(data.docsTrail) && data.docsTrail.length > 1) {
_out += "\n      <div class=\"docs-sidebar-section-trail mt-2\">\n        ";
for (let node of data.docsTrail) {
_out += "\n          <a";
_out += " href=\"";
_out += escape(__rv_u((node.home ?? '#')));
_out += "\"";
_out += " class=\"small text-body-secondary\">";
_out += "<!--rv:t:7-->";
_out += escape(__rv_u((node.title ?? node.key)));
_out += "<!--/rv:t:7-->";
_out += "</a>\n          ";
if (!node.current) {
_out += "\n            <span class=\"text-body-secondary\">/</span>\n          ";
}
_out += "\n        ";
}
_out += "\n      </div>\n    ";
}
_out += "\n  </div>\n";
}
_out += "\n";
return _out;
}
