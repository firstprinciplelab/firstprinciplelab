'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "app-calendar-original",
  "file": "app-calendar-original.rnv",
  "hash": "f70513a07c91fa6873672ba55312a86a94f9121173fa481ba6793897d5be72ae",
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
_out += "\nCalendar\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorstyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/fullcalendar/fullcalendar.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/editor.css'))));
_out += "\"";
_out += " data-rn-head />\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n<link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/app-calendar.css'))));
_out += "\"";
_out += " data-rn-head />\n<style>\n  .mav-calendar-alert:empty { display: none; }\n  .app-calendar-wrapper .fc-event { cursor: pointer; }\n  .calendar-event-meta { font-size: .8125rem; color: var(--bs-secondary-color); }\n</style>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div\n  class=\"card app-calendar-wrapper\"\n  id=\"calendar-page\"\n  data-events-url=\"/admin/calendar/events\"\n  data-store-url=\"/admin/calendar/events\"\n  data-show-url=\"/admin/calendar/events/:id\"\n  data-update-url=\"/admin/calendar/events/:id\"\n  data-delete-url=\"/admin/calendar/events/:id\"\n>\n  <div id=\"calendar-alert\" class=\"mav-calendar-alert p-4 pb-0\"></div>\n\n  <div class=\"row g-0\">\n    <!-- Calendar Sidebar -->\n    <div class=\"col app-calendar-sidebar border-end\" id=\"app-calendar-sidebar\">\n      <div class=\"border-bottom p-6 my-sm-0 mb-4\">\n        <button\n          type=\"button\"\n          class=\"btn btn-primary btn-toggle-sidebar w-100\"\n          data-calendar-add\n          data-bs-toggle=\"offcanvas\"\n          data-bs-target=\"#addEventSidebar\"\n          aria-controls=\"addEventSidebar\"\n        >\n          <i class=\"icon-base ti tabler-plus icon-16px me-2\"></i>\n          <span class=\"align-middle\">Add Event</span>\n        </button>\n      </div>\n\n      <div class=\"px-3 pt-2\">\n        <div class=\"inline-calendar\"></div>\n      </div>\n\n      <hr class=\"mb-6 mx-n4 mt-3\" />\n\n      <div class=\"px-6 pb-2\">\n        <div>\n          <h5>Event Filters</h5>\n          <p class=\"small text-body-secondary mb-4\">Filter shifts, bookings, meetings, and reminders.</p>\n        </div>\n\n        <div class=\"form-check form-check-secondary mb-5 ms-2\">\n          <input class=\"form-check-input select-all\" type=\"checkbox\" id=\"selectAll\" data-value=\"all\" checked />\n          <label class=\"form-check-label\" for=\"selectAll\">View All</label>\n        </div>\n\n        <div class=\"app-calendar-events-filter text-heading\">\n          <div class=\"form-check mb-5 ms-2\">\n            <input class=\"form-check-input input-filter\" type=\"checkbox\" id=\"select-business\" data-value=\"business\" checked />\n            <label class=\"form-check-label\" for=\"select-business\">Business</label>\n          </div>\n          <div class=\"form-check form-check-danger mb-5 ms-2\">\n            <input class=\"form-check-input input-filter\" type=\"checkbox\" id=\"select-personal\" data-value=\"personal\" checked />\n            <label class=\"form-check-label\" for=\"select-personal\">Personal</label>\n          </div>\n          <div class=\"form-check form-check-warning mb-5 ms-2\">\n            <input class=\"form-check-input input-filter\" type=\"checkbox\" id=\"select-family\" data-value=\"family\" checked />\n            <label class=\"form-check-label\" for=\"select-family\">Family</label>\n          </div>\n          <div class=\"form-check form-check-success mb-5 ms-2\">\n            <input class=\"form-check-input input-filter\" type=\"checkbox\" id=\"select-holiday\" data-value=\"holiday\" checked />\n            <label class=\"form-check-label\" for=\"select-holiday\">Holiday</label>\n          </div>\n          <div class=\"form-check form-check-info ms-2\">\n            <input class=\"form-check-input input-filter\" type=\"checkbox\" id=\"select-etc\" data-value=\"etc\" checked />\n            <label class=\"form-check-label\" for=\"select-etc\">ETC</label>\n          </div>\n        </div>\n      </div>\n    </div>\n    <!-- /Calendar Sidebar -->\n\n    <!-- Calendar & Modal -->\n    <div class=\"col app-calendar-content\">\n      <div class=\"card shadow-none border-0\">\n        <div class=\"card-body pb-0\">\n          <div id=\"calendar\"></div>\n        </div>\n      </div>\n\n      <div class=\"app-overlay\"></div>\n\n      <div\n        class=\"offcanvas offcanvas-end event-sidebar\"\n        tabindex=\"-1\"\n        id=\"addEventSidebar\"\n        aria-labelledby=\"addEventSidebarLabel\"\n      >\n        <div class=\"offcanvas-header border-bottom\">\n          <div>\n            <h5 class=\"offcanvas-title\" id=\"addEventSidebarLabel\">Add Event</h5>\n            <div class=\"calendar-event-meta\" id=\"calendar-event-mode-text\">Create a schedule item.</div>\n          </div>\n          <button type=\"button\" class=\"btn-close text-reset\" data-bs-dismiss=\"offcanvas\" aria-label=\"Close\"></button>\n        </div>\n\n        <div class=\"offcanvas-body\">\n          <div id=\"calendar-form-alert\" class=\"mav-calendar-alert mb-4\"></div>\n\n          <form\n            class=\"event-form pt-0\"\n            id=\"eventForm\"\n            action=\"/admin/calendar/events\"\n            method=\"POST\"\n            novalidate\n            onsubmit=\"return false;\"\n            data-no-sdspa\n            data-rn-ajax\n          >\n            <input type=\"hidden\" id=\"eventId\" name=\"id\" value=\"\" />\n\n            <div class=\"mb-5 form-control-validation\">\n              <label class=\"form-label\" for=\"eventTitle\">Title</label>\n              <input type=\"text\" class=\"form-control\" id=\"eventTitle\" name=\"eventTitle\" placeholder=\"Event Title\" />\n            </div>\n\n            <div class=\"mb-5\">\n              <label class=\"form-label\" for=\"eventLabel\">Label</label>\n              <select class=\"select2 select-event-label form-select\" id=\"eventLabel\" name=\"eventLabel\">\n                <option data-label=\"primary\" value=\"Business\" selected>Business</option>\n                <option data-label=\"danger\" value=\"Personal\">Personal</option>\n                <option data-label=\"warning\" value=\"Family\">Family</option>\n                <option data-label=\"success\" value=\"Holiday\">Holiday</option>\n                <option data-label=\"info\" value=\"ETC\">ETC</option>\n              </select>\n            </div>\n\n            <div class=\"mb-5 form-control-validation\">\n              <label class=\"form-label\" for=\"eventStartDate\">Start Date</label>\n              <input type=\"text\" class=\"form-control\" id=\"eventStartDate\" name=\"eventStartDate\" placeholder=\"Start Date\" />\n            </div>\n\n            <div class=\"mb-5 form-control-validation\">\n              <label class=\"form-label\" for=\"eventEndDate\">End Date</label>\n              <input type=\"text\" class=\"form-control\" id=\"eventEndDate\" name=\"eventEndDate\" placeholder=\"End Date\" />\n            </div>\n\n            <div class=\"mb-5\">\n              <div class=\"form-check form-switch\">\n                <input type=\"checkbox\" class=\"form-check-input allDay-switch\" id=\"allDaySwitch\" name=\"allDay\" value=\"1\" />\n                <label class=\"form-check-label\" for=\"allDaySwitch\">All Day</label>\n              </div>\n            </div>\n\n            <div class=\"mb-5\">\n              <label class=\"form-label\" for=\"eventURL\">Event URL</label>\n              <input type=\"url\" class=\"form-control\" id=\"eventURL\" name=\"eventURL\" placeholder=\"https://example.com\" />\n            </div>\n\n            <div class=\"mb-4 select2-primary\">\n              <label class=\"form-label\" for=\"eventGuests\">Add Guests</label>\n              <select class=\"select2 select-event-guests form-select\" id=\"eventGuests\" name=\"eventGuests\" multiple>\n                <option data-avatar=\"1.png\" value=\"Jane Foster\">Jane Foster</option>\n                <option data-avatar=\"3.png\" value=\"Donna Frank\">Donna Frank</option>\n                <option data-avatar=\"5.png\" value=\"Gabrielle Robertson\">Gabrielle Robertson</option>\n                <option data-avatar=\"7.png\" value=\"Lori Spears\">Lori Spears</option>\n                <option data-avatar=\"9.png\" value=\"Sandy Vega\">Sandy Vega</option>\n                <option data-avatar=\"11.png\" value=\"Cheryl May\">Cheryl May</option>\n              </select>\n            </div>\n\n            <div class=\"mb-5\">\n              <label class=\"form-label\" for=\"eventLocation\">Location</label>\n              <input type=\"text\" class=\"form-control\" id=\"eventLocation\" name=\"eventLocation\" placeholder=\"Mama Africa VIP / Table / Bar / Kitchen\" />\n            </div>\n\n            <div class=\"mb-5\">\n              <label class=\"form-label\" for=\"eventDescription\">Description</label>\n              <textarea class=\"form-control\" name=\"eventDescription\" id=\"eventDescription\" rows=\"3\"></textarea>\n            </div>\n\n            <div class=\"d-flex justify-content-sm-between justify-content-start mt-6 gap-2\">\n              <div class=\"d-flex\">\n                <button type=\"button\" id=\"addEventBtn\" class=\"btn btn-primary btn-add-event me-4\">Add</button>\n                <button type=\"button\" class=\"btn btn-label-secondary btn-cancel me-sm-0 me-1\" data-bs-dismiss=\"offcanvas\">Cancel</button>\n              </div>\n              <button type=\"button\" class=\"btn btn-label-danger btn-delete-event d-none\">Delete</button>\n            </div>\n          </form>\n        </div>\n      </div>\n    </div>\n    <!-- /Calendar & Modal -->\n  </div>\n</div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/fullcalendar/fullcalendar.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/popular.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/auto-focus.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n<script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-calendar.js'))));
_out += "?v=rawnode-calendar-1";
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
