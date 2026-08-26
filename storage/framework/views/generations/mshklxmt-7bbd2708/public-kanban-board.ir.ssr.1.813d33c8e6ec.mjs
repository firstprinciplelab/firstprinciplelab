'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "public-kanban-board",
  "file": "public-kanban-board.rnv",
  "hash": "813d33c8e6ec220570d77a5344847abc3699f27a1004872d85f95aa429db3a30",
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
        "id": 4,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 5,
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
_out += "<!doctype html>\n<html lang=\"en\" data-bs-theme=\"dark\">\n<head>\n  <meta charset=\"utf-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n  <title>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.board.title || 'Public Board')));
_out += "<!--/rv:t:0-->";
_out += " · Mama Africa VIP</title>\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/css/core.css'))));
_out += "\"";
_out += " />\n  <link rel=\"stylesheet\"";
_out += " href=\"";
_out += escape(__rv_u((data.asset('vendor/fonts/iconify-icons.css'))));
_out += "\"";
_out += " />\n  <style>\n    body { min-height: 100vh; background: #111318; color: #d9dee7; }\n    .public-board-shell { max-width: 1500px; margin: 0 auto; padding: 2rem 1rem 4rem; }\n    .public-hero { border: 1px solid rgba(255,255,255,.09); border-radius: 1.25rem; padding: 1.5rem; background: radial-gradient(circle at 90% 10%, rgba(115,103,240,.22), transparent 35%), #171a21; }\n    .public-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr)); gap: 1rem; align-items: start; }\n    .public-column { border: 1px solid rgba(255,255,255,.09); border-radius: 1rem; overflow: hidden; background: #171a21; }\n    .public-column-header { padding: 1rem; border-bottom: 1px solid rgba(255,255,255,.09); background: rgba(115,103,240,.08); }\n    .public-column-body { padding: .85rem; min-height: 5rem; }\n    .public-task { padding: 1rem; margin-bottom: .75rem; border: 1px solid rgba(255,255,255,.08); border-radius: .85rem; background: rgba(255,255,255,.035); }\n    .public-task:last-child { margin-bottom: 0; }\n    .public-empty { padding: 1.5rem; text-align: center; color: #8c92a4; }\n  </style>\n</head>\n<body>\n  <main\n    id=\"public-kanban-board\"\n    class=\"public-board-shell\"";
_out += "\n    data-public-url=\"";
_out += "/boards/public/";
_out += escape(__rv_u((data.board?.slug)));
_out += "/data";
_out += "\"";
_out += "\n  >\n    <section class=\"public-hero mb-4\">\n      <div class=\"d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3\">\n        <div>\n          <div class=\"d-flex align-items-center gap-2 mb-2\">\n            <span class=\"avatar avatar-md\"><span class=\"avatar-initial rounded bg-label-success\"><i class=\"icon-base ti tabler-world\"></i></span></span>\n            <div><h3 id=\"public-board-title\" class=\"mb-0\">";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.board.title || 'Public Board')));
_out += "<!--/rv:t:4-->";
_out += "</h3><small class=\"text-body-secondary\">Published by Mama Africa VIP</small></div>\n          </div>\n          <p id=\"public-board-description\" class=\"mb-0 text-body-secondary\">";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.board.description || '')));
_out += "<!--/rv:t:5-->";
_out += "</p>\n        </div>\n        <div class=\"input-group\" style=\"max-width:22rem\"><span class=\"input-group-text\"><i class=\"icon-base ti tabler-search\"></i></span><input id=\"public-board-search\" class=\"form-control\" placeholder=\"Search public tasks...\" /></div>\n      </div>\n    </section>\n    <div id=\"public-board-alert\"></div>\n    <div id=\"public-board-grid\" class=\"public-grid\"><div class=\"public-empty\">Loading board…</div></div>\n  </main>\n\n  <script>\n    (() => {\n      const page = document.getElementById('public-kanban-board');\n      const grid = document.getElementById('public-board-grid');\n      const esc = (value) => String(value ?? '').replace(/[&<>\"']/g, (character) => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#039;'}[character]));\n      let data = null;\n      const render = (needle = '') => {\n        if (!data) return;\n        const query = String(needle || '').trim().toLowerCase();\n        const tasks = (data.tasks || []).filter((task) => !query || `${task.title} ${task.description || ''}`.toLowerCase().includes(query));\n        const byColumn = new Map();\n        for (const task of tasks) { const key = String(task.column_id || ''); if (!byColumn.has(key)) byColumn.set(key, []); byColumn.get(key).push(task); }\n        grid.innerHTML = (data.columns || []).map((column) => `<section class=\"public-column\"><header class=\"public-column-header d-flex justify-content-between\"><h6 class=\"mb-0\">${esc(column.title)}</h6><span class=\"badge bg-label-${esc(column.color || 'secondary')}\">${(byColumn.get(String(column.id)) || []).length}</span></header><div class=\"public-column-body\">${(byColumn.get(String(column.id)) || []).map((task) => `<article class=\"public-task\"><div class=\"d-flex justify-content-between gap-2 mb-2\"><span class=\"badge bg-label-${task.status === 'done' ? 'success' : task.status === 'blocked' ? 'danger' : 'primary'}\">${esc(String(task.status || 'todo').replaceAll('_',' '))}</span><span class=\"badge bg-label-${task.priority === 'urgent' ? 'danger' : task.priority === 'high' ? 'warning' : 'secondary'}\">${esc(task.priority || 'normal')}</span></div><h6>${esc(task.title)}</h6>${task.description ? `<p class=\"small text-body-secondary mb-2\">${esc(task.description)}</p>` : ''}${task.due_date ? `<small class=\"text-body-secondary\"><i class=\"icon-base ti tabler-calendar-event me-1\"></i>${esc(new Date(task.due_date).toLocaleString())}</small>` : ''}</article>`).join('') || '<div class=\"public-empty\">No public tasks.</div>'}</div></section>`).join('') || '<div class=\"public-empty\">No public workflow columns.</div>';\n      };\n      const load = async () => {\n        try {\n          const response = await fetch(page.dataset.publicUrl, { headers: { Accept: 'application/json' } });\n          const result = await response.json();\n          if (!response.ok || result.ok === false) throw new Error(result.message || 'Could not load board.');\n          data = result;\n          document.getElementById('public-board-title').textContent = result.board?.title || 'Public Board';\n          document.getElementById('public-board-description').textContent = result.board?.description || '';\n          render();\n        } catch (error) {\n          document.getElementById('public-board-alert').innerHTML = `<div class=\"alert alert-danger\">${esc(error.message)}</div>`;\n          grid.innerHTML = '';\n        }\n      };\n      document.getElementById('public-board-search').addEventListener('input', (event) => render(event.target.value));\n      load();\n    })();\n  </script>\n</body>\n</html>\n";
return _out;
}
