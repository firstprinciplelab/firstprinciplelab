'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "docs-adassdf.partials.nav-tree",
  "file": "docs-adassdf/partials/nav-tree.rnv",
  "hash": "6cfc1947b2effbc9f30d62dae01cd90b5352f84575687a14b33d1322e2565ad5",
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
    "bindings": [
      {
        "id": 4,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 11,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 12,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 14,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 19,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 20,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 22,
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
_out += "<!-- resources/views/docs/partials/nav-tree.rnv -->\n";
{
  const __rn_d = data;
  if (__rn_d["items"] === undefined) __rn_d["items"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("items");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("items");
  if (__rn_d["level"] === undefined) __rn_d["level"] = (0);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("level");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("level");
  if (__rn_d["maxDepth"] === undefined) __rn_d["maxDepth"] = (24);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("maxDepth");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("maxDepth");
  if (__rn_d["docsBasePath"] === undefined) __rn_d["docsBasePath"] = ('/docs/1.x');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBasePath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBasePath");
  if (__rn_d["docsCurrentPath"] === undefined) __rn_d["docsCurrentPath"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsCurrentPath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsCurrentPath");
  if (__rn_d["docsSection"] === undefined) __rn_d["docsSection"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSection");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSection");
  if (__rn_d["docsNode"] === undefined) __rn_d["docsNode"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNode");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNode");
}

_out += "\n\n";
if ((data.level ?? 0) <= (data.maxDepth ?? 24)) {
_out += "\n  <ul";
_out += "\n    class=\"";
_out += escape(__rv_u(((data.level ?? 0) > 0 ? 'menu-sub' : 'menu-inner py-1')));
_out += "\"";
_out += "\n    data-docs-nav-level=\"";
_out += escape(__rv_u((data.level ?? 0)));
_out += "\"";
_out += "\n    ";
if ((data.level ?? 0) === 0) {
_out += " data-docs-sidebar-menu ";
}
_out += "\n  >\n    ";
for (let item of (data.items ?? [])) {
_out += "\n      ";
if (!(item.hidden ?? false)) {
_out += "\n        ";
if ((item.type ?? item.kind ?? '') === 'header') {
_out += "\n          <li";
_out += " class=\"";
_out += "menu-header small mt-2 ";
_out += escape(__rv_u((item.className ?? '')));
_out += "\"";
_out += ">\n            ";
if (item.icon) {
_out += "\n              <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((item.icon)));
_out += " me-1";
_out += "\"";
_out += "></i>\n            ";
}
_out += "\n            <span class=\"menu-header-text\">";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((item.label ?? item.title ?? item.name ?? 'Documentation')));
_out += "<!--/rv:t:4-->";
_out += "</span>\n          </li>\n        ";
} else if ((item.type ?? item.kind ?? '') === 'divider') {
_out += "\n          <li class=\"px-4 py-2\" role=\"separator\"><hr class=\"my-0\" /></li>\n        ";
} else if ((item.type ?? item.kind ?? '') === 'component' && item.component) {
_out += "\n          <li";
_out += " class=\"";
_out += "menu-item docs-nav-component ";
_out += escape(__rv_u((item.className ?? '')));
_out += "\"";
_out += ">\n            ";
data.$sys.startComponent(item.component, {
              item: item,
              level: data.level,
              docsBasePath: data.docsBasePath,
              docsCurrentPath: data.docsCurrentPath,
              docsSection: data.docsSection,
              docsNode: data.docsNode
            }, _out.length);
_out += "\n            ";
_out = await data.$sys.endComponent(_out);
_out += "\n          </li>\n        ";
} else {
_out += "\n          <li";
_out += "\n            class=\"";
_out += "menu-item ";
_out += escape(__rv_u(((item.isActive ?? item.active ?? false) ? 'active' : '')));
_out += " ";
_out += escape(__rv_u(((item.isOpen ?? item.open ?? false) ? 'open' : '')));
_out += " ";
_out += escape(__rv_u(((item.disabled ?? false) ? 'disabled' : '')));
_out += " ";
_out += escape(__rv_u((item.className ?? item.class ?? '')));
_out += "\"";
_out += "\n            data-docs-nav-key=\"";
_out += escape(__rv_u((item.key ?? item.id ?? item.docKey ?? '')));
_out += "\"";
_out += "\n            data-docs-nav-depth=\"";
_out += escape(__rv_u((data.level ?? 0)));
_out += "\"";
_out += "\n          >\n            ";
if (item.children && item.children.length) {
_out += "\n              <a\n                href=\"javascript:void(0);\"\n                class=\"menu-link menu-toggle\"\n                data-rn-no-sdspa";
_out += "\n                aria-expanded=\"";
_out += escape(__rv_u(((item.isOpen ?? item.open ?? false) ? 'true' : 'false')));
_out += "\"";
_out += "\n              >\n                ";
if (item.icon) {
_out += "\n                  <i";
_out += " class=\"";
_out += "menu-icon icon-base ti ";
_out += escape(__rv_u((item.icon)));
_out += "\"";
_out += "></i>\n                ";
}
_out += "\n\n                <div class=\"min-w-0 flex-grow-1\">\n                  <div class=\"text-truncate\">";
_out += "<!--rv:t:11-->";
_out += escape(__rv_u((item.label ?? item.title ?? item.name ?? 'Section')));
_out += "<!--/rv:t:11-->";
_out += "</div>\n                  ";
if (item.description) {
_out += "\n                    <small class=\"docs-nav-description text-body-secondary\">";
_out += "<!--rv:t:12-->";
_out += escape(__rv_u((item.description)));
_out += "<!--/rv:t:12-->";
_out += "</small>\n                  ";
}
_out += "\n                </div>\n\n                ";
if (item.badge) {
_out += "\n                  <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((item.badgeTone ?? 'primary')));
_out += " ms-auto";
_out += "\"";
_out += ">";
_out += "<!--rv:t:14-->";
_out += escape(__rv_u((item.badge)));
_out += "<!--/rv:t:14-->";
_out += "</span>\n                ";
}
_out += "\n              </a>\n\n              ";
data.$sys.startComponent('docs.partials.nav-tree', {
                items: item.children,
                level: (data.level ?? 0) + 1,
                maxDepth: data.maxDepth,
                docsBasePath: data.docsBasePath,
                docsCurrentPath: data.docsCurrentPath,
                docsSection: data.docsSection,
                docsNode: data.docsNode
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
} else {
_out += "\n              <a";
_out += "\n                href=\"";
_out += escape(__rv_u((item.href ?? item.url ?? item.path ?? '#')));
_out += "\"";
_out += "\n                class=\"menu-link\"\n                ";
if (item.target) {
_out += " target=\"";
_out += escape(__rv_u((item.target)));
_out += "\"";
_out += " ";
}
_out += "\n                ";
if (item.rel) {
_out += " rel=\"";
_out += escape(__rv_u((item.rel)));
_out += "\"";
_out += " ";
}
_out += "\n                ";
if (item.disabled ?? false) {
_out += " aria-disabled=\"true\" tabindex=\"-1\" ";
}
_out += "\n                ";
if (item.isActive ?? item.active ?? false) {
_out += " aria-current=\"page\" ";
}
_out += "\n              >\n                ";
if (item.icon) {
_out += "\n                  <i";
_out += " class=\"";
_out += "menu-icon icon-base ti ";
_out += escape(__rv_u((item.icon)));
_out += "\"";
_out += "></i>\n                ";
}
_out += "\n\n                <div class=\"min-w-0 flex-grow-1\">\n                  <div class=\"text-truncate\">";
_out += "<!--rv:t:19-->";
_out += escape(__rv_u((item.label ?? item.title ?? item.name ?? 'Documentation')));
_out += "<!--/rv:t:19-->";
_out += "</div>\n                  ";
if (item.description) {
_out += "\n                    <small class=\"docs-nav-description text-body-secondary\">";
_out += "<!--rv:t:20-->";
_out += escape(__rv_u((item.description)));
_out += "<!--/rv:t:20-->";
_out += "</small>\n                  ";
}
_out += "\n                </div>\n\n                ";
if (item.badge) {
_out += "\n                  <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((item.badgeTone ?? 'primary')));
_out += " ms-auto";
_out += "\"";
_out += ">";
_out += "<!--rv:t:22-->";
_out += escape(__rv_u((item.badge)));
_out += "<!--/rv:t:22-->";
_out += "</span>\n                ";
}
_out += "\n\n                ";
if (item.target === '_blank') {
_out += "\n                  <i class=\"icon-base ti tabler-external-link icon-xs ms-1\"></i>\n                ";
}
_out += "\n              </a>\n            ";
}
_out += "\n          </li>\n        ";
}
_out += "\n      ";
}
_out += "\n    ";
}
_out += "\n  </ul>\n";
}
_out += "\n";
return _out;
}
