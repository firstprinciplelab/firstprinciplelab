'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "learn.course",
  "file": "learn/course.rnv",
  "hash": "2e3f5162672c74afd14b16e8a14aa924dcff06d2fd6bb76ebbb5f1633830522b",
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
      },
      {
        "id": 8,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 9,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 10,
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
        "id": 13,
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
        "id": 15,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 16,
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
      },
      {
        "id": 24,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 26,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 27,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 28,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 31,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 32,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 33,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 34,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 35,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 36,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 37,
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
_out += escape(__rv_u((data.course?.title)));
_out += "<!--/rv:t:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('description', _out.length);
_out += "\n";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.course?.summary)));
_out += "<!--/rv:t:1-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n<link\n  rel=\"stylesheet\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.asset('css/rawnode-learn.css'))));
_out += "?v=";
_out += escape(__rv_u((data.learnAssetVersion ?? '1')));
_out += "\"";
_out += "\n  data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"rn-learn-course-detail\"";
_out += "\n  data-authenticated=\"";
_out += escape(__rv_u((data.user ? 'true' : 'false')));
_out += "\"";
_out += "\n  data-enroll-url=\"/learn/api/courses/:id/enroll\"\n  data-bookmark-url=\"/learn/api/courses/:id/bookmark\"\n  data-restart-url=\"/learn/api/courses/:id/restart\"\n  data-login-url=\"/auth-login-cover\"";
_out += "\n  style=\"";
_out += "--rn-course-accent: ";
_out += escape(__rv_u((data.course?.accent)));
_out += ";";
_out += "\"";
_out += ">\n  <div id=\"learn-course-alert\" class=\"mb-5\" aria-live=\"polite\"></div>\n\n  <nav aria-label=\"Breadcrumb\" class=\"mb-5\">\n    <ol class=\"breadcrumb mb-0\">\n      <li class=\"breadcrumb-item\"><a href=\"/learn\">Learn</a></li>\n      <li class=\"breadcrumb-item\"><a href=\"/learn/courses\">Courses</a></li>\n      <li class=\"breadcrumb-item active\" aria-current=\"page\">";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.course?.title)));
_out += "<!--/rv:t:5-->";
_out += "</li>\n    </ol>\n  </nav>\n\n  <section class=\"rn-course-detail-hero mb-6\">\n    <div class=\"row g-6 align-items-center position-relative\">\n      <div class=\"col-xl-8\">\n        <div class=\"d-flex flex-wrap gap-2 mb-4\">\n          <span class=\"badge bg-label-primary\">";
_out += "<!--rv:t:6-->";
_out += escape(__rv_u((data.course?.category_label)));
_out += "<!--/rv:t:6-->";
_out += "</span>\n          <span class=\"badge bg-label-secondary\">";
_out += "<!--rv:t:7-->";
_out += escape(__rv_u((data.course?.level_label)));
_out += "<!--/rv:t:7-->";
_out += "</span>\n          <span class=\"badge bg-label-info\">";
_out += "<!--rv:t:8-->";
_out += escape(__rv_u((data.course?.format_label)));
_out += "<!--/rv:t:8-->";
_out += "</span>\n          ";
if (data.course?.certificate) {
_out += "\n            <span class=\"badge bg-label-success\">Certificate</span>\n          ";
}
_out += "\n        </div>\n\n        <h1 class=\"display-5 mb-4\">";
_out += "<!--rv:t:9-->";
_out += escape(__rv_u((data.course?.title)));
_out += "<!--/rv:t:9-->";
_out += "</h1>\n        <p class=\"lead text-body-secondary mb-5\">";
_out += "<!--rv:t:10-->";
_out += escape(__rv_u((data.course?.summary)));
_out += "<!--/rv:t:10-->";
_out += "</p>\n\n        <div class=\"rn-course-detail-meta mb-5\">\n          <span><i class=\"icon-base ti tabler-clock\"></i>";
_out += "<!--rv:t:11-->";
_out += escape(__rv_u((data.course?.duration_display)));
_out += "<!--/rv:t:11-->";
_out += "</span>\n          <span><i class=\"icon-base ti tabler-list-details\"></i>";
_out += "<!--rv:t:12-->";
_out += escape(__rv_u((data.course?.lesson_count)));
_out += "<!--/rv:t:12-->";
_out += " lessons</span>\n          <span><i class=\"icon-base ti tabler-code\"></i>";
_out += "<!--rv:t:13-->";
_out += escape(__rv_u((data.course?.project_count)));
_out += "<!--/rv:t:13-->";
_out += " projects</span>\n          <span><i class=\"icon-base ti tabler-star-filled text-warning\"></i>";
_out += "<!--rv:t:14-->";
_out += escape(__rv_u((data.course?.rating_average)));
_out += "<!--/rv:t:14-->";
_out += " (";
_out += "<!--rv:t:15-->";
_out += escape(__rv_u((data.course?.rating_count)));
_out += "<!--/rv:t:15-->";
_out += ")</span>\n        </div>\n\n        <div class=\"d-flex flex-wrap gap-3\">\n          ";
if (data.course?.is_enrolled) {
_out += "\n            <a href=\"#course-curriculum-section\" class=\"btn btn-primary btn-lg\">\n              ";
_out += "<!--rv:t:16-->";
_out += escape(__rv_u((data.course?.cta_label)));
_out += "<!--/rv:t:16-->";
_out += "\n              <i class=\"icon-base ti tabler-arrow-right ms-2\"></i>\n            </a>\n          ";
} else {
_out += "\n            <button class=\"btn btn-primary btn-lg\" data-course-action=\"enroll\"";
_out += " data-course-id=\"";
_out += escape(__rv_u((data.course?.id)));
_out += "\"";
_out += ">\n              Start this course\n              <i class=\"icon-base ti tabler-player-play ms-2\"></i>\n            </button>\n          ";
}
_out += "\n\n          <button\n            type=\"button\"\n            class=\"btn btn-label-secondary btn-lg\"\n            data-course-action=\"bookmark\"";
_out += "\n            data-course-id=\"";
_out += escape(__rv_u((data.course?.id)));
_out += "\"";
_out += "\n            aria-pressed=\"";
_out += escape(__rv_u((data.course.is_bookmarked ? 'true' : 'false')));
_out += "\"";
_out += ">\n            <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((data.course.is_bookmarked ? 'tabler-bookmark-filled' : 'tabler-bookmark')));
_out += " me-2";
_out += "\"";
_out += "></i>\n            ";
_out += "<!--rv:t:21-->";
_out += escape(__rv_u((data.course.is_bookmarked ? 'Saved' : 'Save course')));
_out += "<!--/rv:t:21-->";
_out += "\n          </button>\n        </div>\n      </div>\n\n      <div class=\"col-xl-4\">\n        <div class=\"rn-course-detail-cover\">\n          <span class=\"rn-course-cover-pattern\" aria-hidden=\"true\"></span>\n          <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((data.course?.icon)));
_out += "\"";
_out += "></i>\n        </div>\n      </div>\n    </div>\n  </section>\n\n  <div class=\"row g-6\">\n    <div class=\"col-xl-8\">\n      <section class=\"card mb-6\">\n        <div class=\"card-body p-6\">\n          <h2 class=\"h3 mb-4\">About this course</h2>\n          <p class=\"text-body-secondary mb-0\">";
_out += "<!--rv:t:23-->";
_out += escape(__rv_u((data.course.description || data.course.summary)));
_out += "<!--/rv:t:23-->";
_out += "</p>\n        </div>\n      </section>\n\n      ";
if (data.course.outcomes && data.course.outcomes.length) {
_out += "\n        <section class=\"card mb-6\">\n          <div class=\"card-body p-6\">\n            <h2 class=\"h3 mb-4\">What you will learn</h2>\n            <div class=\"row g-3\">\n              ";
for (let outcome of data.course?.outcomes) {
_out += "\n                <div class=\"col-md-6\">\n                  <div class=\"d-flex gap-3\">\n                    <i class=\"icon-base ti tabler-circle-check text-primary mt-1\"></i>\n                    <span>";
_out += "<!--rv:t:24-->";
_out += escape(__rv_u((outcome)));
_out += "<!--/rv:t:24-->";
_out += "</span>\n                  </div>\n                </div>\n              ";
}
_out += "\n            </div>\n          </div>\n        </section>\n      ";
}
_out += "\n\n      <section class=\"card\" id=\"course-curriculum-section\">\n        <div class=\"card-body p-6\">\n          <h2 class=\"h3 mb-4\">Course curriculum</h2>\n\n          ";
if (data.course.curriculum && data.course.curriculum.length) {
_out += "\n            <div class=\"accordion\" id=\"courseCurriculum\">\n              ";
for (let section of data.course?.curriculum) {
_out += "\n                <div class=\"accordion-item\">\n                  <h3 class=\"accordion-header\">\n                    <button class=\"accordion-button collapsed\" type=\"button\" data-bs-toggle=\"collapse\"";
_out += " data-bs-target=\"";
_out += "#section-";
_out += escape(__rv_u((section.order)));
_out += "\"";
_out += " data-rn-no-sdspa>\n                      <span class=\"me-3\">";
_out += "<!--rv:t:26-->";
_out += escape(__rv_u((section.order)));
_out += "<!--/rv:t:26-->";
_out += ".</span>\n                      ";
_out += "<!--rv:t:27-->";
_out += escape(__rv_u((section.title)));
_out += "<!--/rv:t:27-->";
_out += "\n                      <span class=\"badge bg-label-secondary ms-auto me-4\">";
_out += "<!--rv:t:28-->";
_out += escape(__rv_u((section.lessons?.length ?? 0)));
_out += "<!--/rv:t:28-->";
_out += " lessons</span>\n                    </button>\n                  </h3>\n\n                  <div";
_out += " id=\"";
_out += "section-";
_out += escape(__rv_u((section.order)));
_out += "\"";
_out += " class=\"accordion-collapse collapse\" data-bs-parent=\"#courseCurriculum\">\n                    <div class=\"accordion-body\">\n                      ";
for (let lesson of section.lessons) {
_out += "\n                        <div class=\"rn-course-lesson-row\">\n                          <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((lesson.type === 'video' ? 'tabler-player-play' : lesson.type === 'project' ? 'tabler-code' : 'tabler-file-text')));
_out += "\"";
_out += "></i>\n                          <span>";
_out += "<!--rv:t:31-->";
_out += escape(__rv_u((lesson.title)));
_out += "<!--/rv:t:31-->";
_out += "</span>\n                          <small>";
_out += "<!--rv:t:32-->";
_out += escape(__rv_u((lesson.duration ?? '')));
_out += "<!--/rv:t:32-->";
_out += "</small>\n                        </div>\n                      ";
}
_out += "\n                    </div>\n                  </div>\n                </div>\n              ";
}
_out += "\n            </div>\n          ";
} else {
_out += "\n            <p class=\"text-body-secondary mb-0\">The detailed curriculum will be published soon.</p>\n          ";
}
_out += "\n        </div>\n      </section>\n    </div>\n\n    <aside class=\"col-xl-4\">\n      <div class=\"card rn-course-detail-sidebar\">\n        <div class=\"card-body p-5\">\n          <h2 class=\"h5 mb-4\">Course details</h2>\n\n          <dl class=\"rn-course-detail-list\">\n            <div><dt>Instructor</dt><dd>";
_out += "<!--rv:t:33-->";
_out += escape(__rv_u((data.course?.instructor?.name)));
_out += "<!--/rv:t:33-->";
_out += "</dd></div>\n            <div><dt>RawNode version</dt><dd>";
_out += "<!--rv:t:34-->";
_out += escape(__rv_u((data.course?.rawnode_version)));
_out += "<!--/rv:t:34-->";
_out += "</dd></div>\n            <div><dt>Language</dt><dd>";
_out += "<!--rv:t:35-->";
_out += escape(__rv_u((data.course.language.toUpperCase())));
_out += "<!--/rv:t:35-->";
_out += "</dd></div>\n            <div><dt>Access</dt><dd>";
_out += "<!--rv:t:36-->";
_out += escape(__rv_u((data.course.free ? 'Free' : 'Premium')));
_out += "<!--/rv:t:36-->";
_out += "</dd></div>\n          </dl>\n\n          ";
if (data.course.prerequisites && data.course.prerequisites.length) {
_out += "\n            <hr class=\"my-5\" />\n            <h3 class=\"h6 mb-3\">Prerequisites</h3>\n            <ul class=\"ps-4 mb-0\">\n              ";
for (let prerequisite of data.course?.prerequisites) {
_out += "\n                <li class=\"mb-2\">";
_out += "<!--rv:t:37-->";
_out += escape(__rv_u((prerequisite)));
_out += "<!--/rv:t:37-->";
_out += "</li>\n              ";
}
_out += "\n            </ul>\n          ";
}
_out += "\n        </div>\n      </div>\n    </aside>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += "\n  src=\"";
_out += escape(__rv_u((data.asset('js/learn-courses.js'))));
_out += "?v=";
_out += escape(__rv_u((data.learnAssetVersion ?? '1')));
_out += "\"";
_out += "\n  data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
