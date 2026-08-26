'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "learn.courses.error",
  "file": "learn/courses/error.rnv",
  "hash": "0b2f9ce792fccd253e8df245f786a6c9d37e70c08bd160ae4197b2bf668dfac7",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.app"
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
        "id": 2,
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
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\n";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title ?? 'Course Unavailable')));
_out += "<!--/rv:t:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<section class=\"container-xxl py-8\" aria-labelledby=\"learn-course-error-title\">\n  <div class=\"card border-0 shadow-sm mx-auto\" style=\"max-width: 48rem\">\n    <div class=\"card-body p-6 p-lg-8 text-center\">\n      <span class=\"avatar avatar-xl mx-auto mb-5\">\n        <span class=\"avatar-initial rounded-circle bg-label-danger\">\n          <i class=\"icon-base ti tabler-alert-triangle icon-xl\"></i>\n        </span>\n      </span>\n\n      <h1 id=\"learn-course-error-title\" class=\"h3 mb-3\">\n        ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.title ?? 'Course Unavailable')));
_out += "<!--/rv:t:1-->";
_out += "\n      </h1>\n\n      <p class=\"text-body-secondary mb-6\">\n        ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.message ?? 'The requested course could not be loaded.')));
_out += "<!--/rv:t:2-->";
_out += "\n      </p>\n\n      <a href=\"/learn/courses\" class=\"btn btn-primary\">\n        <i class=\"icon-base ti tabler-arrow-left me-2\"></i>\n        Back to Courses\n      </a>\n    </div>\n  </div>\n</section>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
