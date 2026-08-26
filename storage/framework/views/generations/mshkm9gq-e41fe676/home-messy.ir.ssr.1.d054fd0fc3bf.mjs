'use strict';

export const meta = {
  "schemaVersion": 2,
  "buildId": "mshkm9gq-e41fe676",
  "viewName": "home-messy",
  "file": "home-messy.rnv",
  "hash": "d054fd0fc3bf206fd7647148a91594b359ece64d2971011f3c375ec9c9ce8096",
  "target": "ssr",
  "compiler": "ir",
  "hydrate": true,
  "dependencies": [
    "layouts.front",
    "partials.home-code-demo"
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
_out += "\nRawNode — Node.js Extended\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('description', _out.length);
_out += "\nRawNode is a sovereign, zero-dependency, dual-nature application platform built directly from Node.js primitives—with independent server and browser MVC runtimes.\n";
_out = data.$sys.endSection(_out);
_out += "\n\n";
data.$sys.startSection('content', _out.length);
_out += "\n<section class=\"rn-home-hero\" id=\"home\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-hero-shell\">\n      <div class=\"rn-home-hero-copy\">\n        <div class=\"rn-home-eyebrow\">\n          <span class=\"rn-home-eyebrow-dot\"></span>\n          Node.js Extended · Sovereign · Zero dependencies\n        </div>\n\n        <h1>\n          Primitive Node.js.<br />\n          <span>Engineered Beyond.</span>\n        </h1>\n\n        <p class=\"rn-home-hero-lead\">\n          RawNode extends native Node.js into a complete application platform. Use an unopinionated, primitive-first core—or adopt a batteries-included full-stack MVC framework—without leaving the Node.js platform.\n        </p>\n\n        <div class=\"rn-home-positioning\" aria-label=\"RawNode positioning\">\n          <strong>Native Node.js. Fully extended.</strong>\n          <span>One architecture. Two native runtimes. One view language. One source of truth.</span>\n        </div>\n\n        <div class=\"rn-home-hero-actions\">\n          <a";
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
_out += "</span>\n            Preview\n          </a>\n        </div>\n\n        <div class=\"rn-home-runtime-points\">\n          <span><i class=\"icon-base ti tabler-package-off\"></i> No third-party runtime or development dependencies</span>\n          <span><i class=\"icon-base ti tabler-adjustments-code\"></i> Dual-nature architecture</span>\n          <span><i class=\"icon-base ti tabler-arrows-split-2\"></i> Architecturally isomorphic</span>\n        </div>\n      </div>\n\n      ";
_out += await data.$sys.include('partials.home-code-demo');
_out += "\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-module-section\" id=\"modules\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-section-heading\">\n      <span class=\"rn-home-kicker\">One coherent ecosystem</span>\n      <h2>Everything serious applications need.</h2>\n      <p>Use the complete platform or select only the sovereign primitives your application requires.</p>\n    </div>\n\n    <div class=\"rn-home-module-grid\">\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.foundationUrl ?? '/docs/1.x/foundation')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-building-arch\"></i></span>\n        <h3>Foundation</h3>\n        <p>Application lifecycle, service container, providers, configuration, events, and the CLI.</p>\n        <span>Explore Foundation <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.httpUrl ?? '/docs/1.x/http')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-world-www\"></i></span>\n        <h3>HTTP &amp; Protocols</h3>\n        <p>Radix routing, middleware, sessions, uploads, HTTP, WebSocket, TCP, and UDP.</p>\n        <span>Explore HTTP <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.rawmongoUrl ?? '/docs/1.x/rawmongo')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-database\"></i></span>\n        <h3>RawMongo</h3>\n        <p>Wire-protocol driver, models, relationships, query builder, migrations, schema, and GridFS.</p>\n        <span>Explore RawMongo <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.securityUrl ?? '/docs/1.x/security')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-shield-lock\"></i></span>\n        <h3>Security</h3>\n        <p>Authentication, RBAC, policies, hashing, JWT, sessions, validation, and audit trails.</p>\n        <span>Explore Security <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.realtimeUrl ?? '/docs/1.x/realtime')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-broadcast\"></i></span>\n        <h3>Realtime</h3>\n        <p>Events, WebSocket rooms, Live components, Redis bridges, presence, and clustered fanout.</p>\n        <span>Explore Realtime <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card rn-home-module-card-featured\"";
_out += " href=\"";
_out += escape(__rv_u((data.reactiveUrl ?? '/docs/1.x/reactive')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-badge\">Frontend runtime</span>\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-atom\"></i></span>\n        <h3>Reactive</h3>\n        <p>Fine-grained state, stores, routing, caching, persistence, offline queues, hydration, and browser-native MVC—from minimal signals to complete frontend applications.</p>\n        <span>Explore Reactive <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.viewUrl ?? '/docs/1.x/view')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-template\"></i></span>\n        <h3>View / RNV</h3>\n        <p>Laravel Blade-like templates, layouts, components, Markdown, streaming, hydration, and a shared view language rooted in <code>resources/views/*</code>.</p>\n        <span>Explore View <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card rn-home-module-card-featured\"";
_out += " href=\"";
_out += escape(__rv_u((data.isomorphismUrl ?? '/docs/1.x/architecture/isomorphism')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-badge\">Distinctive architecture</span>\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-arrows-split-2\"></i></span>\n        <h3>Isomorphic MVC</h3>\n        <p>Independent backend and browser runtimes preserve the same MVC structure, routing conventions, controller organization, middleware model, and view language—without mixing responsibilities.</p>\n        <span>Explore Isomorphism <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n      <a class=\"rn-home-module-card\"";
_out += " href=\"";
_out += escape(__rv_u((data.servicesUrl ?? '/docs/1.x/services')));
_out += "\"";
_out += ">\n        <span class=\"rn-home-module-icon\"><i class=\"icon-base ti tabler-box-multiple\"></i></span>\n        <h3>Application Services</h3>\n        <p>Cache, filesystem, mail, logging, payments, queues, scheduling, testing, and observability.</p>\n        <span>Explore Services <i class=\"icon-base ti tabler-arrow-right\"></i></span>\n      </a>\n\n\n\n     <a\n  class=\"rn-home-module-card rn-home-module-card-featured\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.unifiedUrl ?? '/docs/1.x/unified')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    One endpoint · Four protocols\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-server-bolt\"></i>\n  </span>\n\n  <h3>Unified Server</h3>\n\n  <p>\n    Run HTTP, WebSocket, RawNode TCP, and UDP/RUDP through one\n    coordinated application endpoint. Unified preserves each native\n    protocol engine while centralizing startup, readiness, health,\n    metrics, draining, and graceful shutdown on the same host and\n    numeric port.\n  </p>\n\n  <span>\n    Explore Unified Server\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n      <a\n  class=\"rn-home-module-card rn-home-module-card-featured\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.routingUrl ?? '/docs/1.x/routing')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    Protocol-native MVC\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-route\"></i>\n  </span>\n\n  <h3>Routing</h3>\n\n  <p>\n    Define HTTP requests, WebSocket events, TCP events and RPC\n    operations, and UDP/RUDP messages through one coherent routing\n    architecture. Fluent groups, named routes, middleware, controllers,\n    constraints, acknowledgements, policies, and diagnostics preserve\n    each protocol’s native semantics.\n  </p>\n\n  <span>\n    Explore Routing\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n      <a\n  class=\"rn-home-module-card rn-home-module-card-featured\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.consoleUrl ?? '/docs/1.x/console')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    Developer productivity\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-terminal-2\"></i>\n  </span>\n\n  <h3>CLI/Console</h3>\n\n  <p>\n    Operate RawNode through a zero-dependency, provider-aware command\n    platform. Start Unified applications, scaffold protocol controllers,\n    middleware and policies, inspect routes, run doctors and diagnostics,\n    and execute module commands through one consistent\n    <code>node raw</code> workflow.\n  </p>\n\n  <span>\n    Explore CLI &amp; Console\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n<!-- Test & Faker -->\n<a\n  class=\"rn-home-module-card\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.testingUrl ?? '/docs/1.x/test')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    Test · Faker\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-test-pipe\"></i>\n  </span>\n\n  <h3>Test &amp; Faker</h3>\n\n  <p>\n    Run worker-isolated tests with assertions, coverage, snapshots,\n    mocks, fixtures, HTTP and integration tooling, and performance\n    checks—then generate deterministic or secure synthetic data with\n    scoped uniqueness, streaming, and observability.\n  </p>\n\n  <span>\n    Explore Test &amp; Faker\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n<!-- Config, Dotenv, Logger & Colors -->\n<a\n  class=\"rn-home-module-card\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.configurationUrl ?? '/docs/1.x/config')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    Config · Dotenv · Logger · Colors\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-adjustments-code\"></i>\n  </span>\n\n  <h3>Configuration &amp; Observability</h3>\n\n  <p>\n    Manage typed configuration and environment snapshots, audit and\n    protect sensitive values, emit structured contextual logs through\n    production transports, and deliver terminal-aware semantic output\n    across development, diagnostics, automation, and operations.\n  </p>\n\n  <span>\n    Explore Application Foundation\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n<!-- RawNode PM -->\n<a\n  class=\"rn-home-module-card\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.pmUrl ?? '/docs/1.x/pm')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    RawNode-aware operations\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-server-cog\"></i>\n  </span>\n\n  <h3>Process Manager</h3>\n\n  <p>\n    Supervise single-process and clustered RawNode applications with\n    start, stop, restart, readiness-gated rolling reloads, scaling,\n    log streaming, monitoring, health, metrics, diagnostics, saved\n    process state, resurrection, and system startup integration.\n  </p>\n\n  <span>\n    Explore RawNode PM\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n<!-- FS, Mail, Payment & Phone -->\n<a\n  class=\"rn-home-module-card\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.businessServicesUrl ?? '/docs/1.x/fs')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    FS · Mail · Payment · Phone\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-building-store\"></i>\n  </span>\n\n  <h3>Storage, Messaging &amp; Commerce</h3>\n\n  <p>\n    Use RNFS for stream-first, policy-aware storage; RawNode Mail for\n    provider-neutral delivery, queues, templates, attachments, and\n    webhooks; Payment for idempotent transactions, ledgers, and retries;\n    and Phone for normalized telephony and messaging workflows.\n  </p>\n\n  <span>\n    Explore Business Services\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n<!-- Validator & Editor -->\n<a\n  class=\"rn-home-module-card\"";
_out += "\n  href=\"";
_out += escape(__rv_u((data.validationEditorUrl ?? '/docs/1.x/validator')));
_out += "\"";
_out += "\n>\n  <span class=\"rn-home-module-badge\">\n    Validator · Editor\n  </span>\n\n  <span class=\"rn-home-module-icon\">\n    <i class=\"icon-base ti tabler-file-check\"></i>\n  </span>\n\n  <h3>Validation &amp; Content Workflows</h3>\n\n  <p>\n    Protect application boundaries with compiled schemas, coercion,\n    sanitization, bounded asynchronous rules, worker offloading, and\n    diagnostics—then build tenant-aware, versioned document workflows\n    with operations, revisions, audit history, persistence, and outbox\n    integration.\n  </p>\n\n  <span>\n    Explore Validator &amp; Editor\n    <i class=\"icon-base ti tabler-arrow-right\"></i>\n  </span>\n</a>\n\n\n      \n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-dual-section\" id=\"platform\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-section-heading\">\n      <span class=\"rn-home-kicker\">Dual-nature by design</span>\n      <h2>Use the primitives. Or use the platform.</h2>\n      <p>RawNode never forces one level of abstraction. Start close to Node.js, then adopt structure only where it creates leverage.</p>\n    </div>\n\n    <div class=\"rn-home-dual-grid\">\n      <article class=\"rn-home-dual-card\">\n        <div class=\"rn-home-dual-card-head\">\n          <span class=\"rn-home-dual-icon\"><i class=\"icon-base ti tabler-box\"></i></span>\n          <span class=\"rn-home-dual-badge\">Unopinionated</span>\n        </div>\n        <h3>Primitive-first core</h3>\n        <p>Compose the exact capabilities you need as standalone, native-to-Node.js modules.</p>\n        <ul>\n          <li>Direct control over runtime behavior</li>\n          <li>Independent HTTP, data, realtime, security, and service primitives</li>\n          <li>No mandatory application structure</li>\n          <li>No third-party framework dependency graph</li>\n        </ul>\n      </article>\n\n      <div class=\"rn-home-dual-connector\" aria-hidden=\"true\">\n        <span><i class=\"icon-base ti tabler-arrows-exchange\"></i></span>\n        <small>Same primitives</small>\n      </div>\n\n      <article class=\"rn-home-dual-card rn-home-dual-card-framework\">\n        <div class=\"rn-home-dual-card-head\">\n          <span class=\"rn-home-dual-icon\"><i class=\"icon-base ti tabler-building-community\"></i></span>\n          <span class=\"rn-home-dual-badge\">Batteries included</span>\n        </div>\n        <h3>Production-ready MVC platform</h3>\n        <p>Adopt conventions, lifecycle, providers, controllers, models, views, policies, CLI tooling, and enterprise operations as one coherent framework.</p>\n        <ul>\n          <li>Laravel-like structure and developer joy</li>\n          <li>Application lifecycle, DI, providers, middleware, and facades</li>\n          <li>Backend and frontend MVC runtimes</li>\n          <li>Production defaults without surrendering Node.js control</li>\n        </ul>\n      </article>\n    </div>\n\n    <blockquote class=\"rn-home-canonical-statement\">\n      <span class=\"rn-home-canonical-label\">Canonical definition</span>\n      <p>\n        RawNode is <strong>Node.js Extended</strong>—a sovereign, self-contained application platform and framework ecosystem built directly from Node.js primitives, with no third-party runtime or development dependencies. Its dual-nature architecture pairs an unopinionated, primitive-first core with an opinionated, batteries-included full-stack MVC framework, preserving native Node.js control and performance while adding production-ready structure, protocols, data systems, tooling, and true full-stack architectural isomorphism.\n      </p>\n    </blockquote>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-isomorphism-section\" id=\"isomorphism\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-isomorphism-shell\">\n      <div class=\"rn-home-isomorphism-heading\">\n        <span class=\"rn-home-kicker\">True full-stack architectural isomorphism</span>\n        <h2>One architecture. Two native runtimes.</h2>\n        <p>\n          RawNode does not blur server and browser responsibilities. The backend remains server-native. The frontend remains browser-native. What they share is the application model: MVC structure, routing and controller conventions, middleware patterns, one Blade-like RNV language, and one source of views under <code>resources/views/*</code>.\n        </p>\n      </div>\n\n      <div class=\"rn-home-isomorphism-manifesto\" aria-label=\"RawNode isomorphism principles\">\n        <span>Same architecture.</span>\n        <span>Same design language.</span>\n        <span>Same view language.</span>\n        <span>Same view source.</span>\n        <span>Different runtimes.</span>\n        <span>No runtime confusion.</span>\n      </div>\n\n      <div class=\"rn-home-isomorphism-grid\">\n        <div class=\"rn-home-architecture-map\" aria-label=\"Backend and frontend architecture mapping\">\n          <div class=\"rn-home-architecture-map-head\">\n            <span><i class=\"icon-base ti tabler-server\"></i> Backend MVC</span>\n            <span><i class=\"icon-base ti tabler-browser\"></i> Frontend MVC</span>\n          </div>\n\n          <div class=\"rn-home-architecture-row\"><span>Server Router</span><i class=\"icon-base ti tabler-arrows-exchange\"></i><span>Browser Router</span></div>\n          <div class=\"rn-home-architecture-row\"><span>Server Controllers</span><i class=\"icon-base ti tabler-arrows-exchange\"></i><span>Browser Controllers</span></div>\n          <div class=\"rn-home-architecture-row\"><span>Server Models</span><i class=\"icon-base ti tabler-arrows-exchange\"></i><span>Client Models / Stores</span></div>\n          <div class=\"rn-home-architecture-row\"><span>Server Middleware</span><i class=\"icon-base ti tabler-arrows-exchange\"></i><span>Client Middleware / Guards</span></div>\n          <div class=\"rn-home-architecture-row\"><span>Server View Engine</span><i class=\"icon-base ti tabler-arrows-exchange\"></i><span>Browser View Engine</span></div>\n          <div class=\"rn-home-architecture-row rn-home-architecture-row-shared\"><span><code>resources/views/*</code></span><i class=\"icon-base ti tabler-link\"></i><span><code>resources/views/*</code></span></div>\n        </div>\n\n        <div class=\"rn-home-iso-code-card\">\n          <div class=\"rn-home-iso-tabs\" role=\"tablist\" aria-label=\"Independent RawNode runtimes\">\n            <button type=\"button\" class=\"active\" data-iso-tab=\"frontend\" role=\"tab\" aria-selected=\"true\">Frontend MVC</button>\n            <button type=\"button\" data-iso-tab=\"backend\" role=\"tab\" aria-selected=\"false\">Backend MVC</button>\n            <button type=\"button\" data-iso-tab=\"view\" role=\"tab\" aria-selected=\"false\">Shared View</button>\n          </div>\n\n          <section class=\"rn-home-iso-panel active\" data-iso-panel=\"frontend\" role=\"tabpanel\">\n            <div class=\"rn-home-code-meta\">\n              <span>resources/assets/js/routes/web.js · Browser only</span>\n              <button type=\"button\" data-copy-code aria-label=\"Copy frontend MVC example\"><i class=\"icon-base ti tabler-copy\"></i> Copy</button>\n            </div>\n            <pre><code><span class=\"tok-comment\">// 100% browser-native MVC</span>\n<span class=\"tok-keyword\">import</span> { Router } <span class=\"tok-keyword\">from</span> <span class=\"tok-string\">'#RouteServiceProvider.js'</span>;\n<span class=\"tok-keyword\">import</span> AdminController <span class=\"tok-keyword\">from</span>\n  <span class=\"tok-string\">'#controllers/Docs/RawMongo/AdminController.js'</span>;\n\nRouter.<span class=\"tok-method\">group</span>({ prefix: <span class=\"tok-string\">'/docs/1.x/rawmongo/admin'</span> }, () =&gt; {\n  Router.<span class=\"tok-method\">get</span>(<span class=\"tok-string\">'/security'</span>, [\n    AdminController,\n    <span class=\"tok-string\">'security'</span>,\n  ]);\n});</code></pre>\n          </section>\n\n          <section class=\"rn-home-iso-panel\" data-iso-panel=\"backend\" role=\"tabpanel\" hidden>\n            <div class=\"rn-home-code-meta\">\n              <span>routes/docs/rawmongo.js · Server only</span>\n              <button type=\"button\" data-copy-code aria-label=\"Copy backend MVC example\"><i class=\"icon-base ti tabler-copy\"></i> Copy</button>\n            </div>\n            <pre><code><span class=\"tok-comment\">// 100% server-native MVC</span>\n<span class=\"tok-keyword\">import</span> { Router } <span class=\"tok-keyword\">from</span> <span class=\"tok-string\">'#Router'</span>;\n<span class=\"tok-keyword\">import</span> AdminController <span class=\"tok-keyword\">from</span>\n  <span class=\"tok-string\">'#controllers/Docs/RawMongo/AdminController.js'</span>;\n\nRouter.<span class=\"tok-method\">group</span>({ prefix: <span class=\"tok-string\">'/docs/1.x/rawmongo/admin'</span> }, () =&gt; {\n  Router.<span class=\"tok-method\">get</span>(<span class=\"tok-string\">'/security'</span>, [\n    AdminController,\n    <span class=\"tok-string\">'security'</span>,\n  ]);\n});</code></pre>\n          </section>\n\n          <section class=\"rn-home-iso-panel\" data-iso-panel=\"view\" role=\"tabpanel\" hidden>\n            <div class=\"rn-home-code-meta\">\n              <span>resources/views/dashboard/index.rnv · Shared source</span>\n              <button type=\"button\" data-copy-code aria-label=\"Copy shared view example\"><i class=\"icon-base ti tabler-copy\"></i> Copy</button>\n            </div>\n            <pre><code><span class=\"tok-comment\">&lt;!-- One Blade-like RNV language --&gt;</span>\n&#64;extends(<span class=\"tok-string\">'layouts.app'</span>)\n\n&#64;section(<span class=\"tok-string\">'content'</span>)\n  <span class=\"tok-tag\">&lt;h1&gt;</span>&#123;&#123; title &#125;&#125;<span class=\"tok-tag\">&lt;/h1&gt;</span>\n\n  &#64;if(user.active)\n    <span class=\"tok-tag\">&lt;span</span> <span class=\"tok-attr\">class</span>=<span class=\"tok-string\">\"badge\"</span><span class=\"tok-tag\">&gt;</span>Active<span class=\"tok-tag\">&lt;/span&gt;</span>\n  &#64;endif\n&#64;endsection</code></pre>\n          </section>\n\n          <div class=\"rn-home-code-footer\">\n            <span><i class=\"icon-base ti tabler-arrows-split-2\"></i> Independent runtimes, shared architecture</span>\n            <a";
_out += " href=\"";
_out += escape(__rv_u((data.isomorphismUrl ?? '/docs/1.x/architecture/isomorphism')));
_out += "\"";
_out += ">Read the architecture <i class=\"icon-base ti tabler-arrow-right\"></i></a>\n          </div>\n        </div>\n      </div>\n\n      <p class=\"rn-home-isomorphism-summary\">\n        <strong>RawNode provides isomorphic MVC across independent server and browser runtimes, unifying architecture and views without mixing runtime responsibilities.</strong>\n      </p>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-why-section\" id=\"why-rawnode\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-why-grid\">\n      <div class=\"rn-home-why-copy\">\n        <span class=\"rn-home-kicker\">The central philosophy</span>\n        <h2>RawNode does not replace Node.js. It completes the application platform around it.</h2>\n        <p>\n          Stay close to the runtime while gaining the conventions, modularity, lifecycle, tooling, and production systems required by ambitious applications.\n        </p>\n        <a";
_out += " href=\"";
_out += escape(__rv_u((data.philosophyUrl ?? '/docs/1.x/core-philosophy')));
_out += "\"";
_out += " class=\"rn-home-text-link\">\n          Read the core philosophy <i class=\"icon-base ti tabler-arrow-right\"></i>\n        </a>\n      </div>\n\n      <div class=\"rn-home-principle-grid\">\n        <article>\n          <i class=\"icon-base ti tabler-crown\"></i>\n          <h3>Sovereign by design</h3>\n          <p>Self-contained, inspectable, self-hostable, and independent of an external framework runtime or dependency stack.</p>\n        </article>\n        <article>\n          <i class=\"icon-base ti tabler-cpu\"></i>\n          <h3>Primitive-first</h3>\n          <p>Built directly on Node.js modules so control, performance, and runtime behavior remain visible.</p>\n        </article>\n        <article>\n          <i class=\"icon-base ti tabler-wave-sine\"></i>\n          <h3>Non-blocking by design</h3>\n          <p>Async lifecycle hooks, streams, bounded work, backpressure, and event-loop-aware architecture.</p>\n        </article>\n        <article>\n          <i class=\"icon-base ti tabler-heart-handshake\"></i>\n          <h3>Developer joyful</h3>\n          <p>Laravel-like conventions, fluent APIs, generated structure, diagnostics, and documentation—without leaving JavaScript.</p>\n        </article>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-protocol-section\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-protocol-shell\">\n      <div>\n        <span class=\"rn-home-kicker\">One runtime, every protocol</span>\n        <h2>Build the whole system, not just the request handler.</h2>\n        <p>Run HTTP, WebSocket, TCP, and UDP services through one application lifecycle and one dependency container.</p>\n      </div>\n      <div class=\"rn-home-protocol-list\">\n        <span><i class=\"icon-base ti tabler-world-www\"></i> HTTP</span>\n        <span><i class=\"icon-base ti tabler-plug-connected\"></i> WebSocket</span>\n        <span><i class=\"icon-base ti tabler-arrows-exchange\"></i> TCP</span>\n        <span><i class=\"icon-base ti tabler-broadcast\"></i> UDP</span>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-protocol-section\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-protocol-shell\">\n      <div>\n        <span class=\"rn-home-kicker\">\n          One host. One port. Four protocols.\n        </span>\n\n        <h2>\n          One endpoint for your entire application network.\n        </h2>\n\n        <p>\n          RawNode Unified runs HTTP, WebSocket, RawNode TCP, and\n          UDP/RUDP on the exact same host and numeric port. Each\n          protocol keeps its native engine, while startup, readiness,\n          health, metrics, draining, and graceful shutdown are\n          coordinated through one production lifecycle—simplifying\n          deployment, firewall rules, service discovery, and\n          operations.\n        </p>\n      </div>\n\n      <div\n        class=\"rn-home-protocol-list\"\n        aria-label=\"Protocols available through the RawNode Unified endpoint\"\n      >\n        <span>\n          <i class=\"icon-base ti tabler-world-www\"></i>\n          HTTP\n        </span>\n\n        <span>\n          <i class=\"icon-base ti tabler-plug-connected\"></i>\n          WebSocket\n        </span>\n\n        <span>\n          <i class=\"icon-base ti tabler-arrows-exchange\"></i>\n          RawNode TCP\n        </span>\n\n        <span>\n          <i class=\"icon-base ti tabler-broadcast\"></i>\n          UDP / RUDP\n        </span>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"rn-home-section rn-home-cta-section\">\n  <div class=\"container-xxl\">\n    <div class=\"rn-home-cta-shell\">\n      <div>\n        <span class=\"rn-home-kicker\">Ready to build?</span>\n        <h2>Start primitive. Scale into the full platform.</h2>\n        <p>Follow the quick start, understand the lifecycle, and adopt only the RawNode layers your application needs.</p>\n      </div>\n      <div class=\"rn-home-cta-actions\">\n        <a";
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
