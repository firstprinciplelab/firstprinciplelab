'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "public-calendar",
  "file": "public-calendar.rnv",
  "hash": "94ad728102e2ec681225d5665306dc440ba9443fbeeb94d054bfeb601778073b",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [],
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
        "id": 3,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 4,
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
_out += "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"utf-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n  <title>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.publicCalendar.name || 'Public Calendar')));
_out += "<!--/rv:t:0-->";
_out += " | Mama Africa VIP</title>\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/core.css'))));
_out += "\"";
_out += " />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/libs/fullcalendar/fullcalendar.css'))));
_out += "\"";
_out += " />\n  <style>\n    body { min-height: 100vh; background: #141414; color: #f7f7f7; }\n    .public-calendar-shell { max-width: 1200px; margin: 0 auto; padding: 2rem 1rem; }\n    .public-calendar-card { background: #202020; border: 1px solid rgba(255,255,255,.1); border-radius: 1rem; padding: 1.25rem; }\n  </style>\n</head>\n<body>\n  <main class=\"public-calendar-shell\">\n    <header class=\"mb-4\">\n      <div class=\"text-uppercase text-warning small fw-semibold\">Mama Africa VIP</div>\n      <h1 class=\"h3 mb-1\">";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.publicCalendar.name || 'Public Calendar')));
_out += "<!--/rv:t:3-->";
_out += "</h1>\n      <p class=\"text-secondary mb-0\">";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.publicCalendar.description || 'Public events and schedules.')));
_out += "<!--/rv:t:4-->";
_out += "</p>\n    </header>\n    <section class=\"public-calendar-card\">\n      <div id=\"public-calendar\"></div>\n    </section>\n  </main>\n  <script";
_out += " src=\"";
_out += escape(__rv_u((data.asset('vendor/libs/fullcalendar/fullcalendar.js'))));
_out += "\"";
_out += "></script>\n  <script>\n    (() => {\n      const events = ";
_out += data.$sys.json(data.publicCalendarEvents || []);
_out += ";\n      const Calendar = window.Calendar || window.FullCalendar?.Calendar;\n      if (!Calendar) return;\n      const calendar = new Calendar(document.getElementById('public-calendar'), {\n        initialView: 'dayGridMonth',\n        events,\n        navLinks: true,\n        dayMaxEvents: true,\n        headerToolbar: { start: 'prev,next today', center: 'title', end: 'dayGridMonth,timeGridWeek,listMonth' },\n      });\n      calendar.render();\n    })();\n  </script>\n</body>\n</html>\n";
return _out;
}
