'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "components.navigation.app-menu",
  "file": "components/navigation/app-menu.rnv",
  "hash": "981b07ad9919657f0c826d78d6f12cfd9c5d044d598027c8ecdb8562052b9d6e",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "components.navigation.app-menu"
  ],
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
        "id": 12,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 13,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 15,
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
        "id": 21,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 23,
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
_out += "<!-- resources/views/components/navigation/app-menu.rnv -->\n\n";
{
  const __rn_d = data;
  if (__rn_d["items"] === undefined) __rn_d["items"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("items");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("items");
  if (__rn_d["level"] === undefined) __rn_d["level"] = (0);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("level");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("level");
  if (__rn_d["maxDepth"] === undefined) __rn_d["maxDepth"] = (12);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("maxDepth");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("maxDepth");
}

_out += "\n\n";
if ((data.level ?? 0) <= (data.maxDepth ?? 12)) {
_out += "\n  <ul";
_out += "\n    class=\"";
_out += escape(__rv_u(((data.level ?? 0) > 0 ? 'menu-sub' : 'menu-inner py-1')));
_out += "\"";
_out += "\n    data-app-menu-level=\"";
_out += escape(__rv_u((data.level ?? 0)));
_out += "\"";
_out += "\n    ";
if ((data.level ?? 0) === 0) {
_out += "\n      data-app-menu\n      data-rn-key=\"app-navigation\"\n    ";
}
_out += "\n  >\n    ";
for (let item of (data.items ?? [])) {
_out += "\n      ";
if (!(item.hidden ?? false)) {
_out += "\n        ";
if ((item.type ?? '') === 'header') {
_out += "\n          <li";
_out += "\n            class=\"";
_out += "menu-header small ";
_out += escape(__rv_u((item.className ?? '')));
_out += "\"";
_out += "\n            data-app-menu-key=\"";
_out += escape(__rv_u((item.key ?? '')));
_out += "\"";
_out += "\n          >\n            ";
if (item.icon) {
_out += "\n              <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((item.icon)));
_out += " me-1";
_out += "\"";
_out += "></i>\n            ";
}
_out += "\n\n            <span class=\"menu-header-text\">\n              ";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((item.label ?? item.title ?? 'Navigation')));
_out += "<!--/rv:t:5-->";
_out += "\n            </span>\n          </li>\n\n        ";
} else if ((item.type ?? '') === 'divider') {
_out += "\n          <li\n            class=\"px-4 py-2\"\n            role=\"separator\"";
_out += "\n            data-app-menu-key=\"";
_out += escape(__rv_u((item.key ?? '')));
_out += "\"";
_out += "\n          >\n            <hr class=\"my-0\" />\n          </li>\n\n        ";
} else {
_out += "\n          <li";
_out += "\n            class=\"";
_out += "menu-item ";
_out += escape(__rv_u(((item.active ?? false) ? 'active' : '')));
_out += " ";
_out += escape(__rv_u(((item.open ?? false) ? 'open' : '')));
_out += " ";
_out += escape(__rv_u(((item.disabled ?? false) ? 'disabled' : '')));
_out += " ";
_out += escape(__rv_u((item.className ?? '')));
_out += "\"";
_out += "\n            data-app-menu-key=\"";
_out += escape(__rv_u((item.key ?? '')));
_out += "\"";
_out += "\n            data-app-menu-depth=\"";
_out += escape(__rv_u((data.level ?? 0)));
_out += "\"";
_out += "\n          >\n            ";
if (item.children && item.children.length) {
_out += "\n              <!--\n                Vuexy owns this disclosure toggle. It is not a navigation URL.\n              -->\n              <a\n                href=\"javascript:void(0);\"\n                class=\"menu-link menu-toggle\"\n                data-rn-sdspa=\"false\"\n                data-no-sdspa";
_out += "\n                aria-expanded=\"";
_out += escape(__rv_u(((item.open ?? false) ? 'true' : 'false')));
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
_out += "\n\n                <div class=\"min-w-0 flex-grow-1\">\n                  <div class=\"text-truncate\">\n                    ";
_out += "<!--rv:t:12-->";
_out += escape(__rv_u((item.label ?? item.title ?? 'Section')));
_out += "<!--/rv:t:12-->";
_out += "\n                  </div>\n\n                  ";
if (item.description) {
_out += "\n                    <small class=\"text-body-secondary text-truncate d-block\">\n                      ";
_out += "<!--rv:t:13-->";
_out += escape(__rv_u((item.description)));
_out += "<!--/rv:t:13-->";
_out += "\n                    </small>\n                  ";
}
_out += "\n                </div>\n\n                ";
if (item.badge) {
_out += "\n                  <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((item.badgeTone ?? 'primary')));
_out += " ms-auto";
_out += "\"";
_out += ">\n                    ";
_out += "<!--rv:t:15-->";
_out += escape(__rv_u((item.badge)));
_out += "<!--/rv:t:15-->";
_out += "\n                  </span>\n                ";
}
_out += "\n              </a>\n\n              ";
data.$sys.startComponent('components.navigation.app-menu', {
                items: item.children,
                level: (data.level ?? 0) + 1,
                maxDepth: data.maxDepth
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n\n            ";
} else {
_out += "\n              <!--\n                A normal same-origin href is enough. RawNode SDSPA intercepts it.\n              -->\n              <a";
_out += "\n                href=\"";
_out += escape(__rv_u((item.href ?? '#')));
_out += "\"";
_out += "\n                class=\"menu-link\"\n\n                ";
if (item.target) {
_out += "\n                  target=\"";
_out += escape(__rv_u((item.target)));
_out += "\"";
_out += "\n                ";
}
_out += "\n\n                ";
if (item.rel) {
_out += "\n                  rel=\"";
_out += escape(__rv_u((item.rel)));
_out += "\"";
_out += "\n                ";
}
_out += "\n\n                ";
if (item.noSdspa ?? false) {
_out += "\n                  data-rn-sdspa=\"false\"\n                  data-no-sdspa\n                ";
}
_out += "\n\n                ";
if (item.disabled ?? false) {
_out += "\n                  aria-disabled=\"true\"\n                  tabindex=\"-1\"\n                ";
}
_out += "\n\n                ";
if (item.active ?? false) {
_out += "\n                  aria-current=\"page\"\n                ";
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
_out += "\n\n                <div class=\"min-w-0 flex-grow-1\">\n                  <div class=\"text-truncate\">\n                    ";
_out += "<!--rv:t:20-->";
_out += escape(__rv_u((item.label ?? item.title ?? 'Page')));
_out += "<!--/rv:t:20-->";
_out += "\n                  </div>\n\n                  ";
if (item.description) {
_out += "\n                    <small class=\"text-body-secondary text-truncate d-block\">\n                      ";
_out += "<!--rv:t:21-->";
_out += escape(__rv_u((item.description)));
_out += "<!--/rv:t:21-->";
_out += "\n                    </small>\n                  ";
}
_out += "\n                </div>\n\n                ";
if (item.badge) {
_out += "\n                  <span";
_out += " class=\"";
_out += "badge bg-label-";
_out += escape(__rv_u((item.badgeTone ?? 'primary')));
_out += " ms-auto";
_out += "\"";
_out += ">\n                    ";
_out += "<!--rv:t:23-->";
_out += escape(__rv_u((item.badge)));
_out += "<!--/rv:t:23-->";
_out += "\n                  </span>\n                ";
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
return _out;
}
