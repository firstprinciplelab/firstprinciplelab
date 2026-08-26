'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "learn.courses",
  "file": "learn/courses.rnv",
  "hash": "03182d3c30b57bc47df8b83a86988344318099f7d015382459c81b539ebe7be8",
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
        "id": 2,
        "kind": "t",
        "mode": "raw",
        "ctx": 0
      },
      {
        "id": 3,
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
        "id": 17,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 18,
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
        "id": 28,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 29,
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
      },
      {
        "id": 38,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 39,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 40,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 41,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 42,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 43,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 46,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 47,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 49,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 55,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 56,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 57,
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
_out += "\nRawNode Courses\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('description', _out.length);
_out += "\nOfficial RawNode courses, guided learning paths, projects, and video lessons.\n";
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
_out += "\n<div\n  class=\"rn-learn-courses\"\n  id=\"learn-course-catalog\"\n  data-catalog-url=\"/learn/api/courses\"\n  data-enroll-url=\"/learn/api/courses/:id/enroll\"\n  data-bookmark-url=\"/learn/api/courses/:id/bookmark\"\n  data-restart-url=\"/learn/api/courses/:id/restart\"\n  data-login-url=\"/auth-login-cover\"";
_out += "\n  data-authenticated=\"";
_out += escape(__rv_u((data.viewer?.authenticated ? 'true' : 'false')));
_out += "\"";
_out += "\n  data-rn-page-module=\"learn-courses\"\n>\n  <script type=\"application/json\" id=\"learn-courses-initial\">";
_out += "<!--rv:h:2-->";
_out += __rv_raw(__rv_u((data.learnInitialJson ?? '{}')), "html");
_out += "<!--/rv:h:2-->";
_out += "</script>\n\n  <div id=\"learn-course-alert\" class=\"mb-5\" aria-live=\"polite\"></div>\n\n  <section class=\"rn-learn-hero mb-6\" aria-labelledby=\"learn-courses-title\">\n    <div class=\"rn-learn-hero-glow\" aria-hidden=\"true\"></div>\n\n    <div class=\"row align-items-center g-6 position-relative\">\n      <div class=\"col-xl-7\">\n        <div class=\"d-flex flex-wrap align-items-center gap-2 mb-4\">\n          <span class=\"badge bg-label-primary\">\n            <i class=\"icon-base ti tabler-school me-1\"></i>\n            Official RawNode Learn\n          </span>\n\n          <span class=\"badge bg-label-secondary\">\n            RawNode ";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.docsVersion ?? '1.x')));
_out += "<!--/rv:t:3-->";
_out += "\n          </span>\n        </div>\n\n        <h1 id=\"learn-courses-title\" class=\"display-5 mb-4\">\n          Learn RawNode by building real systems.\n        </h1>\n\n        <p class=\"lead text-body-secondary mb-5\">\n          Follow structured courses, project-based tutorials, written lessons,\n          and video walkthroughs—from your first route to enterprise-grade,\n          full-stack RawNode applications.\n        </p>\n\n        <form\n          id=\"learn-course-search-form\"\n          class=\"rn-learn-search\"\n          role=\"search\"\n          data-no-sdspa\n          data-rn-ajax\n          novalidate>\n          <label class=\"visually-hidden\" for=\"learn-course-search\">\n            Search RawNode courses\n          </label>\n\n          <i class=\"icon-base ti tabler-search\" aria-hidden=\"true\"></i>\n\n          <input\n            id=\"learn-course-search\"\n            class=\"form-control\"\n            type=\"search\"\n            name=\"q\"";
_out += "\n            value=\"";
_out += escape(__rv_u((data.catalog?.filters?.q ?? '')));
_out += "\"";
_out += "\n            placeholder=\"Search courses, modules, projects, or skills…\"\n            autocomplete=\"off\" />\n\n          <button type=\"submit\" class=\"btn btn-primary\">\n            Search courses\n          </button>\n        </form>\n\n        <div class=\"rn-learn-hero-links mt-4\">\n          <span class=\"text-body-secondary\">Popular:</span>\n          <button type=\"button\" class=\"btn btn-sm btn-text-secondary\" data-quick-search=\"RawMongo\">RawMongo</button>\n          <button type=\"button\" class=\"btn btn-sm btn-text-secondary\" data-quick-search=\"Reactive\">Reactive</button>\n          <button type=\"button\" class=\"btn btn-sm btn-text-secondary\" data-quick-search=\"WebSocket\">WebSocket</button>\n          <button type=\"button\" class=\"btn btn-sm btn-text-secondary\" data-quick-search=\"Security\">Security</button>\n        </div>\n      </div>\n\n      <div class=\"col-xl-5\">\n        <div class=\"rn-learn-hero-panel\">\n          <div class=\"rn-learn-code-window\" aria-hidden=\"true\">\n            <div class=\"rn-learn-code-header\">\n              <span></span><span></span><span></span>\n              <small>learn/rawnode-fundamentals.js</small>\n            </div>\n\n            <pre><code><span class=\"rn-code-keyword\">import</span> { Router } <span class=\"rn-code-keyword\">from</span> <span class=\"rn-code-string\">'#Router'</span>;\n<span class=\"rn-code-keyword\">import</span> { Mongo } <span class=\"rn-code-keyword\">from</span> <span class=\"rn-code-string\">'#rawmongo'</span>;\n\nRouter.<span class=\"rn-code-function\">get</span>(<span class=\"rn-code-string\">'/courses'</span>, <span class=\"rn-code-keyword\">async</span> (req, res) =&gt; {\n  <span class=\"rn-code-keyword\">const</span> courses = <span class=\"rn-code-keyword\">await</span> Mongo\n    .<span class=\"rn-code-function\">table</span>(<span class=\"rn-code-string\">'learn_courses'</span>)\n    .<span class=\"rn-code-function\">where</span>(<span class=\"rn-code-string\">'status'</span>, <span class=\"rn-code-string\">'published'</span>)\n    .<span class=\"rn-code-function\">get</span>();\n\n  <span class=\"rn-code-keyword\">return</span> res.<span class=\"rn-code-function\">view</span>(<span class=\"rn-code-string\">'learn.courses'</span>, { courses });\n});</code></pre>\n          </div>\n        </div>\n      </div>\n    </div>\n  </section>\n\n  <section class=\"row g-4 mb-6\" aria-label=\"Learning summary\">\n    <div class=\"col-sm-6 col-xl\">\n      <div class=\"rn-learn-stat-card\">\n        <span class=\"rn-learn-stat-icon\"><i class=\"icon-base ti tabler-books\"></i></span>\n        <div>\n          <strong id=\"learn-stat-total\">";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.summary?.total_courses ?? 0)));
_out += "<!--/rv:t:5-->";
_out += "</strong>\n          <span>Published courses</span>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-sm-6 col-xl\">\n      <div class=\"rn-learn-stat-card\">\n        <span class=\"rn-learn-stat-icon\"><i class=\"icon-base ti tabler-player-play\"></i></span>\n        <div>\n          <strong id=\"learn-stat-progress\">";
_out += "<!--rv:t:6-->";
_out += escape(__rv_u((data.summary?.in_progress ?? 0)));
_out += "<!--/rv:t:6-->";
_out += "</strong>\n          <span>In progress</span>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-sm-6 col-xl\">\n      <div class=\"rn-learn-stat-card\">\n        <span class=\"rn-learn-stat-icon\"><i class=\"icon-base ti tabler-rosette-discount-check\"></i></span>\n        <div>\n          <strong id=\"learn-stat-completed\">";
_out += "<!--rv:t:7-->";
_out += escape(__rv_u((data.summary?.completed ?? 0)));
_out += "<!--/rv:t:7-->";
_out += "</strong>\n          <span>Completed</span>\n        </div>\n      </div>\n    </div>\n\n    <div class=\"col-sm-6 col-xl\">\n      <div class=\"rn-learn-stat-card\">\n        <span class=\"rn-learn-stat-icon\"><i class=\"icon-base ti tabler-bookmark\"></i></span>\n        <div>\n          <strong id=\"learn-stat-saved\">";
_out += "<!--rv:t:8-->";
_out += escape(__rv_u((data.summary?.saved ?? 0)));
_out += "<!--/rv:t:8-->";
_out += "</strong>\n          <span>Saved courses</span>\n        </div>\n      </div>\n    </div>\n  </section>\n\n  ";
if (data.continueLearning && data.continueLearning.length) {
_out += "\n    <section class=\"mb-6\" aria-labelledby=\"continue-learning-title\">\n      <div class=\"d-flex flex-wrap align-items-end justify-content-between gap-3 mb-4\">\n        <div>\n          <span class=\"text-uppercase text-primary fw-semibold small\">Your learning</span>\n          <h2 id=\"continue-learning-title\" class=\"h3 mb-1\">Continue where you left off</h2>\n          <p class=\"text-body-secondary mb-0\">Resume your most recently active RawNode courses.</p>\n        </div>\n\n        <button type=\"button\" class=\"btn btn-label-primary\" data-set-mode=\"enrolled\">\n          View all enrolled\n          <i class=\"icon-base ti tabler-arrow-right ms-1\"></i>\n        </button>\n      </div>\n\n      <div class=\"row g-4\" id=\"learn-continue-grid\">\n        ";
for (let course of data.continueLearning) {
_out += "\n          <div class=\"col-md-6 col-xl-4\">\n            <a";
_out += "\n              href=\"";
_out += escape(__rv_u((course.details_url)));
_out += "\"";
_out += "\n              class=\"rn-learn-continue-card\"";
_out += "\n              style=\"";
_out += "--rn-course-accent: ";
_out += escape(__rv_u((course.accent)));
_out += ";";
_out += "\"";
_out += ">\n              <span class=\"rn-learn-continue-icon\">\n                <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((course.icon)));
_out += "\"";
_out += "></i>\n              </span>\n\n              <span class=\"rn-learn-continue-body\">\n                <small>";
_out += "<!--rv:t:12-->";
_out += escape(__rv_u((course.category_label)));
_out += "<!--/rv:t:12-->";
_out += "</small>\n                <strong>";
_out += "<!--rv:t:13-->";
_out += escape(__rv_u((course.title)));
_out += "<!--/rv:t:13-->";
_out += "</strong>\n\n                <span class=\"progress\"";
_out += " aria-label=\"";
_out += escape(__rv_u((course.progress_percent)));
_out += " percent complete";
_out += "\"";
_out += ">\n                  <span\n                    class=\"progress-bar\"";
_out += "\n                    style=\"";
_out += "width: ";
_out += escape(__rv_u((course.progress_percent)));
_out += "%;";
_out += "\"";
_out += "\n                    aria-valuemin=\"0\"\n                    aria-valuemax=\"100\"";
_out += "\n                    aria-valuenow=\"";
_out += escape(__rv_u((course.progress_percent)));
_out += "\"";
_out += "></span>\n                </span>\n\n                <span>";
_out += "<!--rv:t:17-->";
_out += escape(__rv_u((course.progress_percent)));
_out += "<!--/rv:t:17-->";
_out += "% complete</span>\n              </span>\n\n              <i class=\"icon-base ti tabler-chevron-right\"></i>\n            </a>\n          </div>\n        ";
}
_out += "\n      </div>\n    </section>\n  ";
}
_out += "\n\n  <section class=\"mb-7\" aria-labelledby=\"course-catalog-title\">\n    <div class=\"d-flex flex-wrap align-items-end justify-content-between gap-3 mb-4\">\n      <div>\n        <span class=\"text-uppercase text-primary fw-semibold small\">Course catalog</span>\n        <h2 id=\"course-catalog-title\" class=\"h3 mb-1\">Build your RawNode expertise</h2>\n        <p class=\"text-body-secondary mb-0\" id=\"learn-course-result-summary\">\n          Showing ";
_out += "<!--rv:t:18-->";
_out += escape(__rv_u((data.catalog?.meta?.total ?? 0)));
_out += "<!--/rv:t:18-->";
_out += " courses.\n        </p>\n      </div>\n\n      <button\n        type=\"button\"\n        class=\"btn btn-label-secondary d-lg-none\"\n        data-bs-toggle=\"offcanvas\"\n        data-bs-target=\"#learnCourseFilters\"\n        data-rn-no-sdspa>\n        <i class=\"icon-base ti tabler-adjustments-horizontal me-1\"></i>\n        Filters\n      </button>\n    </div>\n\n    <div class=\"row g-5\">\n      <div class=\"col-lg-3\">\n        <div\n          class=\"offcanvas-lg offcanvas-start rn-learn-filter-shell\"\n          tabindex=\"-1\"\n          id=\"learnCourseFilters\"\n          aria-labelledby=\"learnCourseFiltersLabel\">\n          <div class=\"offcanvas-header d-lg-none\">\n            <h5 id=\"learnCourseFiltersLabel\" class=\"offcanvas-title\">Filter courses</h5>\n            <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n          </div>\n\n          <div class=\"offcanvas-body p-0\">\n            <form id=\"learn-course-filters\" class=\"rn-learn-filters\" data-no-sdspa data-rn-ajax>\n              <div class=\"d-flex align-items-center justify-content-between mb-4\">\n                <h3 class=\"h5 mb-0\">Filters</h3>\n                <button type=\"reset\" class=\"btn btn-sm btn-text-secondary\" id=\"learn-reset-filters\">Reset</button>\n              </div>\n\n              <div class=\"mb-5\">\n                <label class=\"form-label\" for=\"learn-filter-mode\">Collection</label>\n                <select class=\"form-select\" id=\"learn-filter-mode\" name=\"mode\">\n                  <option value=\"all\">All courses</option>\n                  <option value=\"enrolled\">My courses</option>\n                  <option value=\"saved\">Saved courses</option>\n                  <option value=\"completed\">Completed</option>\n                </select>\n              </div>\n\n              <div class=\"mb-5\">\n                <label class=\"form-label\" for=\"learn-filter-category\">Category</label>\n                <select class=\"form-select\" id=\"learn-filter-category\" name=\"category\">\n                  <option value=\"\">All categories</option>\n                  ";
for (let category of data.categories) {
_out += "\n                    <option";
_out += " value=\"";
_out += escape(__rv_u((category.value)));
_out += "\"";
_out += ">";
_out += "<!--rv:t:20-->";
_out += escape(__rv_u((category.label)));
_out += "<!--/rv:t:20-->";
_out += "</option>\n                  ";
}
_out += "\n                </select>\n              </div>\n\n              <div class=\"mb-5\">\n                <label class=\"form-label\" for=\"learn-filter-level\">Level</label>\n                <select class=\"form-select\" id=\"learn-filter-level\" name=\"level\">\n                  <option value=\"\">All levels</option>\n                  <option value=\"beginner\">Beginner</option>\n                  <option value=\"intermediate\">Intermediate</option>\n                  <option value=\"advanced\">Advanced</option>\n                  <option value=\"all-levels\">All levels</option>\n                </select>\n              </div>\n\n              <div class=\"mb-5\">\n                <label class=\"form-label\" for=\"learn-filter-format\">Format</label>\n                <select class=\"form-select\" id=\"learn-filter-format\" name=\"format\">\n                  <option value=\"\">All formats</option>\n                  <option value=\"article\">Articles</option>\n                  <option value=\"video\">Video</option>\n                  <option value=\"hybrid\">Article + video</option>\n                  <option value=\"project\">Project</option>\n                  <option value=\"workshop\">Workshop</option>\n                </select>\n              </div>\n\n              <div class=\"mb-5\">\n                <label class=\"form-label\" for=\"learn-filter-sort\">Sort by</label>\n                <select class=\"form-select\" id=\"learn-filter-sort\" name=\"sort\">\n                  <option value=\"featured\">Featured</option>\n                  <option value=\"newest\">Newest</option>\n                  <option value=\"popular\">Most popular</option>\n                  <option value=\"rating\">Highest rated</option>\n                  <option value=\"duration-asc\">Shortest first</option>\n                  <option value=\"duration-desc\">Longest first</option>\n                </select>\n              </div>\n\n              <div class=\"form-check form-switch mb-4\">\n                <input class=\"form-check-input\" type=\"checkbox\" id=\"learn-hide-completed\" name=\"hide_completed\" />\n                <label class=\"form-check-label\" for=\"learn-hide-completed\">Hide completed courses</label>\n              </div>\n            </form>\n          </div>\n        </div>\n      </div>\n\n      <div class=\"col-lg-9\">\n        <div id=\"learn-course-loading\" class=\"rn-learn-loading d-none\" aria-hidden=\"true\">\n          <div class=\"rn-course-skeleton\"><span></span><span></span><span></span><span></span></div>\n          <div class=\"rn-course-skeleton\"><span></span><span></span><span></span><span></span></div>\n          <div class=\"rn-course-skeleton\"><span></span><span></span><span></span><span></span></div>\n          <div class=\"rn-course-skeleton\"><span></span><span></span><span></span><span></span></div>\n          <div class=\"rn-course-skeleton\"><span></span><span></span><span></span><span></span></div>\n          <div class=\"rn-course-skeleton\"><span></span><span></span><span></span><span></span></div>\n        </div>\n\n        <div class=\"row g-5\" id=\"learn-course-grid\">\n          ";
if (data.courses && data.courses.length) {
_out += "\n            ";
for (let course of data.courses) {
_out += "\n              <div class=\"col-md-6 col-xl-4\" data-course-column>\n                <article\n                  class=\"rn-course-card\"";
_out += "\n                  data-course-id=\"";
_out += escape(__rv_u((course.id)));
_out += "\"";
_out += "\n                  style=\"";
_out += "--rn-course-accent: ";
_out += escape(__rv_u((course.accent)));
_out += ";";
_out += "\"";
_out += ">\n                  <a";
_out += " href=\"";
_out += escape(__rv_u((course.details_url)));
_out += "\"";
_out += " class=\"rn-course-cover\"";
_out += " aria-label=\"";
_out += "Open ";
_out += escape(__rv_u((course.title)));
_out += "\"";
_out += ">\n                    ";
if (course.cover_image) {
_out += "\n                      <img";
_out += " src=\"";
_out += escape(__rv_u((course.cover_image)));
_out += "\"";
_out += " alt=\"";
_out += escape(__rv_u((course.cover_alt)));
_out += "\"";
_out += " loading=\"lazy\" decoding=\"async\" />\n                    ";
} else {
_out += "\n                      <span class=\"rn-course-cover-pattern\" aria-hidden=\"true\"></span>\n                      <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((course.icon)));
_out += "\"";
_out += " aria-hidden=\"true\"></i>\n                    ";
}
_out += "\n\n                    <span class=\"rn-course-format\">";
_out += "<!--rv:t:28-->";
_out += escape(__rv_u((course.format_label)));
_out += "<!--/rv:t:28-->";
_out += "</span>\n\n                    ";
if (course.featured) {
_out += "\n                      <span class=\"rn-course-featured\">\n                        <i class=\"icon-base ti tabler-sparkles\"></i>\n                        Featured\n                      </span>\n                    ";
}
_out += "\n                  </a>\n\n                  <div class=\"rn-course-card-body\">\n                    <div class=\"d-flex align-items-center justify-content-between gap-2 mb-3\">\n                      <span class=\"badge bg-label-primary\">";
_out += "<!--rv:t:29-->";
_out += escape(__rv_u((course.category_label)));
_out += "<!--/rv:t:29-->";
_out += "</span>\n\n                      <button\n                        type=\"button\"";
_out += "\n                        class=\"";
_out += "btn btn-sm btn-icon btn-text-secondary rn-course-bookmark ";
_out += escape(__rv_u((course.is_bookmarked ? 'is-active' : '')));
_out += "\"";
_out += "\n                        data-course-action=\"bookmark\"";
_out += "\n                        data-course-id=\"";
_out += escape(__rv_u((course.id)));
_out += "\"";
_out += "\n                        aria-label=\"";
_out += escape(__rv_u((course.is_bookmarked ? 'Remove saved course' : 'Save course')));
_out += "\"";
_out += "\n                        aria-pressed=\"";
_out += escape(__rv_u((course.is_bookmarked ? 'true' : 'false')));
_out += "\"";
_out += ">\n                        <i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((course.is_bookmarked ? 'tabler-bookmark-filled' : 'tabler-bookmark')));
_out += "\"";
_out += "></i>\n                      </button>\n                    </div>\n\n                    <a";
_out += " href=\"";
_out += escape(__rv_u((course.details_url)));
_out += "\"";
_out += " class=\"rn-course-title\">";
_out += "<!--rv:t:36-->";
_out += escape(__rv_u((course.title)));
_out += "<!--/rv:t:36-->";
_out += "</a>\n                    <p class=\"rn-course-summary\">";
_out += "<!--rv:t:37-->";
_out += escape(__rv_u((course.summary)));
_out += "<!--/rv:t:37-->";
_out += "</p>\n\n                    <div class=\"rn-course-meta\">\n                      <span><i class=\"icon-base ti tabler-chart-bar\"></i>";
_out += "<!--rv:t:38-->";
_out += escape(__rv_u((course.level_label)));
_out += "<!--/rv:t:38-->";
_out += "</span>\n                      <span><i class=\"icon-base ti tabler-clock\"></i>";
_out += "<!--rv:t:39-->";
_out += escape(__rv_u((course.duration_display)));
_out += "<!--/rv:t:39-->";
_out += "</span>\n                      <span><i class=\"icon-base ti tabler-list-details\"></i>";
_out += "<!--rv:t:40-->";
_out += escape(__rv_u((course.lesson_count)));
_out += "<!--/rv:t:40-->";
_out += " lessons</span>\n                    </div>\n\n                    ";
if (course.is_enrolled) {
_out += "\n                      <div class=\"rn-course-progress mt-4\">\n                        <div class=\"d-flex align-items-center justify-content-between mb-2\">\n                          <span>";
_out += "<!--rv:t:41-->";
_out += escape(__rv_u((course.progress_percent)));
_out += "<!--/rv:t:41-->";
_out += "% complete</span>\n                          <span>";
_out += "<!--rv:t:42-->";
_out += escape(__rv_u((course.enrollment.completed_lessons)));
_out += "<!--/rv:t:42-->";
_out += "/";
_out += "<!--rv:t:43-->";
_out += escape(__rv_u((course.enrollment.total_lessons)));
_out += "<!--/rv:t:43-->";
_out += "</span>\n                        </div>\n                        <div class=\"progress\" style=\"height: 7px;\">\n                          <div class=\"progress-bar\"";
_out += " style=\"";
_out += "width: ";
_out += escape(__rv_u((course.progress_percent)));
_out += "%;";
_out += "\"";
_out += " aria-valuemin=\"0\" aria-valuemax=\"100\"";
_out += " aria-valuenow=\"";
_out += escape(__rv_u((course.progress_percent)));
_out += "\"";
_out += "></div>\n                        </div>\n                      </div>\n                    ";
}
_out += "\n\n                    <div class=\"rn-course-card-footer\">\n                      <div class=\"rn-course-rating\" title=\"Course rating\">\n                        <i class=\"icon-base ti tabler-star-filled\"></i>\n                        <strong>";
_out += "<!--rv:t:46-->";
_out += escape(__rv_u((course.rating_average)));
_out += "<!--/rv:t:46-->";
_out += "</strong>\n                        <span>(";
_out += "<!--rv:t:47-->";
_out += escape(__rv_u((course.rating_count)));
_out += "<!--/rv:t:47-->";
_out += ")</span>\n                      </div>\n\n                      ";
if (course.is_enrolled) {
_out += "\n                        <a";
_out += " href=\"";
_out += escape(__rv_u((course.details_url)));
_out += "\"";
_out += " class=\"btn btn-primary btn-sm flex-grow-1\">\n                          ";
_out += "<!--rv:t:49-->";
_out += escape(__rv_u((course.cta_label)));
_out += "<!--/rv:t:49-->";
_out += "\n                          <i class=\"icon-base ti tabler-arrow-right ms-1\"></i>\n                        </a>\n                      ";
} else {
_out += "\n                        <button\n                          type=\"button\"\n                          class=\"btn btn-primary btn-sm flex-grow-1\"\n                          data-course-action=\"enroll\"";
_out += "\n                          data-course-id=\"";
_out += escape(__rv_u((course.id)));
_out += "\"";
_out += ">\n                          Start course\n                          <i class=\"icon-base ti tabler-player-play ms-1\"></i>\n                        </button>\n                      ";
}
_out += "\n                    </div>\n                  </div>\n                </article>\n              </div>\n            ";
}
_out += "\n          ";
}
_out += "\n        </div>\n\n        <div id=\"learn-course-empty\"";
_out += " class=\"";
_out += "rn-learn-empty ";
_out += escape(__rv_u((data.courses && data.courses.length ? 'd-none' : '')));
_out += "\"";
_out += ">\n          <span><i class=\"icon-base ti tabler-books-off\"></i></span>\n          <h3>No courses matched those filters</h3>\n          <p>Try a different search, level, category, or learning collection.</p>\n          <button type=\"button\" class=\"btn btn-label-primary\" data-reset-catalog>Reset course filters</button>\n        </div>\n\n        <nav class=\"mt-6\" aria-label=\"Course catalog pages\">\n          <ul class=\"pagination pagination-rounded justify-content-center mb-0\" id=\"learn-course-pagination\"></ul>\n        </nav>\n      </div>\n    </div>\n  </section>\n\n  <section class=\"mb-7\" aria-labelledby=\"learning-paths-title\">\n    <div class=\"text-center mx-auto mb-5 rn-learn-section-intro\">\n      <span class=\"text-uppercase text-primary fw-semibold small\">Guided pathways</span>\n      <h2 id=\"learning-paths-title\" class=\"h2 mb-2\">Choose a learning path</h2>\n      <p class=\"text-body-secondary mb-0\">\n        Follow a coherent sequence of courses instead of assembling a curriculum by guesswork.\n      </p>\n    </div>\n\n    <div class=\"row g-5\" id=\"learn-path-grid\">\n      ";
for (let path of data.learningPaths) {
_out += "\n        <div class=\"col-md-6 col-xl-3\">\n          <a";
_out += " href=\"";
_out += escape(__rv_u((path.url)));
_out += "\"";
_out += " class=\"rn-learning-path-card\"";
_out += " style=\"";
_out += "--rn-course-accent: ";
_out += escape(__rv_u((path.accent)));
_out += ";";
_out += "\"";
_out += ">\n            <span class=\"rn-learning-path-icon\"><i";
_out += " class=\"";
_out += "icon-base ti ";
_out += escape(__rv_u((path.icon)));
_out += "\"";
_out += "></i></span>\n            <span class=\"rn-learning-path-body\">\n              <strong>";
_out += "<!--rv:t:55-->";
_out += escape(__rv_u((path.title)));
_out += "<!--/rv:t:55-->";
_out += "</strong>\n              <span>";
_out += "<!--rv:t:56-->";
_out += escape(__rv_u((path.summary)));
_out += "<!--/rv:t:56-->";
_out += "</span>\n              <small>";
_out += "<!--rv:t:57-->";
_out += escape(__rv_u((path.course_count)));
_out += "<!--/rv:t:57-->";
_out += " courses</small>\n            </span>\n            <i class=\"icon-base ti tabler-arrow-up-right\"></i>\n          </a>\n        </div>\n      ";
}
_out += "\n    </div>\n  </section>\n\n  <section class=\"rn-learn-cta\">\n    <div>\n      <span class=\"badge bg-label-primary mb-3\">Project-based learning</span>\n      <h2 class=\"h2 mb-3\">Build software that belongs in production.</h2>\n      <p class=\"text-body-secondary mb-0\">\n        Complete guided projects, operational checklists, and architecture exercises—not isolated toy snippets.\n      </p>\n    </div>\n\n    <div class=\"d-flex flex-wrap gap-3\">\n      <a href=\"/learn/courses?format=project\" class=\"btn btn-primary\">\n        Explore projects\n        <i class=\"icon-base ti tabler-arrow-right ms-1\"></i>\n      </a>\n      <a href=\"/docs/1.x\" class=\"btn btn-label-secondary\">Open the documentation</a>\n    </div>\n  </section>\n</div>\n";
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
