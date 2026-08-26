'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "partials.home.card-sections copy",
  "file": "partials/home/card-sections copy.rnv",
  "hash": "57cc53dcbe31794b3ab7811e35ba3a4254b44d9cc0c2ecaabdc72ff33852561f",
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
_out += "<div class=\"rn-home-code-card\" data-rn-code-demo>\n                <div class=\"rn-home-code-tabs\" role=\"tablist\" aria-label=\"RawNode examples\">\n                    <button type=\"button\" class=\"active\" data-code-tab=\"http\" role=\"tab\" aria-selected=\"true\">\n                        HTTP\n                    </button>\n\n                    <button type=\"button\" data-code-tab=\"websocket\" role=\"tab\" aria-selected=\"false\">Websocket</button>\n                    <button type=\"button\" data-code-tab=\"tcp\" role=\"tab\" aria-selected=\"false\">TCP</button>\n\n                    <button type=\"button\" data-code-tab=\"udp\" role=\"tab\" aria-selected=\"false\">UDP</button>\n\n                    <button type=\"button\" data-code-tab=\"rawmongo\" role=\"tab\" aria-selected=\"false\">RawMongo</button>\n                    <button type=\"button\" data-code-tab=\"reactive\" role=\"tab\" aria-selected=\"false\">Reactive</button>\n                    <button type=\"button\" data-code-tab=\"live\" role=\"tab\" aria-selected=\"false\">Live</button>\n                    <button type=\"button\" data-code-tab=\"redis\" role=\"tab\" aria-selected=\"false\">Redis</button>\n                    <button type=\"button\" data-code-tab=\"rnfs\" role=\"tab\" aria-selected=\"false\">RNFS</button>\n                    <button type=\"button\" data-code-tab=\"view\" role=\"tab\" aria-selected=\"false\">View</button>\n                    <button type=\"button\" data-code-tab=\"test\" role=\"tab\" aria-selected=\"false\">Test</button>\n                    <button type=\"button\" data-code-tab=\"cache\" role=\"tab\" aria-selected=\"false\">Cache</button>\n                    <button type=\"button\" data-code-tab=\"pm\" role=\"tab\" aria-selected=\"false\">PM</button>\n                    <button type=\"button\" data-code-tab=\"env\" role=\"tab\" aria-selected=\"false\">Env</button>\n                    <button type=\"button\" data-code-tab=\"payment\" role=\"tab\" aria-selected=\"false\">Payment</button>\n                    <button type=\"button\" data-code-tab=\"mail\" role=\"tab\" aria-selected=\"false\">Mail</button>\n                    <button type=\"button\" data-code-tab=\"unified\" role=\"tab\" aria-selected=\"false\">Unified</button>\n                </div>\n\n                <div class=\"rn-home-code-panels\">\n                \n                </div>\n\n                <div class=\"rn-home-code-footer\">\n                    <span><i class=\"icon-base ti tabler-terminal-2\"></i> JavaScript / ESM</span>\n                    <a";
_out += " href=\"";
_out += escape(__rv_u((data.quickStartUrl ?? '/docs/1.x/quick-start')));
_out += "\"";
_out += "\n                        >Explore the framework <i class=\"icon-base ti tabler-arrow-right\"></i\n                    ></a>\n                </div>\n            </div>";
return _out;
}
