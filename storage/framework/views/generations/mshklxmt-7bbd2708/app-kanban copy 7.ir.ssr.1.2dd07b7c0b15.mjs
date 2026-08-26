'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-kanban copy 7",
  "file": "app-kanban copy 7.rnv",
  "hash": "2dd07b7c0b15d6e80dfd375f182c3233ccc16d13ae19add2cee4e071dcb65c9a",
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
_out += "\n\n";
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
_out += "?v=enterprise-1";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
