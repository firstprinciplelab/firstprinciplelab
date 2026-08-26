'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "components.docs.partials.logo",
  "file": "components/docs/partials/logo.rnv",
  "hash": "bf871051cbf91be9e431078c3e77fc9dd0514fc36a19363de422d4f6aaaaedba",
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
        "id": 9,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 11,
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
_out += "<!-- resources/views/components/docs/partials/logo.rnv -->\n";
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
}

_out += "\n\n<a";
_out += "\n  href=\"";
_out += escape(__rv_u((data.docsChrome?.logo?.href ?? data.docsShell?.home ?? data.docsSection?.home ?? data.docsBasePath ?? '/docs/1.x')));
_out += "\"";
_out += "\n  class=\"";
_out += "app-brand-link docs-brand-link ";
_out += escape(__rv_u((data.docsChrome?.logo?.className ?? '')));
_out += "\"";
_out += "\n  aria-label=\"";
_out += escape(__rv_u((data.docsChrome?.logo?.ariaLabel ?? data.docsChrome?.logo?.text ?? data.docsShell?.title ?? data.docsSection?.title ?? 'RawNode')));
_out += " documentation home";
_out += "\"";
_out += "\n>\n  ";
if (data.docsChrome?.logo?.src) {
_out += "\n    <span class=\"app-brand-logo docs-brand-logo\" aria-hidden=\"true\">\n      <img";
_out += "\n        src=\"";
_out += escape(__rv_u((data.docsChrome?.logo?.src)));
_out += "\"";
_out += "\n        alt=\"\"";
_out += "\n        width=\"";
_out += escape(__rv_u((data.docsChrome?.logo?.width ?? 32)));
_out += "\"";
_out += "\n        height=\"";
_out += escape(__rv_u((data.docsChrome?.logo?.height ?? 22)));
_out += "\"";
_out += "\n        loading=\"eager\"\n        decoding=\"async\"\n      />\n    </span>\n  ";
} else if (data.docsChrome?.logo?.icon) {
_out += "\n    <span";
_out += "\n      class=\"";
_out += "app-brand-logo docs-brand-logo docs-brand-icon bg-label-";
_out += escape(__rv_u((data.docsChrome?.logo?.tone ?? 'primary')));
_out += "\"";
_out += "\n      aria-hidden=\"true\"\n    >\n      <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((data.docsChrome?.logo?.icon)));
_out += "\"";
_out += "></i>\n    </span>\n  ";
} else {
_out += "\n    <span";
_out += " class=\"";
_out += "app-brand-logo docs-brand-logo text-";
_out += escape(__rv_u((data.docsChrome?.logo?.tone ?? 'primary')));
_out += "\"";
_out += " aria-hidden=\"true\">\n      <svg width=\"32\" height=\"22\" viewBox=\"0 0 32 22\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n        <path d=\"M2 4.6C2 2.06 4.06 0 6.6 0H18.2L30 10.92L18.2 22H6.6C4.06 22 2 19.94 2 17.4V4.6Z\" fill=\"currentColor\" />\n        <path d=\"M8.1 5.05H13.45C17.3 5.05 19.55 6.87 19.55 10.05C19.55 12.2 18.48 13.78 16.55 14.57L20.55 18.2H16.25L12.87 15.05H11.38V18.2H8.1V5.05ZM11.38 7.8V12.3H13.3C15.2 12.3 16.22 11.52 16.22 10.05C16.22 8.58 15.2 7.8 13.3 7.8H11.38Z\" fill=\"var(--bs-body-bg)\" />\n        <circle cx=\"24.7\" cy=\"5.35\" r=\"1.45\" fill=\"var(--bs-body-bg)\" />\n        <circle cx=\"26.9\" cy=\"10.95\" r=\"1.15\" fill=\"var(--bs-body-bg)\" />\n        <circle cx=\"24.7\" cy=\"16.55\" r=\"1.45\" fill=\"var(--bs-body-bg)\" />\n      </svg>\n    </span>\n  ";
}
_out += "\n\n  <span class=\"app-brand-text docs-brand-text menu-text fw-bold ms-3 text-truncate\">\n    ";
_out += "<!--rv:t:9-->";
_out += escape(__rv_u((data.docsChrome?.logo?.text ?? data.docsShell?.brand ?? data.docsShell?.title ?? data.docsSection?.brand ?? data.docsSection?.title ?? 'RawNode')));
_out += "<!--/rv:t:9-->";
_out += "\n  </span>\n\n  ";
if ((data.docsChrome?.logo?.badge ?? 'Docs') !== false) {
_out += "\n    <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((data.docsChrome?.logo?.badgeTone ?? data.docsChrome?.logo?.tone ?? 'primary')));
_out += " ms-2";
_out += "\"";
_out += ">\n      ";
_out += "<!--rv:t:11-->";
_out += escape(__rv_u((data.docsChrome?.logo?.badge ?? 'Docs')));
_out += "<!--/rv:t:11-->";
_out += "\n    </span>\n  ";
}
_out += "\n</a>\n";
return _out;
}
