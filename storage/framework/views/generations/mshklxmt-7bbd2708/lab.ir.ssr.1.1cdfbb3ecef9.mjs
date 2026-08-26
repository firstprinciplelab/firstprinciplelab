'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "lab",
  "file": "lab.rnv",
  "hash": "1cdfbb3ecef95613000d538281692489c806631fee6305fa9d63ad59578c5d38",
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
    "bindings": [
      {
        "id": 0,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 1,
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
        "id": 4,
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
        "id": 6,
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
data.$sys.setExtends('layouts.docs');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\n";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.pageTitle ?? 'Documentation Page')));
_out += "<!--/rv:t:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('description', _out.length);
_out += "\n";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.pageDescription ?? 'RawNode framework documentation.')));
_out += "<!--/rv:t:1-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('breadcrumbs', _out.length);
_out += "\n<ol class=\"breadcrumb breadcrumb-style2 mb-4\">\n  <li class=\"breadcrumb-item\">\n    <a href=\"/docs\">Docs</a>\n  </li>\n  <li class=\"breadcrumb-item\">\n    <a";
_out += " href=\"";
_out += escape(__rv_u((data.sectionUrl)));
_out += "\"";
_out += ">";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.sectionName)));
_out += "<!--/rv:t:3-->";
_out += "</a>\n  </li>\n  <li class=\"breadcrumb-item active\">\n    ";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.pageTitle)));
_out += "<!--/rv:t:4-->";
_out += "\n  </li>\n</ol>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pageheader', _out.length);
_out += "\n<header class=\"docs-page-header mb-6\">\n  <span class=\"badge bg-label-primary\">\n    ";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.docsVersion ?? '1.x')));
_out += "<!--/rv:t:5-->";
_out += "\n  </span>\n\n  <h1 class=\"display-5 mt-3 mb-3\">\n    ";
_out += "<!--rv:t:6-->";
_out += escape(__rv_u((data.pageTitle)));
_out += "<!--/rv:t:6-->";
_out += "\n  </h1>\n\n  <p class=\"lead text-body-secondary mb-0\">\n    ";
_out += "<!--rv:t:7-->";
_out += escape(__rv_u((data.pageDescription)));
_out += "<!--/rv:t:7-->";
_out += "\n  </p>\n</header>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<h2>Overview</h2>\n\n<p>\n  Documentation content goes here.\n</p>\n\n<pre data-filename=\"app.js\"><code class=\"language-js\">\nimport { Application } from '#foundation';\n\nconst app = new Application(process.cwd());\nawait app.boot();\n</code></pre>\n";
_out = data.$sys.endSection(_out);
return _out;
}
