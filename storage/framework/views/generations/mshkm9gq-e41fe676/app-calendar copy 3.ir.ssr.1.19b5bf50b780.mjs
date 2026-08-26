'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "app-calendar copy 3",
  "file": "app-calendar copy 3.rnv",
  "hash": "19b5bf50b780b4ed1bf0e73e8ca9a5a1937378bb4728f982c878a924acfc24d3",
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
_out += "\n <!-- Vendors CSS -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/perfect-scrollbar/perfect-scrollbar.css'))));
_out += "\"";
_out += " data-rn-head />\n    <!-- endbuild -->\n\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/fullcalendar/fullcalendar.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/quill/editor.css'))));
_out += "\"";
_out += " data-rn-head />\n    <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/form-validation.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagestyle', _out.length);
_out += "\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/pages/app-calendar.css'))));
_out += "\"";
_out += " data-rn-head />\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<div class=\"card app-calendar-wrapper\">\n                <div class=\"row g-0\">\n                  <!-- Calendar Sidebar -->\n                  <div class=\"col app-calendar-sidebar border-end\" id=\"app-calendar-sidebar\">\n                    <div class=\"border-bottom p-6 my-sm-0 mb-4\">\n                      <button\n                        class=\"btn btn-primary btn-toggle-sidebar w-100\"\n                        data-bs-toggle=\"offcanvas\"\n                        data-bs-target=\"#addEventSidebar\"\n                        aria-controls=\"addEventSidebar\">\n                        <i class=\"icon-base ti tabler-plus icon-16px me-2\"></i>\n                        <span class=\"align-middle\">Add Event</span>\n                      </button>\n                    </div>\n                    <div class=\"px-3 pt-2\">\n                      <!-- inline calendar (flatpicker) -->\n                      <div class=\"inline-calendar\"></div>\n                    </div>\n                    <hr class=\"mb-6 mx-n4 mt-3\" />\n                    <div class=\"px-6 pb-2\">\n                      <!-- Filter -->\n                      <div>\n                        <h5>Event Filters</h5>\n                      </div>\n\n                      <div class=\"form-check form-check-secondary mb-5 ms-2\">\n                        <input\n                          class=\"form-check-input select-all\"\n                          type=\"checkbox\"\n                          id=\"selectAll\"\n                          data-value=\"all\"\n                          checked />\n                        <label class=\"form-check-label\" for=\"selectAll\">View All</label>\n                      </div>\n\n                      <div class=\"app-calendar-events-filter text-heading\">\n                        <div class=\"form-check form-check-danger mb-5 ms-2\">\n                          <input\n                            class=\"form-check-input input-filter\"\n                            type=\"checkbox\"\n                            id=\"select-personal\"\n                            data-value=\"personal\"\n                            checked />\n                          <label class=\"form-check-label\" for=\"select-personal\">Personal</label>\n                        </div>\n                        <div class=\"form-check mb-5 ms-2\">\n                          <input\n                            class=\"form-check-input input-filter\"\n                            type=\"checkbox\"\n                            id=\"select-business\"\n                            data-value=\"business\"\n                            checked />\n                          <label class=\"form-check-label\" for=\"select-business\">Business</label>\n                        </div>\n                        <div class=\"form-check form-check-warning mb-5 ms-2\">\n                          <input\n                            class=\"form-check-input input-filter\"\n                            type=\"checkbox\"\n                            id=\"select-family\"\n                            data-value=\"family\"\n                            checked />\n                          <label class=\"form-check-label\" for=\"select-family\">Family</label>\n                        </div>\n                        <div class=\"form-check form-check-success mb-5 ms-2\">\n                          <input\n                            class=\"form-check-input input-filter\"\n                            type=\"checkbox\"\n                            id=\"select-holiday\"\n                            data-value=\"holiday\"\n                            checked />\n                          <label class=\"form-check-label\" for=\"select-holiday\">Holiday</label>\n                        </div>\n                        <div class=\"form-check form-check-info ms-2\">\n                          <input\n                            class=\"form-check-input input-filter\"\n                            type=\"checkbox\"\n                            id=\"select-etc\"\n                            data-value=\"etc\"\n                            checked />\n                          <label class=\"form-check-label\" for=\"select-etc\">ETC</label>\n                        </div>\n                      </div>\n                    </div>\n                  </div>\n                  <!-- /Calendar Sidebar -->\n\n                  <!-- Calendar & Modal -->\n                  <div class=\"col app-calendar-content\">\n                    <div class=\"card shadow-none border-0\">\n                      <div class=\"card-body pb-0\">\n                        <!-- FullCalendar -->\n                        <div id=\"calendar\"></div>\n                      </div>\n                    </div>\n                    <div class=\"app-overlay\"></div>\n                    <!-- FullCalendar Offcanvas -->\n                    <div\n                      class=\"offcanvas offcanvas-end event-sidebar\"\n                      tabindex=\"-1\"\n                      id=\"addEventSidebar\"\n                      aria-labelledby=\"addEventSidebarLabel\">\n                      <div class=\"offcanvas-header border-bottom\">\n                        <h5 class=\"offcanvas-title\" id=\"addEventSidebarLabel\">Add Event</h5>\n                        <button\n                          type=\"button\"\n                          class=\"btn-close text-reset\"\n                          data-bs-dismiss=\"offcanvas\"\n                          aria-label=\"Close\"></button>\n                      </div>\n                      <div class=\"offcanvas-body\">\n                        <form class=\"event-form pt-0\" id=\"eventForm\" onsubmit=\"return false\">\n                          <div class=\"mb-5 form-control-validation\">\n                            <label class=\"form-label\" for=\"eventTitle\">Title</label>\n                            <input\n                              type=\"text\"\n                              class=\"form-control\"\n                              id=\"eventTitle\"\n                              name=\"eventTitle\"\n                              placeholder=\"Event Title\" />\n                          </div>\n                          <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"eventLabel\">Label</label>\n                            <select class=\"select2 select-event-label form-select\" id=\"eventLabel\" name=\"eventLabel\">\n                              <option data-label=\"primary\" value=\"Business\" selected>Business</option>\n                              <option data-label=\"danger\" value=\"Personal\">Personal</option>\n                              <option data-label=\"warning\" value=\"Family\">Family</option>\n                              <option data-label=\"success\" value=\"Holiday\">Holiday</option>\n                              <option data-label=\"info\" value=\"ETC\">ETC</option>\n                            </select>\n                          </div>\n                          <div class=\"mb-5 form-control-validation\">\n                            <label class=\"form-label\" for=\"eventStartDate\">Start Date</label>\n                            <input\n                              type=\"text\"\n                              class=\"form-control\"\n                              id=\"eventStartDate\"\n                              name=\"eventStartDate\"\n                              placeholder=\"Start Date\" />\n                          </div>\n                          <div class=\"mb-5 form-control-validation\">\n                            <label class=\"form-label\" for=\"eventEndDate\">End Date</label>\n                            <input\n                              type=\"text\"\n                              class=\"form-control\"\n                              id=\"eventEndDate\"\n                              name=\"eventEndDate\"\n                              placeholder=\"End Date\" />\n                          </div>\n                          <div class=\"mb-5\">\n                            <div class=\"form-check form-switch\">\n                              <input type=\"checkbox\" class=\"form-check-input allDay-switch\" id=\"allDaySwitch\" />\n                              <label class=\"form-check-label\" for=\"allDaySwitch\">All Day</label>\n                            </div>\n                          </div>\n                          <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"eventURL\">Event URL</label>\n                            <input\n                              type=\"url\"\n                              class=\"form-control\"\n                              id=\"eventURL\"\n                              name=\"eventURL\"\n                              placeholder=\"https://www.google.com\" />\n                          </div>\n                          <div class=\"mb-4 select2-primary\">\n                            <label class=\"form-label\" for=\"eventGuests\">Add Guests</label>\n                            <select\n                              class=\"select2 select-event-guests form-select\"\n                              id=\"eventGuests\"\n                              name=\"eventGuests\"\n                              multiple>\n                              <option data-avatar=\"1.png\" value=\"Jane Foster\">Jane Foster</option>\n                              <option data-avatar=\"3.png\" value=\"Donna Frank\">Donna Frank</option>\n                              <option data-avatar=\"5.png\" value=\"Gabrielle Robertson\">Gabrielle Robertson</option>\n                              <option data-avatar=\"7.png\" value=\"Lori Spears\">Lori Spears</option>\n                              <option data-avatar=\"9.png\" value=\"Sandy Vega\">Sandy Vega</option>\n                              <option data-avatar=\"11.png\" value=\"Cheryl May\">Cheryl May</option>\n                            </select>\n                          </div>\n                          <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"eventLocation\">Location</label>\n                            <input\n                              type=\"text\"\n                              class=\"form-control\"\n                              id=\"eventLocation\"\n                              name=\"eventLocation\"\n                              placeholder=\"Enter Location\" />\n                          </div>\n                          <div class=\"mb-5\">\n                            <label class=\"form-label\" for=\"eventDescription\">Description</label>\n                            <textarea class=\"form-control\" name=\"eventDescription\" id=\"eventDescription\"></textarea>\n                          </div>\n                          <div class=\"d-flex justify-content-sm-between justify-content-start mt-6 gap-2\">\n                            <div class=\"d-flex\">\n                              <button type=\"submit\" id=\"addEventBtn\" class=\"btn btn-primary btn-add-event me-4\">\n                                Add\n                              </button>\n                              <button\n                                type=\"reset\"\n                                class=\"btn btn-label-secondary btn-cancel me-sm-0 me-1\"\n                                data-bs-dismiss=\"offcanvas\">\n                                Cancel\n                              </button>\n                            </div>\n                            <button class=\"btn btn-label-danger btn-delete-event d-none\">Delete</button>\n                          </div>\n                        </form>\n                      </div>\n                    </div>\n                  </div>\n                  <!-- /Calendar & Modal -->\n                </div>\n              </div>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('vendorscript', _out.length);
_out += "\n<!-- Vendors JS -->\n  <!-- Vendors JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/fullcalendar/fullcalendar.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/popular.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/bootstrap5.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/@form-validation/auto-focus.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/select2/select2.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/moment/moment.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/flatpickr/flatpickr.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('pagescript', _out.length);
_out += "\n  <!-- Page JS -->\n  <!-- Page JS -->\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-calendar-events.js'))));
_out += "\"";
_out += " data-rn-page-script></script>\n    <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('js/app-calendar.js'))));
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
