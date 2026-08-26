'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "ws-smoke",
  "file": "ws-smoke.rnv",
  "hash": "cfef0af1a47f1d2e24540f0f93bea37cf71f8caf9f278b8778a2fe5db02e0ac1",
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
        "id": 1,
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
_out += "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta\n    name=\"viewport\"\n    content=\"width=device-width, initial-scale=1\"\n  >\n\n  <title>";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title)));
_out += "<!--/rv:t:0-->";
_out += "</title>\n\n  ";
_out += data.importmap(null, data.$sys);
_out += "\n\n  <style>\n    :root {\n      color-scheme: dark;\n      font-family:\n        Inter,\n        system-ui,\n        -apple-system,\n        BlinkMacSystemFont,\n        \"Segoe UI\",\n        sans-serif;\n    }\n\n    * {\n      box-sizing: border-box;\n    }\n\n    body {\n      min-height: 100vh;\n      margin: 0;\n      color: #e9f1f7;\n      background:\n        radial-gradient(\n          circle at 15% 0%,\n          rgba(105, 185, 87, .18),\n          transparent 30rem\n        ),\n        #0b111a;\n    }\n\n    .rn-ws-smoke {\n      width: min(58rem, calc(100% - 2rem));\n      margin: 0 auto;\n      padding: clamp(2rem, 7vw, 5rem) 0;\n    }\n\n    .rn-ws-smoke-card {\n      overflow: hidden;\n      border: 1px solid rgba(145, 168, 191, .22);\n      border-radius: 1.1rem;\n      background: rgba(17, 26, 38, .96);\n      box-shadow: 0 1.5rem 5rem rgba(0, 0, 0, .32);\n    }\n\n    .rn-ws-smoke-header,\n    .rn-ws-smoke-content {\n      padding: clamp(1.25rem, 4vw, 2rem);\n    }\n\n    .rn-ws-smoke-header {\n      border-bottom: 1px solid rgba(145, 168, 191, .16);\n      background: rgba(12, 20, 30, .9);\n    }\n\n    .rn-ws-smoke-kicker {\n      margin: 0 0 .65rem;\n      color: #8bd873;\n      font-size: .78rem;\n      font-weight: 800;\n      letter-spacing: .12em;\n      text-transform: uppercase;\n    }\n\n    h1 {\n      margin: 0;\n      font-size: clamp(1.75rem, 4vw, 3rem);\n    }\n\n    .rn-ws-smoke-lead {\n      max-width: 46rem;\n      margin: .85rem 0 0;\n      color: #aebcca;\n      line-height: 1.7;\n    }\n\n    .rn-ws-smoke-meta {\n      display: grid;\n      grid-template-columns: repeat(3, minmax(0, 1fr));\n      gap: .8rem;\n      margin: 0 0 1.35rem;\n    }\n\n    .rn-ws-smoke-meta div,\n    .rn-ws-smoke-checks li {\n      border: 1px solid rgba(145, 168, 191, .16);\n      border-radius: .8rem;\n      background: #0e1722;\n    }\n\n    .rn-ws-smoke-meta div {\n      min-width: 0;\n      padding: .8rem;\n    }\n\n    dt {\n      color: #7f90a3;\n      font-size: .72rem;\n      font-weight: 800;\n      letter-spacing: .08em;\n      text-transform: uppercase;\n    }\n\n    dd {\n      overflow: hidden;\n      margin: .35rem 0 0;\n      color: #dce8f1;\n      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n      font-size: .8rem;\n      text-overflow: ellipsis;\n      white-space: nowrap;\n    }\n\n    .rn-ws-smoke-checks {\n      display: grid;\n      gap: .65rem;\n      margin: 0;\n      padding: 0;\n      list-style: none;\n    }\n\n    .rn-ws-smoke-checks li {\n      display: grid;\n      grid-template-columns: 1.25rem minmax(0, .72fr) minmax(0, 1.28fr);\n      align-items: center;\n      gap: .75rem;\n      padding: .85rem 1rem;\n    }\n\n    .rn-ws-smoke-indicator {\n      width: .72rem;\n      height: .72rem;\n      border-radius: 50%;\n      background: #68788a;\n      box-shadow: 0 0 0 .25rem rgba(104, 120, 138, .12);\n    }\n\n    [data-status=\"running\"] .rn-ws-smoke-indicator {\n      background: #f0b95d;\n      box-shadow: 0 0 0 .25rem rgba(240, 185, 93, .13);\n    }\n\n    [data-status=\"passed\"] .rn-ws-smoke-indicator {\n      background: #79cf66;\n      box-shadow: 0 0 0 .25rem rgba(121, 207, 102, .14);\n    }\n\n    [data-status=\"failed\"] .rn-ws-smoke-indicator {\n      background: #ef7076;\n      box-shadow: 0 0 0 .25rem rgba(239, 112, 118, .14);\n    }\n\n    .rn-ws-smoke-checks strong {\n      font-size: .9rem;\n    }\n\n    .rn-ws-smoke-checks span:last-child {\n      color: #9dabb9;\n      font-size: .86rem;\n      line-height: 1.45;\n    }\n\n    .rn-ws-smoke-actions {\n      display: flex;\n      flex-wrap: wrap;\n      gap: .7rem;\n      margin-top: 1.25rem;\n    }\n\n    button {\n      border: 1px solid rgba(105, 185, 87, .45);\n      border-radius: .7rem;\n      padding: .72rem 1rem;\n      color: #08110a;\n      background: #84ca69;\n      font: inherit;\n      font-weight: 800;\n      cursor: pointer;\n    }\n\n    button:disabled {\n      cursor: not-allowed;\n      opacity: .45;\n    }\n\n    button:focus-visible {\n      outline: 3px solid rgba(132, 202, 105, .55);\n      outline-offset: 3px;\n    }\n\n    pre {\n      overflow: auto;\n      min-height: 12rem;\n      max-height: 26rem;\n      margin: 1.25rem 0 0;\n      padding: 1rem;\n      border: 1px solid rgba(145, 168, 191, .16);\n      border-radius: .8rem;\n      color: #cbd9e5;\n      background: #081019;\n      font: 400 .78rem/1.65 ui-monospace, SFMono-Regular, Menlo, monospace;\n      white-space: pre-wrap;\n    }\n\n    ";
_out += "@media(max-width: 700px)";
_out += " {\n      .rn-ws-smoke-meta {\n        grid-template-columns: 1fr;\n      }\n\n      .rn-ws-smoke-checks li {\n        grid-template-columns: 1.1rem 1fr;\n      }\n\n      .rn-ws-smoke-checks span:last-child {\n        grid-column: 2;\n      }\n    }\n  </style>\n</head>\n<body>\n  <main class=\"rn-ws-smoke\">\n    <article class=\"rn-ws-smoke-card\">\n      <header class=\"rn-ws-smoke-header\">\n        <p class=\"rn-ws-smoke-kicker\">\n          RawNode · WsRouter · RawSocketClient\n        </p>\n\n        <h1>";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.title)));
_out += "<!--/rv:t:1-->";
_out += "</h1>\n\n        <p class=\"rn-ws-smoke-lead\">\n          This page tests one provider-owned WebSocket connection, one backend\n          WsRouter connection route, one browser command, one server reply\n          event, and one required acknowledgement. It uses no database,\n          controller class, room, frontend route manifest, or application\n          service.\n        </p>\n      </header>\n\n      <div class=\"rn-ws-smoke-content\">\n        <dl class=\"rn-ws-smoke-meta\">\n          <div>\n            <dt>Endpoint</dt>\n            <dd id=\"ws-smoke-endpoint\">—</dd>\n          </div>\n\n          <div>\n            <dt>Namespace</dt>\n            <dd id=\"ws-smoke-namespace\">";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.wsSmoke?.namespace)));
_out += "<!--/rv:t:2-->";
_out += "</dd>\n          </div>\n\n          <div>\n            <dt>Socket ID</dt>\n            <dd id=\"ws-smoke-socket-id\">—</dd>\n          </div>\n        </dl>\n\n        <ol class=\"rn-ws-smoke-checks\" aria-label=\"Communication checks\">\n          <li data-check=\"transport\" data-status=\"waiting\">\n            <span class=\"rn-ws-smoke-indicator\" aria-hidden=\"true\"></span>\n            <strong>WebSocket transport</strong>\n            <span data-check-message>Waiting…</span>\n          </li>\n\n          <li data-check=\"server\" data-status=\"waiting\">\n            <span class=\"rn-ws-smoke-indicator\" aria-hidden=\"true\"></span>\n            <strong>Backend WsRouter push</strong>\n            <span data-check-message>Waiting for smoke:server…</span>\n          </li>\n\n          <li data-check=\"command\" data-status=\"waiting\">\n            <span class=\"rn-ws-smoke-indicator\" aria-hidden=\"true\"></span>\n            <strong>Browser command</strong>\n            <span data-check-message>Waiting to send smoke:echo…</span>\n          </li>\n\n          <li data-check=\"reply\" data-status=\"waiting\">\n            <span class=\"rn-ws-smoke-indicator\" aria-hidden=\"true\"></span>\n            <strong>Backend reply event</strong>\n            <span data-check-message>Waiting for smoke:reply…</span>\n          </li>\n\n          <li data-check=\"ack\" data-status=\"waiting\">\n            <span class=\"rn-ws-smoke-indicator\" aria-hidden=\"true\"></span>\n            <strong>Required acknowledgement</strong>\n            <span data-check-message>Waiting for the WsRouter ACK…</span>\n          </li>\n        </ol>\n\n        <div class=\"rn-ws-smoke-actions\">\n          <button\n            id=\"ws-smoke-run\"\n            type=\"button\"\n            disabled\n          >\n            Run echo again\n          </button>\n        </div>\n\n        <pre\n          id=\"ws-smoke-log\"\n          aria-live=\"polite\"\n        >Booting RawNode WebSocket smoke test…</pre>\n      </div>\n    </article>\n  </main>\n\n  <script\n    type=\"application/json\"\n    id=\"ws-smoke-config\"\n  >";
_out += data.$sys.json(data.wsSmoke);
_out += "</script>\n\n  <script\n    type=\"module\"";
_out += "\n    src=\"";
_out += escape(__rv_u((data.asset('js/ws-smoke.js'))));
_out += "?v=1";
_out += "\"";
_out += "\n  ></script>\n</body>\n</html>\n";
return _out;
}
