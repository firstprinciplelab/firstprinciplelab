'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "sample-docs",
  "file": "sample-docs.rnv",
  "hash": "5e6a5528572e095afb89676329235f447a993f36304057061559c90c756130d5",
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
data.$sys.setExtends('layouts.docs');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\nRouting\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('description', _out.length);
_out += "\nDefine fast HTTP routes with RawNode's radix router.\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('meta', _out.length);
_out += "\n<!-- Additional page-specific metadata -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<!-- Page-specific vendor styles -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n<!-- Page-specific styles -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('breadcrumbs', _out.length);
_out += "\n<!-- Breadcrumb navigation -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pageheader', _out.length);
_out += "\n<!-- Documentation page title and introduction -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<!-- Main article -->\n <h1>Hello</h1>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('toc', _out.length);
_out += "\n<!-- Optional custom table of contents -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagination', _out.length);
_out += "\n<!-- Previous and next documentation links -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Page-specific vendor scripts -->\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<!-- Page-specific scripts -->\n";
_out = data.$sys.endSection(_out);
return _out;
}
