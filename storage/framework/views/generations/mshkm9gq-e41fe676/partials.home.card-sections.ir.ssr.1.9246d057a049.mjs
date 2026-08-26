'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "partials.home.card-sections",
  "file": "partials/home/card-sections.rnv",
  "hash": "9246d057a049de31aaf3a37a7d86e0b647a77014e5e00ea0ec0cc95786193a34",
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
_out += "<div class=\"rn-home-code-card\" data-rn-code-demo>\n    <div class=\"rn-home-code-tabs\" role=\"tablist\" aria-label=\"RawNode examples\">\n        <button type=\"button\" class=\"active\" data-code-tab=\"http\" role=\"tab\" aria-selected=\"true\">\n            HTTP\n        </button>\n\n        <button type=\"button\" data-code-tab=\"websocket\" role=\"tab\" aria-selected=\"false\">\n            Websocket\n        </button>\n        <button type=\"button\" data-code-tab=\"tcp\" role=\"tab\" aria-selected=\"false\">\n            TCP\n        </button>\n\n        <button type=\"button\" data-code-tab=\"udp\" role=\"tab\" aria-selected=\"false\">\n            UDP\n        </button>\n\n        <button type=\"button\" data-code-tab=\"rawmongo\" role=\"tab\" aria-selected=\"false\">\n            RawMongo\n        </button>\n        <button type=\"button\" data-code-tab=\"reactive\" role=\"tab\" aria-selected=\"false\">\n            Reactive\n        </button>\n        <button type=\"button\" data-code-tab=\"live\" role=\"tab\" aria-selected=\"false\">\n            Live\n        </button>\n        <button type=\"button\" data-code-tab=\"redis\" role=\"tab\" aria-selected=\"false\">\n            Redis\n        </button>\n        <button type=\"button\" data-code-tab=\"rnfs\" role=\"tab\" aria-selected=\"false\">\n            RNFS\n        </button>\n        <button type=\"button\" data-code-tab=\"view\" role=\"tab\" aria-selected=\"false\">\n            View\n        </button>\n        <button type=\"button\" data-code-tab=\"test\" role=\"tab\" aria-selected=\"false\">\n            Test\n        </button>\n        <button type=\"button\" data-code-tab=\"cache\" role=\"tab\" aria-selected=\"false\">\n            Cache\n        </button>\n        <button type=\"button\" data-code-tab=\"pm\" role=\"tab\" aria-selected=\"false\">\n            PM\n        </button>\n        <button type=\"button\" data-code-tab=\"env\" role=\"tab\" aria-selected=\"false\">\n            Env\n        </button>\n        <button type=\"button\" data-code-tab=\"payment\" role=\"tab\" aria-selected=\"false\">\n            Payment\n        </button>\n        <button type=\"button\" data-code-tab=\"mail\" role=\"tab\" aria-selected=\"false\">\n            Mail\n        </button>\n        <button type=\"button\" data-code-tab=\"unified\" role=\"tab\" aria-selected=\"false\">\n            Unified\n        </button>\n    </div>\n\n    <div class=\"rn-home-code-panels\"></div>\n\n    <div class=\"rn-home-code-footer\">\n        <span>\n            <i class=\"icon-base ti tabler-terminal-2\"></i> JavaScript / ESM\n        </span>\n        <a";
_out += " href=\"";
_out += escape(__rv_u((data.quickStartUrl ?? '/docs/1.x/quick-start')));
_out += "\"";
_out += ">\n            Explore the framework <i class=\"icon-base ti tabler-arrow-right\"></i>\n        </a>\n    </div>\n</div>;\n";
return _out;
}
