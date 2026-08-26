'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "websocket.demo",
  "file": "websocket/demo.rnv",
  "hash": "08d0424230192ec444b3fc6e58de7c9a3cbe73635e88ef24a987c700bc80c718",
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
      },
      {
        "id": 5,
        "kind": "t",
        "mode": "esc",
        "ctx": 0
      },
      {
        "id": 6,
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
data.$sys.setExtends('layouts.app');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\n";
_out += "<!--rv:t:0-->";
_out += escape(__rv_u((data.title)));
_out += "<!--/rv:t:0-->";
_out += "\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<main\n  class=\"container py-5\"\n  data-ws-demo\n  aria-labelledby=\"ws-demo-title\"\n>\n  <header class=\"mb-4\">\n    <p class=\"text-muted mb-2\">\n      RawNode Unified · WebSocket · Protocol Routes\n    </p>\n\n    <h1 id=\"ws-demo-title\">\n      ";
_out += "<!--rv:t:1-->";
_out += escape(__rv_u((data.title)));
_out += "<!--/rv:t:1-->";
_out += "\n    </h1>\n\n    <p>\n      This page connects to\n      <code>";
_out += "<!--rv:t:2-->";
_out += escape(__rv_u((data.wsDemo?.path)));
_out += "<!--/rv:t:2-->";
_out += "</code>\n      using the\n      <code>";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.wsDemo?.namespace)));
_out += "<!--/rv:t:3-->";
_out += "</code>\n      namespace.\n    </p>\n  </header>\n\n  <section\n    class=\"card mb-4\"\n    aria-labelledby=\"ws-connection-title\"\n  >\n    <div class=\"card-body\">\n      <h2 id=\"ws-connection-title\" class=\"h5\">\n        Connection\n      </h2>\n\n      <dl class=\"row mb-0\">\n        <dt class=\"col-sm-3\">\n          Status\n        </dt>\n\n        <dd class=\"col-sm-9\">\n          <strong\n            id=\"ws-demo-status\"\n            data-state=\"connecting\"\n            aria-live=\"polite\"\n          >\n            Connecting…\n          </strong>\n        </dd>\n\n        <dt class=\"col-sm-3\">\n          Endpoint\n        </dt>\n\n        <dd class=\"col-sm-9\">\n          <code>";
_out += "<!--rv:t:4-->";
_out += escape(__rv_u((data.wsDemo?.path)));
_out += "<!--/rv:t:4-->";
_out += "</code>\n        </dd>\n\n        <dt class=\"col-sm-3\">\n          Namespace\n        </dt>\n\n        <dd class=\"col-sm-9\">\n          <code>";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.wsDemo?.namespace)));
_out += "<!--/rv:t:5-->";
_out += "</code>\n        </dd>\n\n        <dt class=\"col-sm-3\">\n          User\n        </dt>\n\n        <dd class=\"col-sm-9\">\n          <code>";
_out += "<!--rv:t:6-->";
_out += escape(__rv_u((data.wsDemo?.userId)));
_out += "<!--/rv:t:6-->";
_out += "</code>\n        </dd>\n      </dl>\n    </div>\n  </section>\n\n  <section\n    class=\"card mb-4\"\n    aria-labelledby=\"ws-message-title\"\n  >\n    <div class=\"card-body\">\n      <h2\n        id=\"ws-message-title\"\n        class=\"h5\"\n      >\n        Send a message\n      </h2>\n\n      <form id=\"ws-demo-form\">\n        <div class=\"mb-3\">\n          <label\n            for=\"ws-demo-room\"\n            class=\"form-label\"\n          >\n            Room\n          </label>\n\n          <input\n            id=\"ws-demo-room\"\n            class=\"form-control\"\n            name=\"room\"\n            type=\"text\"";
_out += "\n            value=\"";
_out += escape(__rv_u((data.wsDemo?.room)));
_out += "\"";
_out += "\n            maxlength=\"128\"\n            autocomplete=\"off\"\n            required\n          >\n        </div>\n\n        <div class=\"mb-3\">\n          <label\n            for=\"ws-demo-message\"\n            class=\"form-label\"\n          >\n            Message\n          </label>\n\n          <input\n            id=\"ws-demo-message\"\n            class=\"form-control\"\n            name=\"message\"\n            type=\"text\"\n            maxlength=\"5000\"\n            autocomplete=\"off\"\n            placeholder=\"Write a message…\"\n            required\n          >\n        </div>\n\n        <button\n          id=\"ws-demo-submit\"\n          class=\"btn btn-primary\"\n          type=\"submit\"\n        >\n          Send message\n        </button>\n      </form>\n    </div>\n  </section>\n\n  <section\n    class=\"card mb-4\"\n    aria-labelledby=\"ws-messages-title\"\n  >\n    <div class=\"card-body\">\n      <h2\n        id=\"ws-messages-title\"\n        class=\"h5\"\n      >\n        Messages\n      </h2>\n\n      <ul\n        id=\"ws-demo-messages\"\n        class=\"list-group\"\n        aria-live=\"polite\"\n      ></ul>\n    </div>\n  </section>\n\n  <section\n    class=\"card\"\n    aria-labelledby=\"ws-log-title\"\n  >\n    <div class=\"card-body\">\n      <h2\n        id=\"ws-log-title\"\n        class=\"h5\"\n      >\n        Event log\n      </h2>\n\n      <pre\n        id=\"ws-demo-log\"\n        class=\"mb-0\"\n        aria-live=\"polite\"\n      ></pre>\n    </div>\n  </section>\n</main>\n\n<!--\n  The WebSocketDemoController supplied wsDemo to this view.\n\n  @json(wsDemo) serializes that object for the browser client.\n-->\n<script\n  type=\"application/json\"\n  id=\"ws-demo-config\"\n>";
_out += data.$sys.json(data.wsDemo);
_out += "</script>\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startPush('scripts', _out.length, "push");
_out += "\n<script\n  type=\"module\"";
_out += "\n  src=\"";
_out += escape(__rv_u((data.asset('js/browser-client.js'))));
_out += "\"";
_out += "\n></script>\n";
_out = data.$sys.endPush(_out);
return _out;
}
