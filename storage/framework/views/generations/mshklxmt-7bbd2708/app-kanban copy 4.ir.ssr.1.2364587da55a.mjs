'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-kanban copy 4",
  "file": "app-kanban copy 4.rnv",
  "hash": "2364587da55aa679e03e6c11e89d664822ac5fea1a7435941d66bed0fa5561c0",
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
data.$sys.startSection('title', 'Kanban | Mama Africa VIP', _out.length);
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n  <!-- Vuexy Kanban vendor CSS: must be yielded by layouts/app.rnv and marked for SDSPA head reconciliation. -->\n  <link rel=\"stylesheet\"";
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
_out += "\n  <!-- Vuexy Kanban page CSS controls the board and the task editor offcanvas width/spacing. -->\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/app-kanban.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n\n<div class=\"app-kanban\">\n    <!-- Add new board -->\n    <div class=\"row\">\n        <div class=\"col-12\">\n            <form class=\"kanban-add-new-board\">\n                <label class=\"kanban-add-board-btn\" for=\"kanban-add-board-input\">\n                    <i class=\"icon-base ti tabler-plus\"></i>\n                    <span class=\"align-middle\">Add new</span>\n                </label>\n                <input\n                    type=\"text\"\n                    class=\"form-control w-px-250 kanban-add-board-input mb-4 d-none\"\n                    placeholder=\"Add Board Title\"\n                    id=\"kanban-add-board-input\"\n                    required\n                />\n                <div class=\"mb-4 kanban-add-board-input d-none\">\n                    <button class=\"btn btn-primary btn-sm me-4\">Add</button>\n                    <button type=\"button\" class=\"btn btn-label-secondary btn-sm kanban-add-board-cancel-btn\">\n                        Cancel\n                    </button>\n                </div>\n            </form>\n        </div>\n    </div>\n\n    <!-- Kanban Wrapper -->\n    <div class=\"kanban-wrapper\"></div>\n\n    <!-- Edit Task/Task & Activities -->\n    <div class=\"offcanvas offcanvas-end kanban-update-item-sidebar\" tabindex=\"-1\" aria-labelledby=\"kanban-update-item-title\" data-rn-offcanvas>\n        <div class=\"offcanvas-header border-bottom\">\n            <h5 class=\"offcanvas-title\" id=\"kanban-update-item-title\">Edit Task</h5>\n            <button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n        </div>\n        <div class=\"offcanvas-body pt-0\">\n            <div class=\"nav-align-top\">\n                <ul class=\"nav nav-tabs mb-5 rounded-0\">\n                    <li class=\"nav-item\">\n                        <button class=\"nav-link active\" data-bs-toggle=\"tab\" data-bs-target=\"#tab-update\">\n                            <i class=\"icon-base ti tabler-edit icon-18px me-1_5\"></i>\n                            <span class=\"align-middle\">Edit</span>\n                        </button>\n                    </li>\n                    <li class=\"nav-item\">\n                        <button class=\"nav-link\" data-bs-toggle=\"tab\" data-bs-target=\"#tab-activity\">\n                            <i class=\"icon-base ti tabler-chart-pie-2 icon-18px me-1_5\"></i>\n                            <span class=\"align-middle\">Activity</span>\n                        </button>\n                    </li>\n                </ul>\n            </div>\n            <div class=\"tab-content p-0\">\n                <!-- Update item/tasks -->\n                <div class=\"tab-pane fade show active\" id=\"tab-update\" role=\"tabpanel\">\n                    <form>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"title\">Title</label>\n                            <input type=\"text\" id=\"title\" class=\"form-control\" placeholder=\"Enter Title\" />\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"due-date\">Due Date</label>\n                            <input type=\"text\" id=\"due-date\" class=\"form-control\" placeholder=\"Enter Due Date\" />\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"label\"> Label</label>\n                            <select class=\"select2 select2-label form-select\" id=\"label\">\n                                <option data-color=\"bg-label-success\" value=\"UX\">UX</option>\n                                <option data-color=\"bg-label-warning\" value=\"Images\">Images</option>\n                                <option data-color=\"bg-label-info\" value=\"Info\">Info</option>\n                                <option data-color=\"bg-label-danger\" value=\"Code Review\">Code Review</option>\n                                <option data-color=\"bg-label-secondary\" value=\"App\">App</option>\n                                <option data-color=\"bg-label-primary\" value=\"Charts & Maps\">Charts & Maps</option>\n                            </select>\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\">Assigned</label>\n                            <div class=\"assigned d-flex flex-wrap\"></div>\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"attachments\">Attachments</label>\n                            <div>\n                                <input type=\"file\" class=\"form-control\" id=\"attachments\" />\n                            </div>\n                        </div>\n                        <div class=\"mb-5\">\n                            <label class=\"form-label\">Comment</label>\n                            <div class=\"comment-editor border-bottom-0\"></div>\n                            <div class=\"d-flex justify-content-end\">\n                                <div class=\"comment-toolbar\">\n                                    <span class=\"ql-formats me-0\">\n                                        <button class=\"ql-bold\"></button>\n                                        <button class=\"ql-italic\"></button>\n                                        <button class=\"ql-underline\"></button>\n                                        <button class=\"ql-link\"></button>\n                                        <button class=\"ql-image\"></button>\n                                    </span>\n                                </div>\n                            </div>\n                        </div>\n                        <div>\n                            <div class=\"d-flex flex-wrap\">\n                                <button type=\"button\" class=\"btn btn-primary me-4\" data-bs-dismiss=\"offcanvas\">\n                                    Update\n                                </button>\n                                <button type=\"button\" class=\"btn btn-label-danger\" data-bs-dismiss=\"offcanvas\">\n                                    Delete\n                                </button>\n                            </div>\n                        </div>\n                    </form>\n                </div>\n                <!-- Activities -->\n                <div class=\"tab-pane fade text-heading\" id=\"tab-activity\" role=\"tabpanel\">\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <span class=\"avatar-initial bg-label-success rounded-circle\">HJ</span>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Jordan</span> Left the board.</p>\n                            <small class=\"text-body-secondary\">Today 11:00 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/6.png'))));
_out += "\"";
_out += " alt=\"Avatar\" class=\"rounded-circle\"  data-rn-media/>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\">\n                                <span>Dianna</span> mentioned <span class=\"text-primary\">";
_out += "@bruce";
_out += "</span> in a comment.\n                            </p>\n                            <small class=\"text-body-secondary\">Today 10:20 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/2.png'))));
_out += "\"";
_out += " alt=\"Avatar\" class=\"rounded-circle\" data-rn-media />\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Martian</span> added moved Charts & Maps task to the done board.</p>\n                            <small class=\"text-body-secondary\">Today 10:00 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt=\"Avatar\" class=\"rounded-circle\" data-rn-media />\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Barry</span> Commented on App review task.</p>\n                            <small class=\"text-body-secondary\">Today 8:32 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <span class=\"avatar-initial bg-label-dark rounded-circle\">BW</span>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Bruce</span> was assigned task of code review.</p>\n                            <small class=\"text-body-secondary\">Today 8:30 PM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <span class=\"avatar-initial bg-label-danger rounded-circle\">CK</span>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\">\n                                <span>Clark</span> assigned task UX Research to\n                                <span class=\"text-primary\">";
_out += "@martian";
_out += "</span>\n                            </p>\n                            <small class=\"text-body-secondary\">Today 8:00 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/4.png'))));
_out += "\"";
_out += " alt=\"Avatar\" class=\"rounded-circle\" data-rn-media />\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\">\n                                <span>Ray</span> Added moved <span>Forms & Tables</span> task from in progress to done.\n                            </p>\n                            <small class=\"text-body-secondary\">Today 7:45 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/1.png'))));
_out += "\"";
_out += " alt=\"Avatar\" class=\"rounded-circle\" data-rn-media />\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Barry</span> Complete all the tasks assigned to him.</p>\n                            <small class=\"text-body-secondary\">Today 7:17 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <span class=\"avatar-initial bg-label-success rounded-circle\">HJ</span>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Jordan</span> added task to update new images.</p>\n                            <small class=\"text-body-secondary\">Today 7:00 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <img";
_out += " src=\"";
_out += escape(__rv_u((data.asset('img/avatars/6.png'))));
_out += "\"";
_out += " alt=\"Avatar\" class=\"rounded-circle\"  data-rn-media/>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\">\n                                <span>Dianna</span> moved task <span>FAQ UX</span> from in progress to done board.\n                            </p>\n                            <small class=\"text-body-secondary\">Today 7:00 AM</small>\n                        </div>\n                    </div>\n                    <div class=\"media mb-4 d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <span class=\"avatar-initial bg-label-danger rounded-circle\">CK</span>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Clark</span> added new board with name <span>Done</span>.</p>\n                            <small class=\"text-body-secondary\">Yesterday 3:00 PM</small>\n                        </div>\n                    </div>\n                    <div class=\"media d-flex align-items-center\">\n                        <div class=\"avatar me-3 flex-shrink-0\">\n                            <span class=\"avatar-initial bg-label-dark rounded-circle\">BW</span>\n                        </div>\n                        <div class=\"media-body\">\n                            <p class=\"mb-0\"><span>Bruce</span> added new task in progress board.</p>\n                            <small class=\"text-body-secondary\">Yesterday 12:00 PM</small>\n                        </div>\n                    </div>\n                </div>\n            </div>\n        </div>\n    </div>\n</div>\n\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n    <script";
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
_out += " data-rn-page-script></script>\n\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-kanban.js'))));
_out += "?v=rawnode-kanban-1";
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
