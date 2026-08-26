'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "components.docs.partials.footer",
  "file": "components/docs/partials/footer.rnv",
  "hash": "c1d188be5f7c87cfed0c877e74eefc028505822aa41bce4934bb41baacfe5488",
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
_out += "<!-- resources/views/components/docs/partials/footer.rnv -->\n";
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
}

_out += "\n\n<div class=\"d-grid gap-2\">\n  ";
if (Array.isArray(data.docsChrome?.sidebarFooter?.links) && data.docsChrome.sidebarFooter.links.length) {
_out += "\n    ";
for (let link of data.docsChrome?.sidebarFooter?.links) {
_out += "\n      <a";
_out += "\n        class=\"";
_out += "btn btn-sm btn-";
_out += escape(__rv_u((link.variant ?? 'label-secondary')));
_out += " ";
_out += escape(__rv_u((link.className ?? '')));
_out += "\"";
_out += "\n        href=\"";
_out += escape(__rv_u((link.href ?? '#')));
_out += "\"";
_out += "\n        ";
if (link.target) {
_out += " target=\"";
_out += escape(__rv_u((link.target)));
_out += "\"";
_out += " ";
}
_out += "\n        ";
if (link.rel) {
_out += " rel=\"";
_out += escape(__rv_u((link.rel)));
_out += "\"";
_out += " ";
} else if (link.target === '_blank') {
_out += " rel=\"noopener noreferrer\" ";
}
_out += "\n      >\n        ";
if (link.icon) {
_out += "\n          <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((link.icon)));
_out += " me-1";
_out += "\"";
_out += "></i>\n        ";
}
_out += "\n        ";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((link.label ?? link.title ?? 'Link')));
_out += "<!--/rv:t:5-->";
_out += "\n        ";
if (link.badge) {
_out += "\n          <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((link.badgeTone ?? 'primary')));
_out += " ms-auto";
_out += "\"";
_out += ">";
_out += "<!--rv:t:7-->";
_out += escape(__rv_u((link.badge)));
_out += "<!--/rv:t:7-->";
_out += "</span>\n        ";
}
_out += "\n      </a>\n    ";
}
_out += "\n  ";
} else {
_out += "\n    <a\n      class=\"btn btn-sm btn-label-secondary\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.docsSection?.github ?? data.docsShell?.github ?? 'https://github.com/rawnode')));
_out += "\"";
_out += "\n      target=\"_blank\"\n      rel=\"noopener noreferrer\"\n    >\n      <i class=\"icon-base ti tabler-brand-github me-1\"></i>\n      GitHub\n    </a>\n\n    <a class=\"btn btn-sm btn-text-secondary\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsSection?.support ?? data.docsShell?.support ?? '/docs/support')));
_out += "\"";
_out += ">\n      <i class=\"icon-base ti tabler-lifebuoy me-1\"></i>\n      Get help\n    </a>\n  ";
}
_out += "\n</div>\n";
return _out;
}
