'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "examples.live-counter",
  "file": "examples/live-counter.rnv",
  "hash": "8d5510ee4592fdce83ff6761d7fc119a7c5f7606b8fc144dd9c23906406c6a21",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.live.app"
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
data.$sys.setExtends('layouts.live.app');
_out += "\n\n";
data.$sys.startSection('title', 'RawNode Live Counter', _out.length);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n  <section class=\"container py-4\">\n    <div class=\"mb-4\">\n      <h1 class=\"mb-2\">RawNode Live Counter</h1>\n      <p class=\"text-body-secondary mb-0\">\n        This page embeds the same server-authoritative component through the\n        <code>";
_out += "";
_out += "</code> directive. No frontend Counter class is required.\n      </p>\n    </div>\n\n    ";
_out += await data.__live('counter', {
      count: 5,
      step: 1,
      min: -100,
      max: 100,
      resetTo: 5,
      title: 'Embedded RawNode Live Counter'
    }, {
      room: 'examples.live-counter'
    });
_out += "\n  </section>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
