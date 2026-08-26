'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-kanban copy 8",
  "file": "app-kanban copy 8.rnv",
  "hash": "4d31f306bab10ff09d642ec9bf6e298342e665057a071ff563bee0758781960d",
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
_out += "\n  Operational Kanban\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jkanban/jkanban.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n<style data-rn-head>\n  /* Mama Africa VIP - dark responsive Kanban skin */\n  #kanban-page {\n    --mav-kanban-gap: 1rem;\n    --mav-kanban-board-min: 18.5rem;\n    --mav-kanban-board-max: 24rem;\n    --mav-kanban-card-bg: rgba(var(--bs-body-color-rgb), .035);\n    --mav-kanban-card-border: rgba(255, 255, 255, .08);\n    --mav-kanban-card-shadow: 0 .35rem 1rem rgba(0, 0, 0, .18);\n  }\n\n  [data-bs-theme='dark'] #kanban-page,\n  .dark-style #kanban-page {\n    --mav-kanban-card-bg: rgba(255, 255, 255, .045);\n    --mav-kanban-card-border: rgba(255, 255, 255, .09);\n    --mav-kanban-card-shadow: 0 .5rem 1.25rem rgba(0, 0, 0, .35);\n  }\n\n  #kanban-page .kanban-wrapper {\n    overflow: visible !important;\n  }\n\n  #kanban-page #kanban-board-root {\n    width: 100%;\n  }\n\n  /* jKanban defaults force an endlessly wide single row. Override it with a\n     responsive grid while keeping each .kanban-board draggable/sortable. */\n  #kanban-page #kanban-board-root > .kanban-container,\n  #kanban-page .kanban-container {\n    width: 100% !important;\n    display: grid !important;\n    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--mav-kanban-board-min)), 1fr));\n    gap: var(--mav-kanban-gap) !important;\n    align-items: start;\n    overflow: visible !important;\n    transform: none !important;\n  }\n\n  ";
_out += "@media(min-width: 1600px)";
_out += " {\n    #kanban-page #kanban-board-root > .kanban-container,\n    #kanban-page .kanban-container {\n      grid-template-columns: repeat(auto-fill, minmax(var(--mav-kanban-board-min), var(--mav-kanban-board-max)));\n    }\n  }\n\n  #kanban-page .kanban-board,\n  #kanban-page .kanban-fallback-board {\n    width: 100% !important;\n    min-width: 0 !important;\n    max-width: none !important;\n    margin: 0 !important;\n    border: 1px solid var(--mav-kanban-card-border) !important;\n    border-radius: 1rem !important;\n    background: var(--bs-card-bg) !important;\n    box-shadow: var(--mav-kanban-card-shadow);\n    overflow: hidden;\n  }\n\n  #kanban-page .kanban-board-header,\n  #kanban-page .kanban-title-board,\n  #kanban-page .kanban-board > header {\n    color: var(--bs-heading-color) !important;\n  }\n\n  #kanban-page .kanban-board-header,\n  #kanban-page .kanban-board > header {\n    border-bottom: 1px solid var(--mav-kanban-card-border);\n    background: linear-gradient(180deg, rgba(var(--bs-primary-rgb), .10), rgba(var(--bs-body-bg-rgb), .02));\n    padding: 1rem !important;\n  }\n\n  #kanban-page .kanban-title-board {\n    font-size: .95rem !important;\n    font-weight: 700 !important;\n    letter-spacing: .01em;\n  }\n\n  #kanban-page .kanban-drag {\n    min-height: 5rem;\n    padding: .9rem !important;\n    background: rgba(var(--bs-body-color-rgb), .015);\n  }\n\n  [data-bs-theme='dark'] #kanban-page .kanban-drag,\n  .dark-style #kanban-page .kanban-drag {\n    background: rgba(255, 255, 255, .018);\n  }\n\n  #kanban-page .kanban-item {\n    padding: 0 !important;\n    margin: 0 0 .85rem !important;\n    border: 1px solid var(--mav-kanban-card-border) !important;\n    border-radius: .95rem !important;\n    background: var(--mav-kanban-card-bg) !important;\n    color: var(--bs-body-color) !important;\n    box-shadow: none !important;\n    overflow: hidden;\n    transition: transform .16s ease, border-color .16s ease, background-color .16s ease, box-shadow .16s ease;\n  }\n\n  #kanban-page .kanban-item:hover {\n    transform: translateY(-1px);\n    border-color: rgba(var(--bs-primary-rgb), .35) !important;\n    box-shadow: 0 .6rem 1.4rem rgba(0, 0, 0, .18) !important;\n  }\n\n  #kanban-page .mav-kanban-task {\n    padding: 1rem;\n  }\n\n  #kanban-page .mav-kanban-task-title {\n    color: var(--bs-heading-color);\n    font-weight: 700;\n    line-height: 1.35;\n  }\n\n  #kanban-page .mav-kanban-task-description {\n    display: -webkit-box;\n    -webkit-line-clamp: 2;\n    -webkit-box-orient: vertical;\n    overflow: hidden;\n    min-height: 0;\n  }\n\n  #kanban-page .mav-kanban-meta {\n    color: var(--bs-secondary-color);\n    font-size: .78rem;\n  }\n\n  #kanban-page .mav-kanban-progress {\n    height: .35rem;\n    border-radius: 999px;\n    background: rgba(var(--bs-secondary-rgb), .15);\n    overflow: hidden;\n  }\n\n  #kanban-page .mav-kanban-progress > span {\n    display: block;\n    height: 100%;\n    border-radius: inherit;\n    background: rgba(var(--bs-primary-rgb), .85);\n  }\n\n  #kanban-page .kanban-title-button,\n  #kanban-page .btn-add-task-fallback {\n    width: 100%;\n    border: 1px dashed rgba(var(--bs-primary-rgb), .35) !important;\n    border-radius: .85rem !important;\n    color: var(--bs-primary) !important;\n    background: rgba(var(--bs-primary-rgb), .06) !important;\n    padding: .7rem .9rem !important;\n    font-weight: 600;\n  }\n\n  #kanban-page .new-item-form textarea {\n    background: var(--bs-body-bg);\n    color: var(--bs-body-color);\n    border-color: var(--bs-border-color);\n    border-radius: .85rem;\n  }\n\n  #kanban-page .mav-kanban-empty {\n    border: 1px dashed var(--mav-kanban-card-border);\n    border-radius: .95rem;\n    padding: 1rem;\n    color: var(--bs-secondary-color);\n    text-align: center;\n    background: rgba(var(--bs-body-color-rgb), .025);\n  }\n</style>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  id=\"kanban-page\"\n  class=\"app-kanban\"\n  data-kanban-url=\"/admin/kanban/data\"\n  data-users-url=\"/admin/kanban/users\"\n  data-board-store-url=\"/admin/kanban/boards\"\n  data-board-update-url=\"/admin/kanban/boards/:id\"\n  data-board-member-url=\"/admin/kanban/boards/:id/members\"\n  data-task-store-url=\"/admin/kanban/tasks\"\n  data-task-show-url=\"/admin/kanban/tasks/:id\"\n  data-task-update-url=\"/admin/kanban/tasks/:id\"\n  data-task-delete-url=\"/admin/kanban/tasks/:id\"\n  data-comment-url=\"/admin/kanban/tasks/:id/comments\"\n  data-checklist-url=\"/admin/kanban/tasks/:id/checklist\"\n  data-checklist-toggle-url=\"/admin/kanban/tasks/:id/checklist/:itemId/toggle\"\n  data-attachment-url=\"/admin/kanban/tasks/:id/attachments\"\n  data-attachment-delete-url=\"/admin/kanban/attachments/:id\"\n  data-reorder-url=\"/admin/kanban/reorder\"\n>\n  <div id=\"kanban-alert\" class=\"mb-4\"></div>\n\n  <div class=\"d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3 mb-4\">\n    <div>\n      <h4 class=\"mb-1\">Operational Kanban</h4>\n      <p class=\"text-body-secondary mb-0\">Track bar work, staff responsibilities, due dates, files, and activity.</p>\n    </div>\n    <div class=\"d-flex gap-2\">\n      <button type=\"button\" id=\"btn-add-board\" class=\"btn btn-label-primary\">Add Board</button>\n      <button type=\"button\" id=\"btn-add-task\" class=\"btn btn-primary\">Add Task</button>\n    </div>\n  </div>\n\n  <div class=\"card mb-4\">\n    <div class=\"card-body\">\n      <div class=\"row g-3\">\n        <div class=\"col-md-3\"><input id=\"kanban-filter-search\" class=\"form-control\" placeholder=\"Search tasks...\" /></div>\n        <div class=\"col-md-2\"><select id=\"kanban-filter-assignee\" class=\"form-select\"><option value=\"\">All assignees</option></select></div>\n        <div class=\"col-md-2\"><select id=\"kanban-filter-status\" class=\"form-select\"><option value=\"\">All statuses</option><option value=\"todo\">To do</option><option value=\"in_progress\">In progress</option><option value=\"review\">Review</option><option value=\"blocked\">Blocked</option><option value=\"done\">Done</option></select></div>\n        <div class=\"col-md-2\"><select id=\"kanban-filter-priority\" class=\"form-select\"><option value=\"\">All priorities</option><option value=\"low\">Low</option><option value=\"normal\">Normal</option><option value=\"high\">High</option><option value=\"urgent\">Urgent</option></select></div>\n        <div class=\"col-md-2\"><select id=\"kanban-filter-due\" class=\"form-select\"><option value=\"\">Any due date</option><option value=\"today\">Due today</option><option value=\"overdue\">Overdue</option></select></div>\n        <div class=\"col-md-1\"><button type=\"button\" id=\"btn-kanban-filter\" class=\"btn btn-label-secondary w-100\">Go</button></div>\n      </div>\n    </div>\n  </div>\n\n  <div class=\"kanban-wrapper\"><div id=\"kanban-board-root\"></div></div>\n\n  <div class=\"offcanvas offcanvas-end\" tabindex=\"-1\" id=\"kanbanTaskCanvas\" style=\"width:min(760px,100vw)\">\n    <div class=\"offcanvas-header\"><h5 id=\"kanbanTaskTitle\">Task</h5><button type=\"button\" class=\"btn-close\" data-bs-dismiss=\"offcanvas\"></button></div>\n    <div class=\"offcanvas-body\">\n      <form id=\"kanban-task-form\" data-no-sdspa data-rn-ajax onsubmit=\"return false;\">\n        <input type=\"hidden\" id=\"kanban-task-id\" />\n        <div class=\"mb-3\"><label class=\"form-label\">Title</label><input id=\"kanban-task-title\" class=\"form-control\" required /></div>\n        <div class=\"mb-3\"><label class=\"form-label\">Description</label><textarea id=\"kanban-task-description\" class=\"form-control\" rows=\"4\"></textarea></div>\n        <div class=\"row g-3 mb-3\">\n          <div class=\"col-md-6\"><label class=\"form-label\">Board</label><select id=\"kanban-task-board\" class=\"form-select\"></select></div>\n          <div class=\"col-md-6\"><label class=\"form-label\">Assignees</label><select id=\"kanban-task-assignees\" class=\"form-select\" multiple></select></div>\n          <div class=\"col-md-4\"><label class=\"form-label\">Status</label><select id=\"kanban-task-status\" class=\"form-select\"><option value=\"todo\">To do</option><option value=\"in_progress\">In progress</option><option value=\"review\">Review</option><option value=\"blocked\">Blocked</option><option value=\"done\">Done</option></select></div>\n          <div class=\"col-md-4\"><label class=\"form-label\">Priority</label><select id=\"kanban-task-priority\" class=\"form-select\"><option value=\"low\">Low</option><option value=\"normal\">Normal</option><option value=\"high\">High</option><option value=\"urgent\">Urgent</option></select></div>\n          <div class=\"col-md-4\"><label class=\"form-label\">Due date</label><input id=\"kanban-task-due\" class=\"form-control\" type=\"datetime-local\" /></div>\n        </div>\n        <div class=\"d-flex gap-2 mb-4\"><button type=\"button\" id=\"btn-save-task\" class=\"btn btn-primary\">Save Task</button><button type=\"button\" id=\"btn-delete-task\" class=\"btn btn-label-danger d-none\">Archive</button></div>\n      </form>\n      <hr />\n      <h6>Checklist</h6><div id=\"kanban-checklist\" class=\"mb-2\"></div><div class=\"input-group mb-4\"><input id=\"kanban-checklist-title\" class=\"form-control\" placeholder=\"Add checklist item\" /><button class=\"btn btn-label-primary\" id=\"btn-add-checklist\" type=\"button\">Add</button></div>\n      <h6>Comments</h6><div id=\"kanban-comments\" class=\"mb-2\"></div><div class=\"input-group mb-4\"><input id=\"kanban-comment-body\" class=\"form-control\" placeholder=\"Write a comment or @mention someone\" /><button class=\"btn btn-label-primary\" id=\"btn-add-comment\" type=\"button\">Comment</button></div>\n      <h6>Attachments</h6><input id=\"kanban-attachment-file\" type=\"file\" class=\"form-control mb-2\" multiple /><button id=\"btn-upload-attachment\" type=\"button\" class=\"btn btn-label-primary mb-3\">Upload Files</button><div id=\"kanban-attachments\"></div>\n      <h6 class=\"mt-4\">Activity</h6><div id=\"kanban-activity\" class=\"small\"></div>\n    </div>\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/jkanban/jkanban.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-kanban.js'))));
_out += "?v=enterprise-dark-responsive-1";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
