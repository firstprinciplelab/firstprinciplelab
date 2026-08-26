'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "layouts.more-drafts.docs-current",
  "file": "layouts/more-drafts/docs-current.rnv",
  "hash": "c9eb38396fba292aac346e339adc43269c7d5fd2397632830b441be27c4a50cc",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "docs.partials.nav-tree",
    "docs.partials.sidebar",
    "docs.partials.toc"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 8,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 40,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 72,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 73,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 75,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 76,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 77,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 78,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 79,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 80,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 81,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 82,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 83,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 84,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 85,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 91,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 92,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 94,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 96,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 98,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 99,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 102,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 103,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 104,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 105,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 109,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 110,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 120,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 121,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 122,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 123,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 124,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 125,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 126,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 127,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 128,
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
_out += "<!doctype html>\n<!-- resources/views/layouts/docs.rnv -->\n<html";
_out += "\n  lang=\"";
_out += escape(__rv_u((data.lang ?? 'en')));
_out += "\"";
_out += "\n  class=\"";
_out += "layout-navbar-fixed layout-menu-fixed layout-compact rawnode-docs-layout ";
_out += escape(__rv_u((data.htmlClass ?? '')));
_out += "\"";
_out += "\n  dir=\"";
_out += escape(__rv_u((data.dir ?? 'ltr')));
_out += "\"";
_out += "\n  data-skin=\"";
_out += escape(__rv_u((data.skin ?? 'default')));
_out += "\"";
_out += "\n  data-rn-docs-skin=\"";
_out += escape(__rv_u((data.docsSkin ?? 'node-emerald')));
_out += "\"";
_out += "\n  data-bs-theme=\"";
_out += escape(__rv_u((data.theme ?? 'dark')));
_out += "\"";
_out += "\n  data-assets-path=\"";
_out += escape(__rv_u((data.assetsPath ?? '/assets/')));
_out += "\"";
_out += "\n  data-template=\"vertical-menu-template-dark\"\n  data-rn-layout-key=\"rawnode.docs.vuexy.vertical\"";
_out += "\n  data-rn-docs-shell-build=\"";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += ">\n  <head>\n    <meta charset=\"utf-8\" />\n    <meta\n      name=\"viewport\"\n      content=\"width=device-width, initial-scale=1.0, minimum-scale=1.0, viewport-fit=cover\" />\n\n    <title>";
_out += data.$sys.yield('title', data.title ?? 'Documentation');
_out += " | ";
_out += "<!--rv:t:8-->";
_out += escape(__rv_u((data.appName ?? 'RawNode')));
_out += "<!--/rv:t:8-->";
_out += "</title>\n\n    <meta\n      name=\"description\"\n      content=\"@yield('description', description ?? 'Official RawNode framework documentation.')\"\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta name=\"robots\"";
_out += " content=\"";
_out += escape(__rv_u((data.robots ?? data.meta?.robots ?? 'index, follow')));
_out += "\"";
_out += " data-rn-head data-rn-spa-head data-rn-sdspa-head />\n    <meta name=\"application-name\"";
_out += " content=\"";
_out += escape(__rv_u((data.appName ?? 'RawNode')));
_out += " Documentation";
_out += "\"";
_out += " />\n    <meta\n      name=\"theme-color\"";
_out += "\n      content=\"";
_out += escape(__rv_u((data.themeColor ?? data.meta?.themeColor ?? '#0c121c')));
_out += "\"";
_out += "\n      data-theme-color-dark=\"";
_out += escape(__rv_u((data.themeColorDark ?? '#0c121c')));
_out += "\"";
_out += "\n      data-theme-color-light=\"";
_out += escape(__rv_u((data.themeColorLight ?? '#f4f7f5')));
_out += "\"";
_out += "\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta name=\"color-scheme\" content=\"light dark\" />\n    <meta name=\"generator\" content=\"RawNode\" />\n    <meta name=\"docs-version\"";
_out += " content=\"";
_out += escape(__rv_u((data.docsVersion ?? '1.x')));
_out += "\"";
_out += " />\n    <meta\n      name=\"rawnode-docs-skin\"";
_out += "\n      content=\"";
_out += escape(__rv_u((data.docsSkin ?? 'node-emerald')));
_out += "\"";
_out += "\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta\n      name=\"rawnode-layout-key\"\n      content=\"rawnode.docs.vuexy.vertical\"\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta\n      name=\"rawnode-docs-shell-build\"";
_out += "\n      content=\"";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta\n      name=\"rawnode-docs-runtime-src\"";
_out += "\n      content=\"";
_out += escape(__rv_u((data.asset('js/rawnode-docs.js'))));
_out += "?v=";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta\n      name=\"rawnode-docs-runtime-version\"\n      content=\"10\"\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta\n      name=\"csrf-token\"";
_out += "\n      content=\"";
_out += escape(__rv_u((data.csrfToken ?? data.csrf ?? '')));
_out += "\"";
_out += "\n      data-rn-head\n      data-rn-spa-head\n      data-rn-sdspa-head />\n\n    <link rel=\"canonical\"";
_out += " href=\"";
_out += escape(__rv_u((data.canonicalUrl ?? data.meta?.canonical ?? data.currentUrl ?? '')));
_out += "\"";
_out += " data-rn-head data-rn-spa-head data-rn-sdspa-head />\n\n    <meta property=\"og:type\" content=\"article\" data-rn-head data-rn-spa-head data-rn-sdspa-head />\n    <meta property=\"og:site_name\"";
_out += " content=\"";
_out += escape(__rv_u((data.appName ?? 'RawNode')));
_out += " Documentation";
_out += "\"";
_out += " data-rn-head data-rn-spa-head data-rn-sdspa-head />\n    <meta property=\"og:title\" content=\"@yield('title', title ?? 'Documentation')\" data-rn-head data-rn-spa-head data-rn-sdspa-head />\n    <meta\n      property=\"og:description\"\n      content=\"@yield('description', description ?? 'Official RawNode framework documentation.')\"\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n    <meta property=\"og:url\"";
_out += " content=\"";
_out += escape(__rv_u((data.canonicalUrl ?? data.meta?.canonical ?? data.currentUrl ?? '')));
_out += "\"";
_out += " data-rn-head data-rn-spa-head data-rn-sdspa-head />\n\n    <meta name=\"twitter:card\" content=\"summary_large_image\" data-rn-head data-rn-spa-head data-rn-sdspa-head />\n    <meta name=\"twitter:title\" content=\"@yield('title', title ?? 'Documentation')\" data-rn-head data-rn-spa-head data-rn-sdspa-head />\n    <meta\n      name=\"twitter:description\"\n      content=\"@yield('description', description ?? 'Official RawNode framework documentation.')\"\n      data-rn-head\n      data-rn-spa-head data-rn-sdspa-head />\n\n    ";
_out += data.$sys.yield('meta');
_out += "\n    ";
_out += data.$sys.stack('meta');
_out += "\n\n    <!-- Favicon / app identity -->\n    <link\n      rel=\"icon\"\n      type=\"image/x-icon\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('img/favicon/favicon.ico'))));
_out += "\"";
_out += "\n      data-rn-asset-id=\"docs-favicon\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n    <link\n      rel=\"apple-touch-icon\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('img/favicon/apple-touch-icon.png'))));
_out += "\"";
_out += "\n      data-rn-asset-id=\"docs-apple-touch-icon\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n\n    <!-- Apply the stored light/dark/system preference before CSS paints. -->\n    <script";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-docs-theme-init.js'))));
_out += "?v=";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-core></script>\n\n    <!-- Typography -->\n    <link\n      rel=\"preconnect\"\n      href=\"https://fonts.googleapis.com\"\n      crossorigin=\"anonymous\"\n      data-rn-asset-id=\"docs-fonts-google-preconnect\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n    <link\n      rel=\"preconnect\"\n      href=\"https://fonts.gstatic.com\"\n      crossorigin=\"anonymous\"\n      data-rn-asset-id=\"docs-fonts-static-preconnect\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n    <link\n      href=\"https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&amp;family=Public+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,500&amp;display=swap\"\n      rel=\"stylesheet\"\n      crossorigin=\"anonymous\"\n      data-rn-asset-id=\"docs-fonts-stylesheet\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('vendor/fonts/iconify-icons.css'))));
_out += "\"";
_out += "\n      data-rn-asset-id=\"docs-iconify-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n\n    <!-- Vuexy core CSS: intentionally minimal for documentation pages -->\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.css'))));
_out += "\"";
_out += "\n      data-rn-asset-id=\"docs-node-waves-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('vendor/css/core.css'))));
_out += "\"";
_out += "\n      data-rn-asset-id=\"docs-vuexy-core-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('css/demo.css'))));
_out += "\"";
_out += "\n      data-rn-asset-id=\"docs-vuexy-demo-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += "\n      data-rn-asset-id=\"docs-perfect-scrollbar-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n\n    <!-- RawNode documentation foundation. Required for Markdown tables, code,\n         article width, TOC, callouts, and responsive documentation chrome. -->\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('css/rawnode-docs.css'))));
_out += "?v=";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-docs-foundation-stylesheet\n      data-rn-asset-id=\"docs-foundation-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n\n    <!-- Optional Node-inspired RawNode skin. This is a managed SDSPA style,\n         not a core asset, so it can be added/changed across layout boundaries. -->\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('css/rawnode-docs-node-emerald.css'))));
_out += "?v=";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-docs-skin-stylesheet\n      data-rn-asset-id=\"docs-node-emerald-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n\n    <!-- First-paint fallback for raw Markdown tables/code. JavaScript upgrades\n         these elements after every navigation, but they remain readable even\n         if an optional docs controller fails. -->\n    <link\n      rel=\"stylesheet\"";
_out += "\n      href=\"";
_out += escape(__rv_u((data.asset('css/rawnode-docs-first-paint.css'))));
_out += "?v=";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-docs-first-paint-stylesheet\n      data-rn-asset-id=\"docs-first-paint-css\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core />\n\n\n    <!-- Native browser import map. It must precede every ESM page or shell module. -->\n    ";
_out += data.importmap(null, data.$sys);
_out += "\n    ";
_out += data.importmap_preload(['#sdspa', '#reactive', '#live', '#rawnode-live/browser', '#ws'], data.$sys);
_out += "\n\n    ";
_out += data.$sys.yield('vendorstyle');
_out += "\n    ";
_out += data.$sys.stack('vendorstyle');
_out += "\n    ";
_out += data.$sys.yield('pagestyle');
_out += "\n    ";
_out += data.$sys.stack('pagestyle');
_out += "\n\n    <!-- Optional destination preloads. These are discovered and reconciled\n         by SDSPA before DOM commit. -->\n    ";
if (data.meta && data.is_array(data.meta.preloads)) {
_out += "\n      ";
for (let preloadHref of data.meta?.preloads) {
_out += "\n        <link\n          rel=\"preload\"\n          as=\"style\"";
_out += "\n          href=\"";
_out += escape(__rv_u((preloadHref)));
_out += "\"";
_out += "\n          data-rn-asset-scope=\"page\" />\n      ";
}
_out += "\n    ";
}
_out += "\n\n    ";
if (data.meta && data.is_array(data.meta.modulePreloads)) {
_out += "\n      ";
for (let modulePreloadHref of data.meta?.modulePreloads) {
_out += "\n        <link\n          rel=\"modulepreload\"";
_out += "\n          href=\"";
_out += escape(__rv_u((modulePreloadHref)));
_out += "\"";
_out += "\n          data-rn-asset-scope=\"page\" />\n      ";
}
_out += "\n    ";
}
_out += "\n\n    <!-- Optional Markdown front-matter page styles:\n         styles: [/assets/css/diagram.css, /assets/css/api-explorer.css] -->\n    ";
if (data.meta && data.is_array(data.meta.styles)) {
_out += "\n      ";
for (let styleHref of data.meta?.styles) {
_out += "\n        <link\n          rel=\"stylesheet\"";
_out += "\n          href=\"";
_out += escape(__rv_u((styleHref)));
_out += "\"";
_out += "\n          data-rn-page-style\n          data-rn-lifetime=\"page\"\n          data-rn-asset-scope=\"page\" />\n      ";
}
_out += "\n    ";
}
_out += "\n\n    <!--\n      Compatibility-only classic page scripts. The production/strict SDSPA\n      profiles keep classic script execution disabled unless the application\n      explicitly opts in. New documentation behavior belongs in meta.modules.\n    -->\n    ";
if (data.meta && data.is_array(data.meta.scripts)) {
_out += "\n      ";
for (let scriptSrc of data.meta?.scripts) {
_out += "\n        <script\n          defer";
_out += "\n          src=\"";
_out += escape(__rv_u((scriptSrc)));
_out += "\"";
_out += "\n          data-rn-sdspa-classic\n          data-rn-lifetime=\"page\"";
_out += "\n          data-rn-timeout-ms=\"";
_out += escape(__rv_u((data.sdspaScriptTimeoutMs ?? 15000)));
_out += "\"";
_out += "></script>\n      ";
}
_out += "\n    ";
}
_out += "\n\n    <!--\n      Canonical page modules. The server discovers these declarations, imports\n      them before commit, and invokes mount()/unmount() through SDSPA lifecycle.\n    -->\n    ";
if (data.meta && data.is_array(data.meta.modules)) {
_out += "\n      ";
for (let moduleSrc of data.meta?.modules) {
_out += "\n        <script\n          type=\"module\"";
_out += "\n          src=\"";
_out += escape(__rv_u((moduleSrc)));
_out += "\"";
_out += "\n          data-rn-page-module\n          data-rn-lifetime=\"page\"";
_out += "\n          data-rn-timeout-ms=\"";
_out += escape(__rv_u((data.sdspaScriptTimeoutMs ?? 15000)));
_out += "\"";
_out += "></script>\n      ";
}
_out += "\n    ";
}
_out += "\n\n    ";
_out += data.$sys.stack('head');
_out += "\n    ";
_out += "<!--rv:h:40-->";
_out += __rv_raw(__rv_u((data.head ?? '')), "html");
_out += "<!--/rv:h:40-->";
_out += "\n\n    <!-- Vuexy helpers and theme configuration -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/helpers.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/config.js'))));
_out += "\"";
_out += " data-rn-core></script>\n  </head>\n\n  ";
{
  const __rn_d = data;
  if (__rn_d["docsSection"] === undefined) __rn_d["docsSection"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSection");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSection");
  if (__rn_d["docsNode"] === undefined) __rn_d["docsNode"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNode");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNode");
  if (__rn_d["docsNodeKey"] === undefined) __rn_d["docsNodeKey"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNodeKey");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNodeKey");
  if (__rn_d["docsRootSection"] === undefined) __rn_d["docsRootSection"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsRootSection");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsRootSection");
  if (__rn_d["docsParent"] === undefined) __rn_d["docsParent"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsParent");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsParent");
  if (__rn_d["docsAncestors"] === undefined) __rn_d["docsAncestors"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsAncestors");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsAncestors");
  if (__rn_d["docsTrail"] === undefined) __rn_d["docsTrail"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsTrail");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsTrail");
  if (__rn_d["docsChildren"] === undefined) __rn_d["docsChildren"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsChildren");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsChildren");
  if (__rn_d["docsSiblings"] === undefined) __rn_d["docsSiblings"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSiblings");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSiblings");
  if (__rn_d["docsDepth"] === undefined) __rn_d["docsDepth"] = (0);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsDepth");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsDepth");
  if (__rn_d["docsBreadcrumbs"] === undefined) __rn_d["docsBreadcrumbs"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBreadcrumbs");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBreadcrumbs");
  if (__rn_d["docsShell"] === undefined) __rn_d["docsShell"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsShell");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsShell");
  if (__rn_d["docsChrome"] === undefined) __rn_d["docsChrome"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsChrome");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsChrome");
  if (__rn_d["docsSidebar"] === undefined) __rn_d["docsSidebar"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSidebar");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSidebar");
  if (__rn_d["docsSlots"] === undefined) __rn_d["docsSlots"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsSlots");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsSlots");
  if (__rn_d["docsNavTree"] === undefined) __rn_d["docsNavTree"] = ([]);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsNavTree");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsNavTree");
  if (__rn_d["docsBasePath"] === undefined) __rn_d["docsBasePath"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBasePath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBasePath");
  if (__rn_d["docsCurrentPath"] === undefined) __rn_d["docsCurrentPath"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsCurrentPath");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsCurrentPath");
  if (__rn_d["docsCurrentDocKey"] === undefined) __rn_d["docsCurrentDocKey"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsCurrentDocKey");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsCurrentDocKey");
  if (__rn_d["docsVersion"] === undefined) __rn_d["docsVersion"] = ('1.x');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsVersion");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsVersion");
  if (__rn_d["docsLayoutVersion"] === undefined) __rn_d["docsLayoutVersion"] = ('1');
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsLayoutVersion");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsLayoutVersion");
  if (__rn_d["docsBuildId"] === undefined) __rn_d["docsBuildId"] = (null);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("docsBuildId");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("docsBuildId");
  if (__rn_d["sdspaEnabled"] === undefined) __rn_d["sdspaEnabled"] = (true);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("sdspaEnabled");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("sdspaEnabled");
  if (__rn_d["sdspaTraceEnabled"] === undefined) __rn_d["sdspaTraceEnabled"] = (false);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("sdspaTraceEnabled");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("sdspaTraceEnabled");
  if (__rn_d["sdspaTraceConsole"] === undefined) __rn_d["sdspaTraceConsole"] = (false);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("sdspaTraceConsole");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("sdspaTraceConsole");
  if (__rn_d["sdspaScriptTimeoutMs"] === undefined) __rn_d["sdspaScriptTimeoutMs"] = (15000);
  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget("sdspaScriptTimeoutMs");
  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget("sdspaScriptTimeoutMs");
}

_out += "\n\n  <script";
_out += "\n    nonce=\"";
_out += escape(__rv_u((data.cspNonce ?? data.nonce ?? '')));
_out += "\"";
_out += "\n    data-rn-core>\n    (() => {\n      try {\n        const root = document.documentElement;\n        root.dataset.docsSidebarState = localStorage.getItem('rawnode:docs:sidebar') || 'open';\n        root.dataset.docsHeaderState = localStorage.getItem('rawnode:docs:header') || 'open';\n        root.dataset.docsTocState = localStorage.getItem('rawnode:docs:toc') || 'open';\n        root.dataset.docsReadingMode = localStorage.getItem('rawnode:docs:reading-mode') || 'normal';\n      } catch {}\n    })();\n  </script>\n\n  <body";
_out += "\n    class=\"";
_out += "rawnode-docs-body ";
_out += escape(__rv_u((data.bodyClass ?? '')));
_out += " ";
_out += escape(__rv_u((data.meta?.bodyClass ?? '')));
_out += " ";
_out += escape(__rv_u((data.docsSection?.bodyClass ?? '')));
_out += "\"";
_out += "\n    data-rn-docs-skin=\"";
_out += escape(__rv_u((data.docsSkin ?? 'node-emerald')));
_out += "\"";
_out += "\n    data-rn-docs-shell-build=\"";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n    data-rn-sdspa-body\n    data-rn-vuexy-shell=\"rawnode-docs-vertical\"";
_out += "\n    data-current-doc=\"";
_out += escape(__rv_u((data.docPath ?? data.docsCurrentPath ?? '')));
_out += "\"";
_out += "\n    data-current-section=\"";
_out += escape(__rv_u((data.docsNodeKey ?? data.docsSection?.fullKey ?? data.docsSection?.key ?? '')));
_out += "\"";
_out += "\n    data-docs-depth=\"";
_out += escape(__rv_u((data.docsDepth ?? 0)));
_out += "\"";
_out += "\n    data-docs-reading-mode=\"";
_out += escape(__rv_u((data.readingMode ?? 'normal')));
_out += "\"";
_out += "\n    data-docs-current-path=\"";
_out += escape(__rv_u((data.docsCurrentPath ?? data.currentUrl ?? '')));
_out += "\"";
_out += "\n    data-docs-current-key=\"";
_out += escape(__rv_u((data.docsCurrentDocKey ?? data.docPath ?? '')));
_out += "\"";
_out += ">\n    <a class=\"docs-skip-link\" href=\"#docs-article\">Skip to documentation content</a>\n\n    <div\n      id=\"rn-sdspa-progress\"\n      class=\"rn-sdspa-progress\"\n      data-rn-persist=\"sdspa-progress\"\n      aria-hidden=\"true\"><span></span></div>\n\n    <div\n      id=\"rn-docs-layout\"\n      class=\"layout-wrapper layout-content-navbar\"\n      data-rn-key=\"rawnode-docs-layout\"\n      data-rn-layout=\"rawnode.docs.vuexy.vertical\"";
_out += "\n      data-rn-layout-version=\"";
_out += escape(__rv_u((data.docsLayoutVersion ?? '1')));
_out += "\"";
_out += "\n      data-rn-layout-key=\"rawnode.docs.vuexy.vertical\"";
_out += "\n      data-rn-build=\"";
_out += escape(__rv_u((data.docsBuildId ?? data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-shell-build=\"";
_out += escape(__rv_u((data.docsBuildId ?? data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-docs-shell-build=\"";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-docs-skin=\"";
_out += escape(__rv_u((data.docsSkin ?? 'node-emerald')));
_out += "\"";
_out += "\n      data-rn-sdspa-shell\n      data-rn-sdspa-region=\"layout\">\n      <div class=\"layout-container\">\n        <!-- Documentation sidebar -->\n        <aside\n          id=\"layout-menu\"\n          class=\"layout-menu menu-vertical menu docs-sidebar\"\n          data-docs-sidebar\n          data-rn-key=\"docs-sidebar\"\n          data-rn-sdspa-region=\"sidebar\"\n          aria-label=\"RawNode documentation navigation\">\n          <div class=\"app-brand docs-brand\">\n            ";
if (data.docsSlots?.sidebarBeforeLogo) {
_out += "\n              ";
data.$sys.startComponent(data.docsSlots.sidebarBeforeLogo, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n\n            ";
if (data.docsSidebar?.logo) {
_out += "\n              ";
data.$sys.startComponent(data.docsSidebar.logo, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n\n            ";
if (data.docsSlots?.sidebarAfterLogo) {
_out += "\n              ";
data.$sys.startComponent(data.docsSlots.sidebarAfterLogo, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n\n            <a\n              href=\"javascript:void(0);\"\n              class=\"layout-menu-toggle menu-link text-large ms-auto\"\n              data-rn-no-sdspa data-no-sdspa\n              aria-label=\"Toggle documentation navigation\">\n              <i class=\"icon-base ti menu-toggle-icon d-none d-xl-block\"></i>\n              <i class=\"icon-base ti tabler-x d-block d-xl-none\"></i>\n            </a>\n          </div>\n\n          <div class=\"menu-inner-shadow\"></div>\n\n          <div class=\"docs-sidebar-tools px-4 pb-3\">\n            ";
if (data.docsSlots?.sidebarBeforeMeta) {
_out += "\n              ";
data.$sys.startComponent(data.docsSlots.sidebarBeforeMeta, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n\n            ";
if (data.docsSidebar?.meta) {
_out += "\n              ";
data.$sys.startComponent(data.docsSidebar.meta, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n\n            ";
if (data.docsSlots?.sidebarAfterMeta) {
_out += "\n              ";
data.$sys.startComponent(data.docsSlots.sidebarAfterMeta, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n          </div>\n\n          ";
if (data.docsSidebar?.summary) {
_out += "\n            <div class=\"docs-sidebar-section-wrap px-4 pb-3\">\n              ";
data.$sys.startComponent(data.docsSidebar.summary, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            </div>\n          ";
}
_out += "\n\n          ";
if (data.docsSlots?.sidebarBeforeNav) {
_out += "\n            ";
data.$sys.startComponent(data.docsSlots.sidebarBeforeNav, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n            ";
_out = await data.$sys.endComponent(_out);
_out += "\n          ";
}
_out += "\n\n          <nav\n            class=\"docs-sidebar-nav\"\n            data-docs-sidebar-nav\n            aria-label=\"Documentation sections\">\n            ";
if (data.docsSidebar?.nav) {
_out += "\n              ";
data.$sys.startComponent(data.docsSidebar.nav, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
} else if (data.docsNavTree && data.docsNavTree.length) {
_out += "\n              ";
data.$sys.startComponent('docs.partials.nav-tree', {
                items: data.docsNavTree,
                level: 0,
                maxDepth: 24,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsSection: data.docsSection,
                docsNode: data.docsNode
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
} else {
_out += "\n              ";
_out += await data.$sys.include('docs.partials.sidebar');
_out += "\n            ";
}
_out += "\n          </nav>\n\n          ";
if (data.docsSlots?.sidebarAfterNav) {
_out += "\n            ";
data.$sys.startComponent(data.docsSlots.sidebarAfterNav, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n            ";
_out = await data.$sys.endComponent(_out);
_out += "\n          ";
}
_out += "\n\n          <div class=\"docs-sidebar-footer px-4 py-3\">\n            ";
if (data.docsSlots?.sidebarBeforeFooter) {
_out += "\n              ";
data.$sys.startComponent(data.docsSlots.sidebarBeforeFooter, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n\n            ";
if (data.docsSidebar?.footer) {
_out += "\n              ";
data.$sys.startComponent(data.docsSidebar.footer, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n\n            ";
if (data.docsSlots?.sidebarAfterFooter) {
_out += "\n              ";
data.$sys.startComponent(data.docsSlots.sidebarAfterFooter, {
                docsSection: data.docsSection,
                docsNode: data.docsNode,
                docsNodeKey: data.docsNodeKey,
                docsRootSection: data.docsRootSection,
                docsParent: data.docsParent,
                docsAncestors: data.docsAncestors,
                docsTrail: data.docsTrail,
                docsChildren: data.docsChildren,
                docsSiblings: data.docsSiblings,
                docsDepth: data.docsDepth,
                docsBreadcrumbs: data.docsBreadcrumbs,
                docsShell: data.docsShell,
                docsChrome: data.docsChrome,
                docsSidebar: data.docsSidebar,
                docsSlots: data.docsSlots,
                docsNavTree: data.docsNavTree,
                docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                docsCurrentPath: data.docsCurrentPath,
                docsCurrentDocKey: data.docsCurrentDocKey,
                docsVersion: data.docsVersion,
                meta: data.meta,
                title: data.title,
                description: data.description,
                docPath: data.docPath,
                doc: data.doc
              }, _out.length);
_out += "\n              ";
_out = await data.$sys.endComponent(_out);
_out += "\n            ";
}
_out += "\n          </div>\n        </aside>\n        <!-- / Documentation sidebar -->\n\n        <!-- Mobile menu toggler -->\n        <div class=\"menu-mobile-toggler d-xl-none rounded-1\">\n          <a\n            href=\"javascript:void(0);\"\n            class=\"layout-menu-toggle menu-link text-large text-bg-secondary p-2 rounded-1\"\n            data-rn-no-sdspa data-no-sdspa\n            aria-label=\"Open documentation navigation\">\n            <i class=\"ti tabler-menu icon-base\"></i>\n            <i class=\"ti tabler-chevron-right icon-base\"></i>\n          </a>\n        </div>\n\n        <div class=\"layout-page\">\n          <!-- Documentation navbar -->\n          <nav\n            class=\"layout-navbar container-fluid navbar-detached navbar navbar-expand-xl align-items-center bg-navbar-theme docs-navbar\"\n            id=\"layout-navbar\"\n            data-rn-key=\"docs-navbar\"\n            data-rn-sdspa-region=\"navbar\"\n            aria-label=\"Documentation toolbar\">\n            <div class=\"layout-menu-toggle navbar-nav align-items-xl-center me-3 me-xl-0 d-xl-none\">\n              <a class=\"nav-item nav-link px-0 me-xl-6\" href=\"javascript:void(0)\" data-rn-no-sdspa data-no-sdspa aria-label=\"Open menu\">\n                <i class=\"icon-base ti tabler-menu-2 icon-md\"></i>\n              </a>\n            </div>\n\n            <div class=\"navbar-nav-right d-flex align-items-center justify-content-between w-100\" id=\"navbar-collapse\">\n              <div class=\"navbar-nav align-items-center flex-grow-1 docs-search-area\">\n                <div class=\"nav-item navbar-search-wrapper px-md-0 px-2 mb-0 w-100\">\n                  <button\n                    type=\"button\"\n                    class=\"nav-item nav-link docs-search-trigger d-flex align-items-center px-0 w-100 text-start\"\n                    data-docs-search-trigger\n                    data-rn-no-sdspa data-no-sdspa\n                    aria-label=\"Search RawNode documentation\">\n                    <i class=\"icon-base ti tabler-search icon-md me-2\"></i>\n                    <span\n                      class=\"d-inline-block text-body-secondary fw-normal flex-grow-1\"\n                      id=\"docs-autocomplete\"";
_out += "\n                      data-search-url=\"";
_out += escape(__rv_u((data.docsSearchUrl ?? '/docs/search')));
_out += "\"";
_out += "\n                      data-placeholder=\"Search RawNode documentation…\">\n                      Search RawNode documentation…\n                    </span>\n                    <kbd class=\"docs-kbd d-none d-md-inline-flex\">⌘ K</kbd>\n                  </button>\n                </div>\n              </div>\n\n              <ul class=\"navbar-nav flex-row align-items-center ms-md-auto docs-navbar-actions\">\n                <li class=\"nav-item d-none d-md-flex\">\n                  <a\n                    class=\"nav-link btn btn-text-secondary rounded-pill\"";
_out += "\n                    href=\"";
_out += escape(__rv_u((data.apiReferenceUrl ?? '/docs/1.x/api')));
_out += "\"";
_out += "\n                    title=\"API Reference\">\n                    <i class=\"icon-base ti tabler-braces icon-22px me-lg-2\"></i>\n                    <span class=\"d-none d-lg-inline\">API</span>\n                  </a>\n                </li>\n\n                <li class=\"nav-item d-none d-md-flex\">\n                  <a\n                    class=\"nav-link btn btn-text-secondary rounded-pill\"";
_out += "\n                    href=\"";
_out += escape(__rv_u((data.githubUrl ?? 'https://github.com/rawnode')));
_out += "\"";
_out += "\n                    target=\"_blank\"\n                    rel=\"noopener noreferrer\"\n                    title=\"RawNode on GitHub\">\n                    <i class=\"icon-base ti tabler-brand-github icon-22px me-lg-2\"></i>\n                    <span class=\"d-none d-lg-inline\">GitHub</span>\n                  </a>\n                </li>\n\n                <!-- Theme switcher -->\n                <li class=\"nav-item dropdown\">\n                  <a\n                    class=\"nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill\"\n                    id=\"nav-theme\"\n                    href=\"javascript:void(0);\"\n                    data-bs-toggle=\"dropdown\"\n                    data-rn-no-sdspa data-no-sdspa\n                    aria-label=\"Change color theme\">\n                    <i\n                      class=\"icon-base ti tabler-moon-stars icon-22px theme-icon-active text-heading\"\n                      data-icon=\"moon-stars\"></i>\n                    <span class=\"d-none ms-2\" id=\"nav-theme-text\">Toggle theme</span>\n                  </a>\n\n                  <ul class=\"dropdown-menu dropdown-menu-end\" aria-labelledby=\"nav-theme-text\">\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center\"\n                        data-bs-theme-value=\"light\"\n                        aria-pressed=\"false\">\n                        <span>\n                          <i class=\"icon-base ti tabler-sun icon-22px me-3\" data-icon=\"sun\"></i>\n                          Light\n                        </span>\n                      </button>\n                    </li>\n\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center\"\n                        data-bs-theme-value=\"dark\"\n                        aria-pressed=\"true\">\n                        <span>\n                          <i\n                            class=\"icon-base ti tabler-moon-stars icon-22px me-3\"\n                            data-icon=\"moon-stars\"></i>\n                          Dark\n                        </span>\n                      </button>\n                    </li>\n\n                    <li>\n                      <button\n                        type=\"button\"\n                        class=\"dropdown-item align-items-center\"\n                        data-bs-theme-value=\"system\"\n                        aria-pressed=\"false\">\n                        <span>\n                          <i\n                            class=\"icon-base ti tabler-device-desktop-analytics icon-22px me-3\"\n                            data-icon=\"device-desktop-analytics\"></i>\n                          System\n                        </span>\n                      </button>\n                    </li>\n                  </ul>\n                </li>\n\n                <li class=\"nav-item dropdown\">\n                  <button\n                    type=\"button\"\n                    class=\"nav-link dropdown-toggle hide-arrow btn btn-icon btn-text-secondary rounded-pill\"\n                    data-bs-toggle=\"dropdown\"\n                    data-rn-no-sdspa data-no-sdspa\n                    aria-label=\"Documentation reading mode\">\n                    <i class=\"icon-base ti tabler-layout-sidebar-right-collapse icon-22px\"></i>\n                  </button>\n                  <ul class=\"dropdown-menu dropdown-menu-end docs-reading-mode-menu\" data-docs-reading-mode-menu>\n                    <li><h6 class=\"dropdown-header\">Reading mode</h6></li>\n                    <li><button type=\"button\" class=\"dropdown-item\" data-docs-reading-mode-value=\"normal\"><i class=\"icon-base ti tabler-layout-columns me-3\"></i>Normal</button></li>\n                    <li><button type=\"button\" class=\"dropdown-item\" data-docs-reading-mode-value=\"focus\"><i class=\"icon-base ti tabler-focus-2 me-3\"></i>Focus</button></li>\n                    <li><button type=\"button\" class=\"dropdown-item\" data-docs-reading-mode-value=\"reference\"><i class=\"icon-base ti tabler-list-details me-3\"></i>Reference</button></li>\n                    <li><button type=\"button\" class=\"dropdown-item\" data-docs-reading-mode-value=\"navigation\"><i class=\"icon-base ti tabler-layout-sidebar me-3\"></i>Navigation</button></li>\n                    <li><hr class=\"dropdown-divider\" /></li>\n                    <li><button type=\"button\" class=\"dropdown-item\" data-docs-action=\"toggle-sidebar\"><i class=\"icon-base ti tabler-layout-sidebar-left-collapse me-3\"></i>Toggle navigation</button></li>\n                    <li><button type=\"button\" class=\"dropdown-item\" data-docs-action=\"toggle-header\"><i class=\"icon-base ti tabler-layout-navbar-collapse me-3\"></i>Toggle page header</button></li>\n                    <li><button type=\"button\" class=\"dropdown-item\" data-docs-action=\"toggle-toc\"><i class=\"icon-base ti tabler-list-tree me-3\"></i>Toggle page tools</button></li>\n                  </ul>\n                </li>\n\n                <li class=\"nav-item d-xl-none\">\n                  <button\n                    type=\"button\"\n                    class=\"nav-link btn btn-icon btn-text-secondary rounded-pill\"\n                    data-docs-mobile-tools-open\n                    data-rn-no-sdspa data-no-sdspa\n                    aria-label=\"Open page tools\">\n                    <i class=\"icon-base ti tabler-list-details icon-22px\"></i>\n                  </button>\n                </li>\n              </ul>\n            </div>\n          </nav>\n          <!-- / Documentation navbar -->\n\n          <div class=\"content-wrapper\">\n            ";
_out += data.$sys.yield('announcement');
_out += "\n\n            <main\n              id=\"app\"\n              class=\"container-fluid flex-grow-1 docs-main\"\n              data-docs-main\n              data-rn-key=\"docs-content\"";
_out += "\n              data-rn-docs-skin=\"";
_out += escape(__rv_u((data.docsSkin ?? 'node-emerald')));
_out += "\"";
_out += "\n              data-rn-docs-shell-build=\"";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n              data-current-doc=\"";
_out += escape(__rv_u((data.docPath ?? data.docsCurrentPath ?? '')));
_out += "\"";
_out += "\n              data-current-section=\"";
_out += escape(__rv_u((data.docsNodeKey ?? data.docsSection?.fullKey ?? data.docsSection?.key ?? '')));
_out += "\"";
_out += "\n              data-docs-depth=\"";
_out += escape(__rv_u((data.docsDepth ?? 0)));
_out += "\"";
_out += "\n              data-docs-current-path=\"";
_out += escape(__rv_u((data.docsCurrentPath ?? data.currentUrl ?? '')));
_out += "\"";
_out += "\n              data-docs-current-key=\"";
_out += escape(__rv_u((data.docsCurrentDocKey ?? data.docPath ?? '')));
_out += "\"";
_out += "\n              data-rn-sdspa-modules=\"";
_out += escape(__rv_u((data.meta?.pageModules ?? '')));
_out += "\"";
_out += "\n              data-rn-sdspa-target\n              data-rn-sdspa-region=\"content\"\n              role=\"main\"\n              tabindex=\"-1\"\n              aria-busy=\"false\">\n              <div class=\"docs-content-shell\" data-docs-content-shell>\n                <article\n                  id=\"docs-article\"\n                  class=\"docs-article\"\n                  data-docs-article\n                  data-docs-reading-mode";
_out += "\n                  data-docs-toc-depth=\"";
_out += escape(__rv_u((data.tocDepth ?? data.meta?.tocDepth ?? 3)));
_out += "\"";
_out += ">\n                  <div class=\"docs-page-chrome\" data-docs-header>\n                    <div class=\"docs-breadcrumbs\" aria-label=\"Breadcrumb\">\n                    ";
if (data.$sys.hasSection('breadcrumbs')) {
_out += "\n                      ";
_out += data.$sys.yield('breadcrumbs');
_out += "\n                    ";
} else {
_out += "\n                      <ol class=\"breadcrumb breadcrumb-style2 mb-4\">\n                        <li class=\"breadcrumb-item\">\n                          <a";
_out += " href=\"";
_out += escape(__rv_u((data.docsBasePath ?? data.docsBase ?? '/docs/1.x')));
_out += "\"";
_out += ">Docs</a>\n                        </li>\n\n                        ";
if (Array.isArray(data.docsBreadcrumbs) && data.docsBreadcrumbs.length) {
_out += "\n                          ";
for (let crumb of data.docsBreadcrumbs) {
_out += "\n                            ";
if (!(crumb.current ?? false)) {
_out += "\n                              <li class=\"breadcrumb-item\">\n                                <a";
_out += " href=\"";
_out += escape(__rv_u((crumb.href ?? '#')));
_out += "\"";
_out += ">";
_out += "<!--rv:t:72-->";
_out += escape(__rv_u((crumb.label ?? 'Documentation')));
_out += "<!--/rv:t:72-->";
_out += "</a>\n                              </li>\n                            ";
} else {
_out += "\n                              <li class=\"breadcrumb-item active\" aria-current=\"page\">\n                                ";
_out += "<!--rv:t:73-->";
_out += escape(__rv_u((crumb.label ?? data.title ?? data.meta?.title ?? data.doc?.title ?? 'Documentation')));
_out += "<!--/rv:t:73-->";
_out += "\n                              </li>\n                            ";
}
_out += "\n                          ";
}
_out += "\n                        ";
} else {
_out += "\n                          ";
if (data.docsSection && data.docsSection.title) {
_out += "\n                            <li class=\"breadcrumb-item\">\n                              <a";
_out += " href=\"";
_out += escape(__rv_u((data.docsSection.home ?? data.docsBasePath ?? data.docsBase ?? '/docs/1.x')));
_out += "\"";
_out += ">\n                                ";
_out += "<!--rv:t:75-->";
_out += escape(__rv_u((data.docsSection?.title)));
_out += "<!--/rv:t:75-->";
_out += "\n                              </a>\n                            </li>\n                          ";
}
_out += "\n\n                          <li class=\"breadcrumb-item active\" aria-current=\"page\">\n                            ";
_out += "<!--rv:t:76-->";
_out += escape(__rv_u((data.title ?? data.meta?.title ?? data.doc?.title ?? 'Documentation')));
_out += "<!--/rv:t:76-->";
_out += "\n                          </li>\n                        ";
}
_out += "\n                      </ol>\n                    ";
}
_out += "\n                    </div>\n\n                    <div class=\"docs-page-header-wrap\">\n                    ";
if (data.$sys.hasSection('pageheader')) {
_out += "\n                      ";
_out += data.$sys.yield('pageheader');
_out += "\n                    ";
} else {
_out += "\n                    <header class=\"docs-page-header mb-6\" data-docs-markdown-header>\n                      <div class=\"d-flex flex-wrap align-items-center gap-2 mb-3\">\n                        <span class=\"badge bg-label-primary\">\n                          ";
_out += "<!--rv:t:77-->";
_out += escape(__rv_u((data.docsVersion ?? data.meta?.version ?? '1.x')));
_out += "<!--/rv:t:77-->";
_out += "\n                        </span>\n\n                        ";
if (data.meta && data.meta.category) {
_out += "\n                          <span class=\"badge bg-label-secondary\">";
_out += "<!--rv:t:78-->";
_out += escape(__rv_u((data.meta?.category)));
_out += "<!--/rv:t:78-->";
_out += "</span>\n                        ";
}
_out += "\n\n                        ";
if (data.meta && data.meta.chapter) {
_out += "\n                          <span class=\"badge bg-label-info\">Chapter ";
_out += "<!--rv:t:79-->";
_out += escape(__rv_u((data.meta?.chapter)));
_out += "<!--/rv:t:79-->";
_out += "</span>\n                        ";
}
_out += "\n                      </div>\n\n                      ";
if (!(data.toc && data.toc.length && data.toc[0] && data.toc[0].level === 1 && data.toc[0].text === (data.title ?? data.meta?.title ?? data.doc?.title ?? 'Documentation'))) {
_out += "\n                        <h1 class=\"display-5 mb-3\">\n                          ";
_out += "<!--rv:t:80-->";
_out += escape(__rv_u((data.title ?? data.meta?.title ?? data.doc?.title ?? 'Documentation')));
_out += "<!--/rv:t:80-->";
_out += "\n                        </h1>\n                      ";
}
_out += "\n\n                      ";
if ((data.description ?? data.meta?.description ?? '') !== '') {
_out += "\n                        <p class=\"lead text-body-secondary mb-0\">\n                          ";
_out += "<!--rv:t:81-->";
_out += escape(__rv_u((data.description ?? data.meta?.description)));
_out += "<!--/rv:t:81-->";
_out += "\n                        </p>\n                      ";
}
_out += "\n\n                      <div class=\"docs-document-meta mt-4\">\n                        ";
if (data.docsSection && data.docsSection.title) {
_out += "\n                          <span class=\"docs-document-meta-item\">\n                            <i class=\"icon-base ti tabler-folders\"></i>\n                            ";
_out += "<!--rv:t:82-->";
_out += escape(__rv_u((data.docsSection?.title)));
_out += "<!--/rv:t:82-->";
_out += "\n                          </span>\n                        ";
}
_out += "\n\n                        ";
if ((data.lastUpdated ?? data.meta?.lastUpdated ?? data.meta?.updatedAt ?? '') !== '') {
_out += "\n                          <span class=\"docs-document-meta-item\">\n                            <i class=\"icon-base ti tabler-clock\"></i>\n                            Updated ";
_out += "<!--rv:t:83-->";
_out += escape(__rv_u((data.lastUpdated ?? data.meta?.lastUpdated ?? data.meta?.updatedAt)));
_out += "<!--/rv:t:83-->";
_out += "\n                          </span>\n                        ";
}
_out += "\n\n                        ";
if (data.meta && data.meta.sourceFile) {
_out += "\n                          <span class=\"docs-document-meta-item\">\n                            <i class=\"icon-base ti tabler-file-code\"></i>\n                            <code>";
_out += "<!--rv:t:84-->";
_out += escape(__rv_u((data.meta?.sourceFile)));
_out += "<!--/rv:t:84-->";
_out += "</code>\n                          </span>\n                        ";
}
_out += "\n\n                        ";
if (data.meta && data.meta.tags && data.meta.tags.length) {
_out += "\n                          ";
for (let tag of data.meta?.tags) {
_out += "\n                            <span class=\"badge bg-label-secondary\">";
_out += "<!--rv:t:85-->";
_out += escape(__rv_u((tag)));
_out += "<!--/rv:t:85-->";
_out += "</span>\n                          ";
}
_out += "\n                        ";
}
_out += "\n                      </div>\n                    </header>\n                    ";
}
_out += "\n                    </div>\n                  </div>\n\n                  <div class=\"docs-article-toolbar mb-5\" data-docs-article-toolbar>\n                    <div class=\"docs-article-toolbar-primary\">\n                      <button type=\"button\" class=\"btn btn-sm btn-label-secondary\" data-docs-action=\"copy-link\">\n                        <i class=\"icon-base ti tabler-link me-1\"></i> Copy link\n                      </button>\n\n                      ";
if ((data.markdownUrl ?? data.meta?.markdownUrl ?? '') !== '') {
_out += "\n                        <a class=\"btn btn-sm btn-text-secondary\"";
_out += " href=\"";
_out += escape(__rv_u((data.markdownUrl ?? data.meta?.markdownUrl)));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">\n                          <i class=\"icon-base ti tabler-markdown me-1\"></i> View Markdown\n                        </a>\n                      ";
} else if (data.docPath) {
_out += "\n                        <a class=\"btn btn-sm btn-text-secondary\"";
_out += " href=\"";
_out += escape(__rv_u((data.docsBasePath ?? data.docsBase ?? '/docs/1.x')));
_out += "/";
_out += escape(__rv_u((data.docPath)));
_out += "?format=md";
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">\n                          <i class=\"icon-base ti tabler-markdown me-1\"></i> View Markdown\n                        </a>\n                      ";
}
_out += "\n\n                      ";
if ((data.editPageUrl ?? data.githubEditUrl ?? data.meta?.editUrl ?? '') !== '') {
_out += "\n                        <a class=\"btn btn-sm btn-text-secondary\"";
_out += " href=\"";
_out += escape(__rv_u((data.editPageUrl ?? data.githubEditUrl ?? data.meta?.editUrl)));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">\n                          <i class=\"icon-base ti tabler-pencil me-1\"></i> Edit\n                        </a>\n                      ";
}
_out += "\n\n                      ";
if ((data.sourceUrl ?? data.meta?.github ?? '') !== '') {
_out += "\n                        <a class=\"btn btn-sm btn-text-secondary\"";
_out += " href=\"";
_out += escape(__rv_u((data.sourceUrl ?? data.meta?.github)));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\">\n                          <i class=\"icon-base ti tabler-code me-1\"></i> Source\n                        </a>\n                      ";
}
_out += "\n\n                      <button type=\"button\" class=\"btn btn-sm btn-text-secondary\" data-docs-action=\"print\">\n                        <i class=\"icon-base ti tabler-printer me-1\"></i> Print\n                      </button>\n                    </div>\n\n                    <div class=\"docs-article-toolbar-layout\">\n                      <button type=\"button\" class=\"btn btn-sm btn-icon btn-text-secondary\" data-docs-action=\"toggle-sidebar\" title=\"Toggle navigation\" aria-label=\"Toggle documentation navigation\">\n                        <i class=\"icon-base ti tabler-layout-sidebar-left-collapse\"></i>\n                      </button>\n                      <button type=\"button\" class=\"btn btn-sm btn-icon btn-text-secondary\" data-docs-action=\"toggle-header\" title=\"Toggle page header\" aria-label=\"Toggle page header\">\n                        <i class=\"icon-base ti tabler-layout-navbar-collapse\"></i>\n                      </button>\n                      <button type=\"button\" class=\"btn btn-sm btn-icon btn-text-secondary\" data-docs-action=\"toggle-toc\" title=\"Toggle page tools\" aria-label=\"Toggle page tools\">\n                        <i class=\"icon-base ti tabler-list-tree\"></i>\n                      </button>\n                      <button type=\"button\" class=\"btn btn-sm btn-icon btn-text-secondary\" data-docs-reading-mode-value=\"focus\" title=\"Focus mode\" aria-label=\"Enable focus mode\">\n                        <i class=\"icon-base ti tabler-focus-2\"></i>\n                      </button>\n                    </div>\n\n                    ";
if (data.docsShell && data.docsShell.pageActions) {
_out += "\n                      <div class=\"docs-article-toolbar-extension\">\n                        ";
data.$sys.startComponent(data.docsShell.pageActions, {
                          docsSection: data.docsSection,
                          docsShell: data.docsShell,
                          docsSidebar: data.docsSidebar,
                          docsNavTree: data.docsNavTree,
                          docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                          docsCurrentPath: data.docsCurrentPath,
                          meta: data.meta,
                          title: data.title,
                          description: data.description,
                          docPath: data.docPath,
                          doc: data.doc
                        }, _out.length);
_out += "\n                        ";
_out = await data.$sys.endComponent(_out);
_out += "\n                      </div>\n                    ";
}
_out += "\n                  </div>\n\n                  <details class=\"docs-mobile-toc d-xl-none mb-5\">\n                    <summary class=\"d-flex align-items-center gap-2\">\n                      <i class=\"icon-base ti tabler-list-details\"></i>\n                      On this page\n                    </summary>\n                    <nav id=\"docs-mobile-toc-nav\" class=\"docs-toc-nav mt-3\" aria-label=\"On this page\"></nav>\n                  </details>\n\n                  <div\n                    class=\"docs-article-content markdown-body js-doc-content\"\n                    data-docs-markdown-content\n                    data-docs-prose";
_out += "\n                    data-docs-source=\"";
_out += escape(__rv_u((data.doc?.filePath ?? data.meta?.sourceFile ?? '')));
_out += "\"";
_out += ">\n                    ";
if (data.$sys.hasSection('content')) {
_out += "\n                      ";
_out += data.$sys.yield('content');
_out += "\n                    ";
} else {
_out += "\n                      ";
_out += "<!--rv:h:91-->";
_out += __rv_raw(__rv_u((data.trusted(
                        data.content ?? data.doc?.html ?? '',
                        {
                          source: 'rawnode-markdown',
                          file: data.doc?.filePath ?? null
                        }
                      ))), "html");
_out += "<!--/rv:h:91-->";
_out += "\n                    ";
}
_out += "\n\n                    ";
_out += "<!--rv:h:92-->";
_out += __rv_raw(__rv_u((data.slot ?? data.slot ?? '')), "html");
_out += "<!--/rv:h:92-->";
_out += "\n                  </div>\n\n                  <nav class=\"docs-page-navigation\" aria-label=\"Documentation pagination\">\n                    ";
if (data.$sys.hasSection('pagination')) {
_out += "\n                      ";
_out += data.$sys.yield('pagination');
_out += "\n                    ";
} else {
_out += "\n                      ";
if (data.previousUrl || data.nextUrl) {
_out += "\n                        <div class=\"row g-4\">\n                          <div class=\"col-md-6\">\n                            ";
if (data.previousUrl) {
_out += "\n                              <a class=\"docs-page-nav-card docs-page-nav-prev\"";
_out += " href=\"";
_out += escape(__rv_u((data.previousUrl)));
_out += "\"";
_out += ">\n                                <span class=\"docs-page-nav-label\">Previous</span>\n                                <span class=\"docs-page-nav-title\">\n                                  <i class=\"icon-base ti tabler-arrow-left me-2\"></i>\n                                  ";
_out += "<!--rv:t:94-->";
_out += escape(__rv_u((data.previousTitle ?? 'Previous page')));
_out += "<!--/rv:t:94-->";
_out += "\n                                </span>\n                              </a>\n                            ";
}
_out += "\n                          </div>\n\n                          <div class=\"col-md-6\">\n                            ";
if (data.nextUrl) {
_out += "\n                              <a class=\"docs-page-nav-card docs-page-nav-next text-md-end\"";
_out += " href=\"";
_out += escape(__rv_u((data.nextUrl)));
_out += "\"";
_out += ">\n                                <span class=\"docs-page-nav-label\">Next</span>\n                                <span class=\"docs-page-nav-title\">\n                                  ";
_out += "<!--rv:t:96-->";
_out += escape(__rv_u((data.nextTitle ?? 'Next page')));
_out += "<!--/rv:t:96-->";
_out += "\n                                  <i class=\"icon-base ti tabler-arrow-right ms-2\"></i>\n                                </span>\n                              </a>\n                            ";
}
_out += "\n                          </div>\n                        </div>\n                      ";
}
_out += "\n                    ";
}
_out += "\n                  </nav>\n                </article>\n\n                <aside class=\"docs-toc-column d-none d-xl-block\" data-docs-toc aria-label=\"On this page\">\n                  <div class=\"docs-toc-sticky\">\n                    <div class=\"docs-toc-heading\">On this page</div>\n                    <nav id=\"docs-toc-nav\" class=\"docs-toc-nav js-doc-toc\">\n                      ";
if (data.$sys.hasSection('toc')) {
_out += "\n                        ";
_out += data.$sys.yield('toc');
_out += "\n                      ";
} else {
_out += "\n                        ";
if (data.toc && data.toc.length) {
_out += "\n                          ";
data.$sys.startComponent('docs.partials.toc', { items: data.toc }, _out.length);
_out += "\n                          ";
_out = await data.$sys.endComponent(_out);
_out += "\n                        ";
}
_out += "\n                      ";
}
_out += "\n                    </nav>\n\n                    <div class=\"docs-page-meta mt-5\">\n                      ";
if ((data.editPageUrl ?? data.githubEditUrl ?? '') !== '') {
_out += "\n                        <a";
_out += "\n                          href=\"";
_out += escape(__rv_u((data.editPageUrl ?? data.githubEditUrl)));
_out += "\"";
_out += "\n                          class=\"docs-meta-link\"\n                          target=\"_blank\"\n                          rel=\"noopener noreferrer\">\n                          <i class=\"icon-base ti tabler-pencil\"></i>\n                          Edit this page\n                        </a>\n                      ";
}
_out += "\n\n                      ";
if ((data.lastUpdated ?? data.meta?.lastUpdated ?? data.meta?.updatedAt ?? '') !== '') {
_out += "\n                        <span class=\"docs-meta-text\">\n                          <i class=\"icon-base ti tabler-clock\"></i>\n                          Updated ";
_out += "<!--rv:t:98-->";
_out += escape(__rv_u((data.lastUpdated ?? data.meta?.lastUpdated ?? data.meta?.updatedAt)));
_out += "<!--/rv:t:98-->";
_out += "\n                        </span>\n                      ";
}
_out += "\n\n                      ";
if (data.meta && data.meta.sourceFile) {
_out += "\n                        <span class=\"docs-meta-text\" title=\"Documentation source\">\n                          <i class=\"icon-base ti tabler-file-code\"></i>\n                          ";
_out += "<!--rv:t:99-->";
_out += escape(__rv_u((data.meta?.sourceFile)));
_out += "<!--/rv:t:99-->";
_out += "\n                        </span>\n                      ";
}
_out += "\n                    </div>\n\n                    ";
if (data.docsSection && data.docsSection.metaLinks && data.docsSection.metaLinks.length) {
_out += "\n                      <div class=\"docs-related-links mt-5\">\n                        <div class=\"docs-toc-heading\">Related</div>\n                        <div class=\"d-grid gap-1\">\n                          ";
for (let link of data.docsSection?.metaLinks) {
_out += "\n                            <a\n                              class=\"docs-meta-link docs-related-link\"";
_out += "\n                              href=\"";
_out += escape(__rv_u((link.href ?? '#')));
_out += "\"";
_out += "\n                              ";
if (link.target) {
_out += " target=\"";
_out += escape(__rv_u((link.target)));
_out += "\"";
_out += " ";
}
_out += "\n                              ";
if (link.target === '_blank') {
_out += " rel=\"noopener noreferrer\" ";
}
_out += "\n                            >\n                              <i class=\"icon-base ti tabler-arrow-up-right\"></i>\n                              ";
_out += "<!--rv:t:102-->";
_out += escape(__rv_u((link.label ?? link.title ?? 'Related page')));
_out += "<!--/rv:t:102-->";
_out += "\n                            </a>\n                          ";
}
_out += "\n                        </div>\n                      </div>\n                    ";
}
_out += "\n\n                    ";
if (data.meta && data.meta.tags && data.meta.tags.length) {
_out += "\n                      <div class=\"docs-tags mt-5\">\n                        <div class=\"docs-toc-heading\">Tags</div>\n                        <div class=\"d-flex flex-wrap gap-2\">\n                          ";
for (let tag of data.meta?.tags) {
_out += "\n                            <span class=\"badge bg-label-secondary\">";
_out += "<!--rv:t:103-->";
_out += escape(__rv_u((tag)));
_out += "<!--/rv:t:103-->";
_out += "</span>\n                          ";
}
_out += "\n                        </div>\n                      </div>\n                    ";
}
_out += "\n\n                    ";
if (data.docsShell && data.docsShell.rightRail) {
_out += "\n                      <div class=\"docs-right-rail-extension mt-5\">\n                        ";
data.$sys.startComponent(data.docsShell.rightRail, {
                          docsSection: data.docsSection,
                          docsShell: data.docsShell,
                          docsSidebar: data.docsSidebar,
                          docsNavTree: data.docsNavTree,
                          docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                          docsCurrentPath: data.docsCurrentPath,
                          meta: data.meta,
                          title: data.title,
                          description: data.description,
                          docPath: data.docPath,
                          doc: data.doc,
                          toc: data.toc
                        }, _out.length);
_out += "\n                        ";
_out = await data.$sys.endComponent(_out);
_out += "\n                      </div>\n                    ";
}
_out += "\n                  </div>\n                </aside>\n              </div>\n            </main>\n\n            <footer\n              id=\"layout-footer\"\n              class=\"content-footer footer bg-footer-theme docs-footer\"\n              data-rn-key=\"docs-footer\"\n              data-rn-sdspa-region=\"footer\">\n              <div class=\"container-fluid\">\n                <div class=\"footer-container d-flex align-items-center justify-content-between py-4 flex-md-row flex-column gap-3\">\n                  <div class=\"text-body\">\n                    &#169; ";
_out += "<!--rv:t:104-->";
_out += escape(__rv_u((new Date().getFullYear())));
_out += "<!--/rv:t:104-->";
_out += " ";
_out += "<!--rv:t:105-->";
_out += escape(__rv_u((data.organizationName ?? 'RawNode')));
_out += "<!--/rv:t:105-->";
_out += ".\n                    Documentation for the RawNode framework.\n                  </div>\n                  <div class=\"d-flex flex-wrap gap-4\">\n                    ";
if ((data.docsUseSectionFooterComponent ?? data.docsSection?.useFooterComponent ?? false) && data.docsShell && data.docsShell.footer) {
_out += "\n                      ";
data.$sys.startComponent(data.docsShell.footer, {
                        docsSection: data.docsSection,
                        docsShell: data.docsShell,
                        docsSidebar: data.docsSidebar,
                        docsNavTree: data.docsNavTree,
                        docsBasePath: data.docsBasePath ?? data.docsBase ?? '/docs/1.x',
                        docsCurrentPath: data.docsCurrentPath,
                        meta: data.meta,
                        title: data.title,
                        description: data.description,
                        docPath: data.docPath,
                        doc: data.doc
                      }, _out.length);
_out += "\n                      ";
_out = await data.$sys.endComponent(_out);
_out += "\n                    ";
} else {
_out += "\n                      <a";
_out += " href=\"";
_out += escape(__rv_u((data.githubUrl ?? 'https://github.com/rawnode')));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\" class=\"footer-link\">GitHub</a>\n                      <a";
_out += " href=\"";
_out += escape(__rv_u((data.changelogUrl ?? '/docs/changelog')));
_out += "\"";
_out += " class=\"footer-link\">Changelog</a>\n                      <a";
_out += " href=\"";
_out += escape(__rv_u((data.supportUrl ?? '/docs/support')));
_out += "\"";
_out += " class=\"footer-link\">Support</a>\n                    ";
}
_out += "\n                    ";
_out += data.$sys.yield('footerlinks');
_out += "\n                    ";
_out += data.$sys.stack('footerlinks');
_out += "\n                  </div>\n                </div>\n              </div>\n            </footer>\n\n            <div class=\"content-backdrop fade\"></div>\n          </div>\n        </div>\n      </div>\n\n      <div class=\"layout-overlay layout-menu-toggle\"></div>\n      <div class=\"drag-target\"></div>\n    </div>\n\n    <!-- Mobile documentation page tools -->\n    <div\n      class=\"offcanvas offcanvas-end docs-mobile-tools\"\n      tabindex=\"-1\"\n      id=\"docsPageToolsOffcanvas\"\n      aria-labelledby=\"docsPageToolsOffcanvasLabel\">\n      <div class=\"offcanvas-header border-bottom\">\n        <div>\n          <h5 class=\"offcanvas-title\" id=\"docsPageToolsOffcanvasLabel\">Page tools</h5>\n          <small class=\"text-body-secondary\">Navigate and inspect this document.</small>\n        </div>\n        <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n      </div>\n      <div class=\"offcanvas-body\">\n        <div class=\"docs-toc-heading mb-3\">On this page</div>\n        <nav id=\"docs-offcanvas-toc-nav\" class=\"docs-toc-nav js-doc-toc\" aria-label=\"On this page\"></nav>\n\n        <hr class=\"my-5\" />\n\n        <div class=\"d-grid gap-2\">\n          <button type=\"button\" class=\"btn btn-label-secondary\" data-docs-action=\"copy-link\">\n            <i class=\"icon-base ti tabler-link me-1\"></i> Copy page link\n          </button>\n          <button type=\"button\" class=\"btn btn-label-secondary\" data-docs-action=\"toggle-sidebar\">\n            <i class=\"icon-base ti tabler-layout-sidebar-left-collapse me-1\"></i> Toggle navigation\n          </button>\n          <button type=\"button\" class=\"btn btn-label-secondary\" data-docs-action=\"toggle-header\">\n            <i class=\"icon-base ti tabler-layout-navbar-collapse me-1\"></i> Toggle page header\n          </button>\n          <button type=\"button\" class=\"btn btn-label-secondary\" data-docs-reading-mode-value=\"focus\">\n            <i class=\"icon-base ti tabler-focus-2 me-1\"></i> Focus mode\n          </button>\n          <button type=\"button\" class=\"btn btn-text-secondary\" data-docs-action=\"print\">\n            <i class=\"icon-base ti tabler-printer me-1\"></i> Print\n          </button>\n        </div>\n\n        <div\n          id=\"docs-offcanvas-meta\"\n          class=\"docs-offcanvas-meta mt-5\"\n          data-rn-key=\"docs-offcanvas-meta\"\n          data-rn-sdspa-region=\"page-tools-meta\">\n          <div class=\"docs-page-meta\">\n            ";
if ((data.lastUpdated ?? data.meta?.lastUpdated ?? data.meta?.updatedAt ?? '') !== '') {
_out += "\n              <span class=\"docs-meta-text\"><i class=\"icon-base ti tabler-clock\"></i> Updated ";
_out += "<!--rv:t:109-->";
_out += escape(__rv_u((data.lastUpdated ?? data.meta?.lastUpdated ?? data.meta?.updatedAt)));
_out += "<!--/rv:t:109-->";
_out += "</span>\n            ";
}
_out += "\n            ";
if (data.meta && data.meta.sourceFile) {
_out += "\n              <span class=\"docs-meta-text\"><i class=\"icon-base ti tabler-file-code\"></i> ";
_out += "<!--rv:t:110-->";
_out += escape(__rv_u((data.meta?.sourceFile)));
_out += "<!--/rv:t:110-->";
_out += "</span>\n            ";
}
_out += "\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <!-- Documentation search dialog -->\n    <div class=\"modal fade\" id=\"docsSearchModal\" tabindex=\"-1\" aria-labelledby=\"docsSearchModalLabel\" aria-hidden=\"true\">\n      <div class=\"modal-dialog modal-lg modal-dialog-scrollable docs-search-dialog\">\n        <div class=\"modal-content\">\n          <div class=\"modal-header border-bottom\">\n            <div class=\"input-group input-group-merge w-100\">\n              <span class=\"input-group-text\"><i class=\"icon-base ti tabler-search\"></i></span>\n              <input\n                id=\"docs-search-input\"\n                class=\"form-control form-control-lg\"\n                type=\"search\"\n                placeholder=\"Search guides, API methods, CLI commands, configuration…\"\n                autocomplete=\"off\"";
_out += "\n                data-search-url=\"";
_out += escape(__rv_u((data.docsSearchUrl ?? '/docs/search')));
_out += "\"";
_out += " />\n              <button type=\"button\" class=\"btn btn-text-secondary\" data-bs-dismiss=\"modal\" aria-label=\"Close search\">\n                <span class=\"d-none d-sm-inline\">Esc</span>\n                <i class=\"icon-base ti tabler-x d-sm-none\"></i>\n              </button>\n            </div>\n          </div>\n          <div class=\"modal-body p-0\">\n            <div id=\"docs-search-results\" class=\"docs-search-results\" aria-live=\"polite\">\n              <div class=\"docs-search-empty p-5 text-center text-body-secondary\">\n                <i class=\"icon-base ti tabler-command icon-xl mb-3\"></i>\n                <p class=\"mb-1 fw-medium text-heading\">Search the RawNode documentation</p>\n                <small>Try “routing”, “Model.query”, “make:controller”, or “ACCESS_GUARD”.</small>\n              </div>\n            </div>\n          </div>\n        </div>\n      </div>\n    </div>\n\n    <!-- Vuexy core JavaScript -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jquery/jquery.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/popper/popper.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/bootstrap.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/node-waves/node-waves.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/hammer/hammer.js'))));
_out += "\"";
_out += " data-rn-core></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/js/menu.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    ";
_out += data.$sys.yield('vendorscript');
_out += "\n    ";
_out += data.$sys.stack('vendorscript');
_out += "\n\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/main.js'))));
_out += "\"";
_out += " data-rn-core></script>\n\n    <script type=\"application/json\" id=\"rn-runtime-config\">\n      {\n        \"app\": {\n          \"name\": \"";
_out += "<!--rv:t:120-->";
_out += escape(__rv_u((data.appName ?? 'RawNode Documentation')));
_out += "<!--/rv:t:120-->";
_out += "\",\n          \"shell\": \"rawnode.docs.vuexy.vertical\",\n          \"env\": \"";
_out += "<!--rv:t:121-->";
_out += escape(__rv_u((data.appEnv ?? 'production')));
_out += "<!--/rv:t:121-->";
_out += "\"\n        },\n        \"docs\": {\n          \"version\": \"";
_out += "<!--rv:t:122-->";
_out += escape(__rv_u((data.docsVersion ?? '1.x')));
_out += "<!--/rv:t:122-->";
_out += "\",\n          \"base\": \"";
_out += "<!--rv:t:123-->";
_out += escape(__rv_u((data.docsBase ?? '/docs/1.x')));
_out += "<!--/rv:t:123-->";
_out += "\",\n          \"search\": \"";
_out += "<!--rv:t:124-->";
_out += escape(__rv_u((data.docsSearchUrl ?? '/docs/search')));
_out += "<!--/rv:t:124-->";
_out += "\",\n          \"shellBuild\": \"";
_out += "<!--rv:t:125-->";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "<!--/rv:t:125-->";
_out += "\"\n        },\n        \"sdspa\": {\n          \"enabled\": ";
_out += "<!--rv:t:126-->";
_out += escape(__rv_u((data.sdspaEnabled === false ? 'false' : 'true')));
_out += "<!--/rv:t:126-->";
_out += ",\n          \"target\": \"#app\",\n          \"layoutTarget\": \"#rn-docs-layout\",\n          \"morph\": false,\n          \"preserveScroll\": true,\n          \"titleStrategy\": \"server\",\n          \"fallbackReload\": true,\n          \"debug\": false,\n          \"trace\": {\n            \"enabled\": ";
_out += "<!--rv:t:127-->";
_out += escape(__rv_u((data.sdspaTraceEnabled === true ? 'true' : 'false')));
_out += "<!--/rv:t:127-->";
_out += ",\n            \"console\": ";
_out += "<!--rv:t:128-->";
_out += escape(__rv_u((data.sdspaTraceConsole === true ? 'true' : 'false')));
_out += "<!--/rv:t:128-->";
_out += ",\n            \"historyLimit\": 50\n          },\n          \"head\": {\n            \"enabled\": true,\n            \"attr\": \"data-rn-head\",\n            \"manageAttr\": \"data-rn-sdspa-head\",\n            \"legacyManageAttr\": \"data-rn-spa-head\",\n            \"allowInlineScripts\": false\n          },\n          \"navigation\": {\n            \"sameOrigin\": true,\n            \"interceptLinks\": true,\n            \"interceptForms\": false,\n            \"timeoutMs\": 30000,\n            \"allowedPrefixes\": [\"/docs\"],\n            \"deny\": [\"/logout\", \"/api\", \"/__live\", \"/__internal\"]\n          },\n          \"history\": {\n            \"enabled\": true,\n            \"restoreOnPop\": true\n          },\n          \"scroll\": {\n            \"restore\": true,\n            \"topOnNavigate\": true\n          },\n          \"assets\": {\n            \"enabled\": true,\n            \"waitForStyles\": true,\n            \"waitForCriticalImages\": true,\n            \"styleTimeoutMs\": 10000,\n            \"scriptTimeoutMs\": 15000,\n            \"imageTimeoutMs\": 10000,\n            \"failFast\": true,\n            \"allowInlineScripts\": false\n          },\n          \"lifecycle\": {\n            \"modulesRequired\": true,\n            \"legacyEvents\": [\"rawnode:page:load\", \"rawnode:sdspa:page:load\", \"raw:updated\"]\n          },\n          \"client\": {\n            \"autoStart\": false\n          }\n        }\n      }\n    </script>\n\n    <!--\n      Persistent application-shell modules. They boot once on the direct\n      document and remain mounted while compatible documentation pages change.\n      The canonical server protocol injects /assets/js/rawnode-sdspa.js and is\n      the only navigation owner; it must not be declared manually here.\n    -->\n    <script\n      type=\"module\"";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-docs.js'))));
_out += "?v=";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-docs-runtime\n      data-rn-asset=\"docs-runtime\"\n      data-rn-asset-id=\"docs-runtime\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core></script>\n\n    <script\n      type=\"module\"";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-vuexy-sdspa.js'))));
_out += "?v=";
_out += escape(__rv_u((data.docsShellBuild ?? '20260722.1')));
_out += "\"";
_out += "\n      data-rn-asset=\"docs-vuexy-sdspa-bridge\"\n      data-rn-asset-id=\"docs-vuexy-sdspa-bridge\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core></script>\n\n    <script\n      type=\"module\"";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/app.js'))));
_out += "\"";
_out += "\n      data-rn-docs-runtime\n      data-rn-asset=\"docs-application-runtime\"\n      data-rn-asset-id=\"docs-application-runtime\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core></script>\n\n    <script\n      type=\"module\"";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/rawnode-reactive.js'))));
_out += "\"";
_out += "\n      data-rn-docs-runtime\n      data-rn-asset=\"docs-reactive-runtime\"\n      data-rn-asset-id=\"docs-reactive-runtime\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core></script>\n\n    <script\n      type=\"module\"";
_out += "\n      src=\"";
_out += escape(__rv_u((data.asset('js/live.js'))));
_out += "\"";
_out += "\n      data-rn-docs-runtime\n      data-rn-asset=\"docs-live-runtime\"\n      data-rn-asset-id=\"docs-live-runtime\"\n      data-rn-asset-scope=\"application\"\n      data-rn-core></script>\n\n    <!--\n      Direct-document compatibility stacks. Native scripts emitted here do not\n      become transactional SDSPA page modules. New page behavior must be\n      declared through meta.modules or the route/response module descriptor.\n    -->\n    ";
_out += data.$sys.stack('docscoremodules');
_out += "\n    ";
_out += data.$sys.stack('coremodules');
_out += "\n    ";
_out += data.$sys.yield('pagescript');
_out += "\n    ";
_out += data.$sys.stack('pagescript');
_out += "\n    ";
_out += data.$sys.stack('scripts');
_out += "\n  </body>\n</html>\n";
return _out;
}
