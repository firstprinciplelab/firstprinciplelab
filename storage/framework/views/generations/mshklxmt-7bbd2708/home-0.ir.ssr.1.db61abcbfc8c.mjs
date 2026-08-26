'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshklxmt-7bbd2708",
  "viewName": "home-0",
  "file": "home-0.rnv",
  "hash": "db61abcbfc8cb49e9544b9add7034726db4ca96d8fac3849de54df74beff13ba",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.front"
  ],
  "compilerMeta": {
    "compiler": "ir",
    "target": "ssr",
    "hydrate": true,
    "bindings": [
      {
        "id": 3,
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
data.$sys.setExtends('layouts.front');
_out += "\n\n";
data.$sys.startSection('title', _out.length);
_out += "\nRawNode — Primitive Node.js, Engineered Beyond\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('description', _out.length);
_out += "\nBuild high-performance HTTP, realtime, database, and multi-protocol applications directly on Node.js primitives—with zero framework tax.\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<section class=\"rn-home-hero\" id=\"home\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-hero-shell\">\n      <div class=\"rn-home-hero-copy\">\n        <div class=\"rn-home-eyebrow\">\n          <span class=\"rn-home-eyebrow-dot\"></span>\n          Zero-dependency framework ecosystem\n        </div>\n\n        <h1>\n          Primitive Node.js.<br />\n          <span>Engineered Beyond.</span>\n        </h1>\n\n        <p class=\"rn-home-hero-lead\">\n          RawNode gives you Laravel-like structure and developer joy while staying native to Node.js primitives—fast, modular, non-blocking, and built for production.\n        </p>\n\n        <div class=\"rn-home-hero-actions\">\n          <a";
_out += " href=\"";
_out += escape(__rv_u((data.quickStartUrl ?? '/docs/1.x/quick-start')));
_out += "\"";
_out += " class=\"btn rn-home-btn-primary\">\n            Get Started\n            <i class=\"icon-base ti tabler-arrow-right\"></i>\n          </a>\n          <a";
_out += " href=\"";
_out += escape(__rv_u((data.docsUrl ?? '/docs/1.x')));
_out += "\"";
_out += " class=\"btn rn-home-btn-secondary\">\n            Read the Docs\n          </a>\n        </div>\n\n        <div class=\"rn-home-version-strip\" aria-label=\"RawNode releases\">\n          <a";
_out += " href=\"";
_out += escape(__rv_u((data.stableReleaseUrl ?? data.releasesUrl ?? '#')));
_out += "\"";
_out += " class=\"rn-home-version-pill rn-home-version-pill-stable\">\n            <span>";
_out += "<!--rv:t:3-->";
_out += escape(__rv_u((data.stableVersion ?? 'v1.x')));
_out += "<!--/rv:t:3-->";
_out += "</span>\n            Stable\n          </a>\n          <a";
_out += " href=\"";
_out += escape(__rv_u((data.nextReleaseUrl ?? '/docs/next')));
_out += "\"";
_out += " class=\"rn-home-version-pill rn-home-version-pill-next\">\n            <span>";
_out += "<!--rv:t:5-->";
_out += escape(__rv_u((data.nextVersion ?? 'Next')));
_out += "<!--/rv:t:5-->";
_out += "</span>\n            Preview\n          </a>\n        </div>\n\n        <div class=\"rn-home-runtime-points\">\n          <span><i class=\"icon-base ti tabler-package-off\"></i> Zero framework dependencies</span>\n          <span><i class=\"icon-base ti tabler-wave-sine\"></i> Async-first</span>\n          <span><i class=\"icon-base ti tabler-brand-nodejs\"></i> Native Node.js</span>\n        </div>\n      </div>\n\n      <div class=\"rn-home-code-card\" data-rn-code-demo>\n        <div class=\"rn-home-code-tabs\" role=\"tablist\" aria-label=\"RawNode examples\">\n          <button type=\"button\" class=\"active\" data-code-tab=\"http\" role=\"tab\" aria-selected=\"true\">HTTP</button>\n          <button type=\"button\" data-code-tab=\"rawmongo\" role=\"tab\" aria-selected=\"false\">RawMongo</button>\n          <button type=\"button\" data-code-tab=\"live\" role=\"tab\" aria-selected=\"false\">Live</button>\n          <button type=\"button\" data-code-tab=\"realtime\" role=\"tab\" aria-selected=\"false\">Realtime</button>\n        </div>\n\n        <div class=\"rn-home-code-panels\">\n          <section class=\"rn-home-code-panel active\" data-code-panel=\"http\" role=\"tabpanel\">\n            <div class=\"rn-home-code-meta\">\n              <span>routes/web.js</span>\n              <button type=\"button\" data-copy-code aria-label=\"Copy HTTP example\">\n                <i class=\"icon-base ti tabler-copy\"></i> Copy\n              </button>\n            </div>\n            <pre><code><span class=\"tok-comment\">// routes/web.js</span>\n<span class=\"tok-keyword\">import</span> { Router } <span class=\"tok-keyword\">from</span> <span class=\"tok-string\">'#Router'</span>;\n\nRouter.<span class=\"tok-method\">get</span>(<span class=\"tok-string\">'/health'</span>, <span class=\"tok-keyword\">async</span> (req, res) =&gt; {\n  <span class=\"tok-keyword\">return</span> res.<span class=\"tok-method\">json</span>({\n    ok: <span class=\"tok-boolean\">true</span>,\n    runtime: <span class=\"tok-string\">'RawNode'</span>,\n  });\n}).<span class=\"tok-method\">name</span>(<span class=\"tok-string\">'health'</span>);</code></pre>\n          </section>\n\n          <section class=\"rn-home-code-panel\" data-code-panel=\"rawmongo\" role=\"tabpanel\" hidden>\n            <div class=\"rn-home-code-meta\">\n              <span>app/Models/Product.js</span>\n              <button type=\"button\" data-copy-code aria-label=\"Copy RawMongo example\">\n                <i class=\"icon-base ti tabler-copy\"></i> Copy\n              </button>\n            </div>\n            <pre><code><span class=\"tok-keyword\">import</span> { Model } <span class=\"tok-keyword\">from</span> <span class=\"tok-string\">'#rawmongo'</span>;\n\n<span class=\"tok-keyword\">class</span> <span class=\"tok-class\">Product</span> <span class=\"tok-keyword\">extends</span> Model {\n  <span class=\"tok-keyword\">static</span> <span class=\"tok-keyword\">get</span> collectionName() {\n    <span class=\"tok-keyword\">return</span> <span class=\"tok-string\">'products'</span>;\n  }\n}\n\n<span class=\"tok-keyword\">const</span> products = <span class=\"tok-keyword\">await</span> Product\n  .<span class=\"tok-method\">query</span>()\n  .<span class=\"tok-method\">where</span>(<span class=\"tok-string\">'active'</span>, <span class=\"tok-boolean\">true</span>)\n  .<span class=\"tok-method\">take</span>(<span class=\"tok-number\">20</span>)\n  .<span class=\"tok-method\">get</span>();</code></pre>\n          </section>\n\n          <section class=\"rn-home-code-panel\" data-code-panel=\"live\" role=\"tabpanel\" hidden>\n            <div class=\"rn-home-code-meta\">\n              <span>resources/views/dashboard.rnv</span>\n              <button type=\"button\" data-copy-code aria-label=\"Copy Live example\">\n                <i class=\"icon-base ti tabler-copy\"></i> Copy\n              </button>\n            </div>\n            <pre><code><span class=\"tok-comment\">&lt;!-- Server-backed component state --&gt;</span>\n<span class=\"tok-tag\">&lt;section</span> <span class=\"tok-attr\">class</span>=<span class=\"tok-string\">\"dashboard\"</span><span class=\"tok-tag\">&gt;</span>\n  &#64;live(<span class=\"tok-string\">'RevenueCounter'</span>, {\n    period: <span class=\"tok-string\">'today'</span>,\n  })\n<span class=\"tok-tag\">&lt;/section&gt;</span></code></pre>\n          </section>\n\n          <section class=\"rn-home-code-panel\" data-code-panel=\"realtime\" role=\"tabpanel\" hidden>\n            <div class=\"rn-home-code-meta\">\n              <span>app/Providers/RealtimeServiceProvider.js</span>\n              <button type=\"button\" data-copy-code aria-label=\"Copy realtime example\">\n                <i class=\"icon-base ti tabler-copy\"></i> Copy\n              </button>\n            </div>\n            <pre><code><span class=\"tok-keyword\">const</span> io = app.<span class=\"tok-method\">resolve</span>(<span class=\"tok-string\">'ws'</span>);\n\nio.<span class=\"tok-method\">of</span>(<span class=\"tok-string\">'/operations'</span>)\n  .<span class=\"tok-method\">on</span>(<span class=\"tok-string\">'connection'</span>, (socket) =&gt; {\n    socket.<span class=\"tok-method\">join</span>(<span class=\"tok-string\">'staff'</span>);\n    socket.<span class=\"tok-method\">emit</span>(<span class=\"tok-string\">'ready'</span>, {\n      connected: <span class=\"tok-boolean\">true</span>,\n    });\n  });</code></pre>\n          </section>\n        </div>\n\n        <div class=\"rn-home-code-footer\">\n          <span><i class=\"icon-base ti tabler-terminal-2\"></i> JavaScript / ESM</span>\n          <a";
_out += " href=\"";
_out += escape(__rv_u((data.quickStartUrl ?? '/docs/1.x/quick-start')));
_out += "\"";
_out += ">Explore the framework <i class=\"icon-base ti tabler-arrow-right\"></i></a>\n        </div>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-module-section\" id=\"modules\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-section-heading\">\n      <span class=\"rn-home-kicker\">One coherent ecosystem</span>\n      <h2>Everything serious applications need.</h2>\n      <p>Use the complete framework or select only the primitives your application requires.</p>\n    </div>\n\n    <div class=\"rn-home-module-grid\">\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.foundationUrl ?? '/docs/1.x/foundation')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-building-arch\"></i></span>\n        <h3>Foundation</h3>\n        <p>Application lifecycle, service container, providers, configuration, events, and the CLI.</p>\n        <span>Explore Foundation <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.httpUrl ?? '/docs/1.x/http')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-world-www\"></i></span>\n        <h3>HTTP & Protocols</h3>\n        <p>Radix routing, middleware, sessions, uploads, HTTP, WebSocket, TCP, and UDP.</p>\n        <span>Explore HTTP <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.rawmongoUrl ?? '/docs/1.x/rawmongo')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-database\"></i></span>\n        <h3>RawMongo</h3>\n        <p>MongoDB driver, models, relationships, query builder, migrations, schema, and GridFS.</p>\n        <span>Explore RawMongo <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.securityUrl ?? '/docs/1.x/security')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-shield-lock\"></i></span>\n        <h3>Security</h3>\n        <p>Authentication, RBAC, policies, hashing, JWT, sessions, validation, and audit trails.</p>\n        <span>Explore Security <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.realtimeUrl ?? '/docs/1.x/realtime')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-broadcast\"></i></span>\n        <h3>Realtime</h3>\n        <p>Events, WebSocket rooms, Live components, reactive browser state, and Redis bridges.</p>\n        <span>Explore Realtime <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.servicesUrl ?? '/docs/1.x/services')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-box-multiple\"></i></span>\n        <h3>Application Services</h3>\n        <p>Cache, filesystem, mail, logging, payments, queues, scheduling, testing, and observability.</p>\n        <span>Explore Services <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-why-section\" id=\"why-rawnode\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-why-grid\">\n      <div class=\"rn-home-why-copy\">\n        <span class=\"rn-home-kicker\">Why RawNode</span>\n        <h2>Structure without surrendering the runtime.</h2>\n        <p>\n          RawNode keeps you close to Node.js while adding the conventions, modularity, lifecycle, and developer experience required by large applications.\n        </p>\n        <a";
_out += " href=\"";
_out += escape(__rv_u((data.philosophyUrl ?? '/docs/1.x/core-philosophy')));
_out += "\"";
_out += " class=\"rn-home-text-link\">\n          Read the core philosophy <i class=\"icon-base ti tabler-arrow-right\"></i>\n        </a>\n      </div>\n\n      <div class=\"rn-home-principle-grid\">\n        <article>\n          <i class=\"icon-base ti tabler-cpu\"></i>\n          <h3>Primitive-first</h3>\n          <p>Built directly on Node.js modules instead of layering a dependency forest over the runtime.</p>\n        </article>\n        <article>\n          <i class=\"icon-base ti tabler-wave-sine\"></i>\n          <h3>Non-blocking by design</h3>\n          <p>Async lifecycle hooks, streams, bounded work, backpressure, and event-loop-aware architecture.</p>\n        </article>\n        <article>\n          <i class=\"icon-base ti tabler-components\"></i>\n          <h3>Modular at every layer</h3>\n          <p>Use providers, services, facades, policies, events, or standalone primitives without framework lock-in.</p>\n        </article>\n        <article>\n          <i class=\"icon-base ti tabler-heart-handshake\"></i>\n          <h3>Developer joyful</h3>\n          <p>Conventions, fluent APIs, generated structure, diagnostics, and documentation that stay out of your way.</p>\n        </article>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-protocol-section\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-protocol-shell\">\n      <div>\n        <span class=\"rn-home-kicker\">One runtime, every protocol</span>\n        <h2>Build the whole system, not just the request handler.</h2>\n        <p>Run HTTP, WebSocket, TCP, and UDP services through one application lifecycle and one dependency container.</p>\n      </div>\n      <div class=\"rn-home-protocol-list\">\n        <span><i class=\"icon-base ti tabler-world-www\"></i> HTTP</span>\n        <span><i class=\"icon-base ti tabler-plug-connected\"></i> WebSocket</span>\n        <span><i class=\"icon-base ti tabler-arrows-exchange\"></i> TCP</span>\n        <span><i class=\"icon-base ti tabler-broadcast\"></i> UDP</span>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-cta-section\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-cta-shell\">\n      <div>\n        <span class=\"rn-home-kicker\">Ready to build?</span>\n        <h2>Start with RawNode in minutes.</h2>\n        <p>Follow the quick start, understand the lifecycle, and compose the modules your application needs.</p>\n      </div>\n      <div class=\"rn-home-cta-actions\">\n        <a";
_out += " href=\"";
_out += escape(__rv_u((data.quickStartUrl ?? '/docs/1.x/quick-start')));
_out += "\"";
_out += " class=\"btn rn-home-btn-primary\">\n          Quick Start <i class=\"icon-base ti tabler-arrow-right\"></i>\n        </a>\n        <a";
_out += " href=\"";
_out += escape(__rv_u((data.githubUrl ?? 'https://github.com/rawnode')));
_out += "\"";
_out += " target=\"_blank\" rel=\"noopener noreferrer\" class=\"btn rn-home-btn-secondary\">\n          <i class=\"icon-base ti tabler-brand-github\"></i> GitHub\n        </a>\n      </div>\n    </div>\n  </div>\n</section>\n";
_out = data.$sys.endSection(_out);
_out += "\n";
return _out;
}
