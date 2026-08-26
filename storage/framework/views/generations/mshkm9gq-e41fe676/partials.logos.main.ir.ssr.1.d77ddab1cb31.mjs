'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "partials.logos.main",
  "file": "partials/logos/main.rnv",
  "hash": "d77ddab1cb31a636d0ed395c05c626968330b221a5d3b5e19d9589a48029c57a",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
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
_out += "<svg width=\"42\" height=\"30\" viewBox=\"0 0 42 30\" fill=\"none\" xmlns=\"http://www.w3.org/2000/svg\">\n    <path d=\"M8 4.5 16.5 1l8.5 3.5v9L16.5 17 8 13.5v-9Z\" fill=\"currentColor\" opacity=\".92\" />\n    <path d=\"M17 13.5 25.5 10l8.5 3.5v9L25.5 26 17 22.5v-9Z\" fill=\"currentColor\" opacity=\".58\" />\n    <circle cx=\"16.5\" cy=\"9\" r=\"2.25\" fill=\"#0c121c\" />\n    <circle cx=\"25.5\" cy=\"18\" r=\"2.25\" fill=\"#0c121c\" />\n    <path d=\"m18.3 10.4 5.35 5.15\" stroke=\"#0c121c\" stroke-width=\"1.8\" stroke-linecap=\"round\" />\n</svg>\n";
return _out;
}
