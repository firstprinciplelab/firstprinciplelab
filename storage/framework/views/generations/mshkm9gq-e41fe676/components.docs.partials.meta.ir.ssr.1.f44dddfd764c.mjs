'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "components.docs.partials.meta",
  "file": "components/docs/partials/meta.rnv",
  "hash": "f44dddfd764c710feeb15265f7655ed50c23c2e1aa7b448768db474e48f9fef0",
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
        "id": 1,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 2,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 8,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 10,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 17,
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
_out += "<!-- resources/views/components/docs/partials/meta.rnv -->\n";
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
if ((data.docsChrome?.versionMenu?.enabled ?? true) !== false) {
_out += "\n  <div class=\"dropdown w-100\" data-docs-version-menu>\n    <button\n      class=\"btn btn-label-secondary dropdown-toggle w-100 d-flex align-items-center justify-content-between\"\n      type=\"button\"\n      data-bs-toggle=\"dropdown\"\n      aria-expanded=\"false\"\n      data-rn-no-sdspa\n    >\n      <span class=\"d-flex align-items-center gap-2 min-w-0\">\n        <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((data.docsChrome?.versionMenu?.icon ?? 'tabler-versions')));
_out += "\"";
_out += "></i>\n        <span class=\"text-truncate\" data-docs-version-label>\n          ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.docsChrome?.versionMenu?.label ?? 'Version')));
_out += "<!--/rv:t:1-->";
_out += " ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.docsVersion ?? data.docsShell?.version ?? data.meta?.version ?? '1.x')));
_out += "<!--/rv:t:2-->";
_out += "\n        </span>\n      </span>\n    </button>\n\n    <ul class=\"dropdown-menu w-100\">\n      ";
if (Array.isArray(data.docsChrome?.versions) && data.docsChrome.versions.length) {
_out += "\n        ";
for (let version of data.docsChrome?.versions) {
_out += "\n          <li>\n            <a";
_out += "\n              class=\"";
_out += "dropdown-item ";
_out += escape(__rv_u(((version.current ?? false) ? 'active' : '')));
_out += "\"";
_out += "\n              href=\"";
_out += escape(__rv_u((version.href ?? '#')));
_out += "\"";
_out += "\n              data-docs-version-value=\"";
_out += escape(__rv_u((version.value ?? version.label ?? '')));
_out += "\"";
_out += "\n              ";
if (version.target) {
_out += " target=\"";
_out += escape(__rv_u((version.target)));
_out += "\"";
_out += " ";
}
_out += "\n              ";
if (version.target === '_blank') {
_out += " rel=\"noopener noreferrer\" ";
}
_out += "\n            >\n              ";
if (version.icon) {
_out += "\n                <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((version.icon)));
_out += " me-2";
_out += "\"";
_out += "></i>\n              ";
}
_out += "\n              ";
_out += "<!--rv:t:8-->";
_out += escape(__rv_u((version.label ?? version.value ?? 'Version')));
_out += "<!--/rv:t:8-->";
_out += "\n              ";
if (version.badge) {
_out += "\n                <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((version.badgeTone ?? 'primary')));
_out += " ms-auto";
_out += "\"";
_out += ">";
_out += "<!--rv:t:10-->";
_out += escape(__rv_u((version.badge)));
_out += "<!--/rv:t:10-->";
_out += "</span>\n              ";
}
_out += "\n            </a>\n          </li>\n        ";
}
_out += "\n      ";
} else {
_out += "\n        <li><a class=\"dropdown-item\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsSection?.versions?.stable ?? data.docsBasePath ?? '/docs/1.x')));
_out += "\"";
_out += " data-docs-version-value=\"1.x\">1.x Stable</a></li>\n        <li><a class=\"dropdown-item\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsSection?.versions?.next ?? '/docs/next')));
_out += "\"";
_out += " data-docs-version-value=\"next\">Next</a></li>\n      ";
}
_out += "\n\n      ";
if (data.docsSection?.changelog ?? data.docsShell?.changelog ?? data.docsChrome?.versionMenu?.changelog) {
_out += "\n        <li><hr class=\"dropdown-divider\" /></li>\n        <li>\n          <a class=\"dropdown-item\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsChrome?.versionMenu?.changelog ?? data.docsSection?.changelog ?? data.docsShell?.changelog)));
_out += "\"";
_out += ">\n            <i class=\"icon-base ti tabler-history me-2\"></i>\n            Changelog\n          </a>\n        </li>\n      ";
}
_out += "\n    </ul>\n  </div>\n";
}
_out += "\n\n";
if (Array.isArray(data.docsChrome?.metaLinks) && data.docsChrome.metaLinks.length) {
_out += "\n  <div class=\"docs-sidebar-meta-links d-grid gap-1 mt-3\">\n    ";
for (let link of data.docsChrome?.metaLinks) {
_out += "\n      <a\n        class=\"btn btn-sm btn-text-secondary justify-content-start\"";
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
if (link.target === '_blank') {
_out += " rel=\"noopener noreferrer\" ";
}
_out += "\n      >\n        ";
if (link.icon) {
_out += "\n          <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((link.icon)));
_out += " me-2";
_out += "\"";
_out += "></i>\n        ";
}
_out += "\n        <span class=\"text-truncate\">";
_out += "<!--rv:t:17-->";
_out += escape(__rv_u((link.label ?? link.title ?? 'Related')));
_out += "<!--/rv:t:17-->";
_out += "</span>\n      </a>\n    ";
}
_out += "\n  </div>\n";
}
_out += "\n";
return _out;
}
