'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "live.counter-current",
  "file": "live/counter-current.rnv",
  "hash": "cab48fd4420fc2af1d7606431f832cb4800b2a81221612c07abb3f3f7f58c3f6",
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
        "id": 2,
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
_out += "<div\n  class=\"rn-card\"\n  tabindex=\"0\"\n  rn:keydown.enter=\"increment\"\n  rn:keydown.arrowup=\"increment\"\n  rn:keydown.arrowdown=\"decrement\"\n  rn:keydown.escape=\"reset\"\n>\n  <style>\n    /* ---------------------------------------------\n       Theme variables (override anywhere)\n    --------------------------------------------- */\n    .rn-card {\n      --card-bg: #ffffff;\n      --card-fg: #111111;\n      --muted-fg: #6b7280;\n\n      --danger-bg: linear-gradient(135deg, #ff4d4d, #d93636);\n      --success-bg: linear-gradient(135deg, #34d399, #059669);\n      --secondary-bg: #e5e7eb;\n\n      --radius: 14px;\n      --shadow: 0 10px 25px rgba(0, 0, 0, 0.08);\n      --transition-fast: 0.15s ease;\n    }\n\n    /* ---------------------------------------------\n       Card layout\n    --------------------------------------------- */\n    .rn-card {\n      max-width: 320px;\n      padding: 1.5rem;\n      border-radius: var(--radius);\n      background: var(--card-bg);\n      color: var(--card-fg);\n      box-shadow: var(--shadow);\n      font-family: system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif;\n      text-align: center;\n      outline: none;\n    }\n\n    .rn-card:focus-visible {\n      box-shadow:\n        var(--shadow),\n        0 0 0 3px rgba(59, 130, 246, 0.4);\n    }\n\n    /* ---------------------------------------------\n       Counter display\n    --------------------------------------------- */\n    .rn-title {\n      font-size: 0.95rem;\n      font-weight: 600;\n      color: var(--muted-fg);\n      margin-bottom: 0.25rem;\n    }\n\n    .rn-value {\n      font-size: 3rem;\n      font-weight: 700;\n      line-height: 1;\n      margin-bottom: 1.25rem;\n      transition: transform 0.2s ease, opacity 0.2s ease;\n    }\n\n    /* Live re-render animation hook */\n    .rn-value[data-changed=\"true\"] {\n      transform: scale(1.08);\n      opacity: 0.85;\n    }\n\n    /* ---------------------------------------------\n       Actions\n    --------------------------------------------- */\n    .rn-actions {\n      display: flex;\n      gap: 0.75rem;\n    }\n\n    .rn-btn {\n      flex: 1;\n      padding: 0.65rem 0.75rem;\n      border-radius: 10px;\n      border: none;\n      cursor: pointer;\n      font-size: 0.95rem;\n      font-weight: 600;\n      color: #fff;\n      transition:\n        transform var(--transition-fast),\n        box-shadow var(--transition-fast),\n        opacity var(--transition-fast);\n    }\n\n    .rn-btn:hover {\n      opacity: 0.95;\n      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.12);\n    }\n\n    .rn-btn:active {\n      transform: translateY(1px);\n    }\n\n    .rn-btn-danger {\n      background: var(--danger-bg);\n    }\n\n    .rn-btn-success {\n      background: var(--success-bg);\n    }\n\n    .rn-btn-secondary {\n      background: var(--secondary-bg);\n      color: #111;\n    }\n  </style>\n\n  <!-- Slot: header -->\n  <div class=\"rn-title\">\n    ";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title || 'Counter')));
_out += "<!--/rv:t:0-->";
_out += "\n  </div>\n\n  <!-- Animated value -->\n  <div\n    class=\"rn-value\"";
_out += "\n    data-changed=\"";
_out += escape(__rv_u((data.__changed)));
_out += "\"";
_out += "\n  >\n    ";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.count)));
_out += "<!--/rv:t:2-->";
_out += "\n  </div>\n\n  <!-- Slot: actions -->\n  <div class=\"rn-actions\">\n    <button class=\"rn-btn rn-btn-danger\" rn:click=\"decrement\">−</button>\n    <button class=\"rn-btn rn-btn-success\" rn:click=\"increment\">+</button>\n    <button class=\"rn-btn rn-btn-secondary\" rn:click=\"reset\">Reset</button>\n  </div>\n</div>\n";
return _out;
}
