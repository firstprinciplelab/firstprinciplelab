'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-kanban copy 6",
  "file": "app-kanban copy 6.rnv",
  "hash": "d1e9e54c2f7a85c65956cb275a0ab51e94c1e3f499c832b603562d2a46d321d6",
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
    "bindings": []
  }
};

export default async function render(data, escape) {
let _out = '';
const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;
const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\nKanban\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jkanban/jkanban.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/typography.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/katex.css'))));
_out += "\"";
_out += " data-rn-head />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/editor.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/app-kanban.css'))));
_out += "\"";
_out += " data-rn-head />\n  <style data-rn-head>\n    .kanban-page-alert:empty { display: none; }\n    .kanban-wrapper .kanban-container { min-height: 480px; }\n    .kanban-item .kanban-task-title { white-space: normal; }\n    .kanban-item .kanban-task-description { white-space: normal; }\n    .kanban-fallback-board {\n      min-width: 280px;\n      max-width: 320px;\n      border: 1px solid var(--bs-border-color);\n      border-radius: .75rem;\n      background: var(--bs-card-bg);\n    }\n  </style>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"app-kanban\"\n  id=\"kanban-page\"\n  data-kanban-url=\"/admin/kanban/data\"\n  data-board-store-url=\"/admin/kanban/boards\"\n  data-board-update-url=\"/admin/kanban/boards/:id\"\n  data-board-delete-url=\"/admin/kanban/boards/:id\"\n  data-task-store-url=\"/admin/kanban/tasks\"\n  data-task-show-url=\"/admin/kanban/tasks/:id\"\n  data-task-update-url=\"/admin/kanban/tasks/:id\"\n  data-task-delete-url=\"/admin/kanban/tasks/:id\"\n  data-reorder-url=\"/admin/kanban/reorder\"\n>\n    <div id=\"kanban-page-alert\" class=\"kanban-page-alert mb-4\"></div>\n\n    <div class=\"d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between mb-6 gap-3\">\n        <div>\n            <h4 class=\"mb-1\">Kanban</h4>\n            <p class=\"mb-0 text-body-secondary\">Track Mama Africa VIP tasks, operations, and follow-ups.</p>\n        </div>\n        <button type=\"button\" class=\"btn btn-primary\" id=\"btn-kanban-refresh\">\n            <i class=\"icon-base ti tabler-refresh me-1\"></i> Refresh\n        </button>\n    </div>\n\n    <!-- Add new board -->\n    <div class=\"row\">\n        <div class=\"col-12\">\n            <form class=\"kanban-add-new-board\" data-no-sdspa data-rn-ajax onsubmit=\"return false;\">\n                <label class=\"kanban-add-board-btn\" for=\"kanban-add-board-input\">\n                    <i class=\"icon-base ti tabler-plus\"></i>\n                    <span class=\"align-middle\">Add new board</span>\n                </label>\n                <input\n                    type=\"text\"\n                    class=\"form-control w-px-250 kanban-add-board-input mb-4 d-none\"\n                    placeholder=\"Add Board Title\"\n                    id=\"kanban-add-board-input\"\n                    autocomplete=\"off\"\n                    required\n                />\n                <div class=\"mb-4 kanban-add-board-input d-none\">\n                    <button type=\"submit\" class=\"btn btn-primary btn-sm me-4\">Add</button>\n                    <button type=\"button\" class=\"btn btn-label-secondary btn-sm kanban-add-board-cancel-btn\">\n                        Cancel\n                    </button>\n                </div>\n            </form>\n        </div>\n    </div>\n\n    <!-- Kanban Wrapper -->\n    <div class=\"kanban-wrapper\"></div>\n\n    <!-- Edit Task/Task & Activities -->\n    <div class=\"offcanvas offcanvas-end kanban-update-item-sidebar\" tabindex=\"-1\" aria-labelledby=\"kanban-update-item-title\" data-rn-offcanvas>\n        <div class=\"offcanvas-header border-bottom\">\n            <h5 class=\"offcanvas-title\" id=\"kanban-update-item-title\">Edit Task</h5>\n            <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n        </div>\n        <div class=\"offcanvas-body pt-0\">\n            <div class=\"nav-align-top\">\n                <ul class=\"nav nav-tabs mb-5 rounded-0\">\n                    <li class=\"nav-item\">\n                        <button type=\"button\" class=\"nav-link active\" data-bs-toggle=\"tab\" data-bs-target=\"#tab-update\">\n                            <i class=\"icon-base ti tabler-edit icon-18px me-1_5\"></i>\n                            <span class=\"align-middle\">Edit</span>\n                        </button>\n                    </li>\n                    <li class=\"nav-item\">\n                        <button type=\"button\" class=\"nav-link\" data-bs-toggle=\"tab\" data-bs-target=\"#tab-activity\">\n                            <i class=\"icon-base ti tabler-chart-pie-2 icon-18px me-1_5\"></i>\n                            <span class=\"align-middle\">Activity</span>\n                        </button>\n                    </li>\n                </ul>\n            </div>\n            <div class=\"tab-content p-0\">\n                <div class=\"tab-pane fade show active\" id=\"tab-update\" role=\"tabpanel\">\n                    <form id=\"kanban-task-form\" data-no-sdspa data-rn-ajax onsubmit=\"return false;\">\n                        <input type=\"hidden\" id=\"kanban-task-id\" value=\"\" />\n                        <input type=\"hidden\" id=\"kanban-task-board-id\" value=\"\" />\n\n                        <div id=\"kanban-form-alert\" class=\"mb-4\"></div>\n\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"title\">Title</label>\n                            <input type=\"text\" id=\"title\" class=\"form-control\" placeholder=\"Enter title\" />\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"due-date\">Due Date</label>\n                            <input type=\"text\" id=\"due-date\" class=\"form-control\" placeholder=\"Enter due date\" />\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"label\">Label</label>\n                            <select class=\"select2 select2-label form-select\" id=\"label\">\n                                <option data-color=\"bg-label-primary\" value=\"General\">General</option>\n                                <option data-color=\"bg-label-success\" value=\"Sales\">Sales</option>\n                                <option data-color=\"bg-label-warning\" value=\"Stock\">Stock</option>\n                                <option data-color=\"bg-label-info\" value=\"Order\">Order</option>\n                                <option data-color=\"bg-label-secondary\" value=\"Admin\">Admin</option>\n                                <option data-color=\"bg-label-danger\" value=\"Urgent\">Urgent</option>\n                            </select>\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"kanban-task-priority\">Priority</label>\n                            <select class=\"form-select\" id=\"kanban-task-priority\">\n                                <option value=\"low\">Low</option>\n                                <option value=\"normal\" selected>Normal</option>\n                                <option value=\"high\">High</option>\n                                <option value=\"urgent\">Urgent</option>\n                            </select>\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"kanban-task-assigned\">Assigned</label>\n                            <input type=\"text\" id=\"kanban-task-assigned\" class=\"form-control\" placeholder=\"Names separated by commas\" />\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\">Description / Comment</label>\n                            <div class=\"comment-editor border-bottom-0\"></div>\n                            <div class=\"d-flex justify-content-end\">\n                                <div class=\"comment-toolbar\">\n                                    <span class=\"ql-formats me-0\">\n                                        <button type=\"button\" class=\"ql-bold\"></button>\n                                        <button type=\"button\" class=\"ql-italic\"></button>\n                                        <button type=\"button\" class=\"ql-underline\"></button>\n                                        <button type=\"button\" class=\"ql-link\"></button>\n                                    </span>\n                                </div>\n                            </div>\n                        </div>\n                        <div>\n                            <div class=\"d-flex flex-wrap gap-2\">\n                                <button type=\"button\" class=\"btn btn-primary\" id=\"btn-kanban-task-save\">Update</button>\n                                <button type=\"button\" class=\"btn btn-label-danger\" id=\"btn-kanban-task-delete\">Delete</button>\n                            </div>\n                        </div>\n                    </form>\n                </div>\n\n                <div class=\"tab-pane fade text-heading\" id=\"tab-activity\" role=\"tabpanel\">\n                    <div id=\"kanban-task-activity\" class=\"text-body-secondary\">\n                        Select a task to see its activity and metadata.\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jkanban/jkanban.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/katex.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/quill.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-kanban.js'))));
_out += "?v=rawnode-kanban-2";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('buildscript', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
