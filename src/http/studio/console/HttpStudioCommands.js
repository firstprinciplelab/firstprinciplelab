'use strict';

import {
  commandArgument,
  commandOption,
  parseBoolean,
  parseInteger,
  parseJson,
  readJson,
  resolveService,
  sha256,
  stableStringify,
} from '../support/index.js';

function signalOf(context) {
  return context?.signal || context?.abortSignal || context?.bootContext?.signal || null;
}

async function waitForAbort(signal) {
  if (!signal) return new Promise(() => {});
  if (signal.aborted) return;
  await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
}

class HttpStudioCommand {
  constructor(manager, definition) {
    this.manager = manager;
    Object.assign(this, {
      aliases: [],
      examples: [],
      outputFormats: ['ansi', 'plain', 'json'],
      processMode: 'finite',
      boot: 'application',
      bootProfile: 'application',
      requires: ['http.studio'],
      optional: ['logger'],
      destructive: false,
      remoteAllowed: true,
      allowServerCreate: false,
      allowListen: false,
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundStart: false,
      allowBackgroundAutoStart: false,
      allowControlPlaneListener: false,
      ...definition,
    });
    this.name = String(this.signature).trim().split(/\s+/u)[0];
  }

  handle(input = {}, context = {}) { return this.run(input, context); }
  execute(input = {}, context = {}) { return this.run(input, context); }
}

const command = (manager, definition) => new HttpStudioCommand(manager, definition);

function generatorCommand(manager, name, kind, description) {
  return command(manager, {
    signature: `${name} {name} {--preset=} {--path=} {--with-client} {--with-openapi} {--with-policy} {--with-events} {--with-cache} {--with-security} {--with-ws} {--with-live} {--with-sdspa} {--with-tests} {--dry-run} {--diff} {--force} {--json}`,
    description,
    boot: 'none',
    bootProfile: 'none',
    requires: [],
    async run(input) {
      return manager.generate(kind, commandArgument(input, 'name'), {
        preset: commandOption(input, 'preset'),
        path: commandOption(input, 'path'),
        withClient: parseBoolean(commandOption(input, 'with-client'), false),
        withOpenApi: parseBoolean(commandOption(input, 'with-openapi'), false),
        withPolicy: parseBoolean(commandOption(input, 'with-policy'), false),
        withEvents: parseBoolean(commandOption(input, 'with-events'), false),
        withCache: parseBoolean(commandOption(input, 'with-cache'), false),
        withSecurity: parseBoolean(commandOption(input, 'with-security'), false),
        withWs: parseBoolean(commandOption(input, 'with-ws'), false),
        withLive: parseBoolean(commandOption(input, 'with-live'), false),
        withSdspa: parseBoolean(commandOption(input, 'with-sdspa'), false),
        withTests: parseBoolean(commandOption(input, 'with-tests'), false),
        dryRun: parseBoolean(commandOption(input, 'dry-run'), false),
        diff: parseBoolean(commandOption(input, 'diff'), false),
        force: parseBoolean(commandOption(input, 'force'), false),
      });
    },
  });
}

function catalogCommand(manager, signature, kind, description) {
  return command(manager, {
    signature,
    description,
    async run() { return { definitions: await manager.catalog(kind) }; },
  });
}

function analysisCommand(manager, signature, key, description) {
  return command(manager, {
    signature,
    description,
    async run() { return (await manager.analyses({ refresh: true }))[key]; },
  });
}

function simulationCommand(manager, signature, type, description) {
  return command(manager, {
    signature: `${signature} {--options=}`,
    description,
    async run(input) {
      return manager.simulate(type, parseJson(commandOption(input, 'options'), {}));
    },
  });
}

function reportCommand(manager, signature, description, run) {
  return command(manager, { signature, description, run });
}

export function createHttpStudioCommands(manager) {
  const commands = [];

  const generators = [
    ['make:http-application', 'application', 'Generate an HTTP application definition.'],
    ['make:http-api', 'api', 'Generate an HTTP API application.'],
    ['make:http-resource', 'resource', 'Generate a complete resource API feature.'],
    ['make:http-endpoint', 'endpoint', 'Generate a typed HTTP endpoint definition.'],
    ['make:http-request', 'request', 'Generate an HTTP request contract.'],
    ['make:http-response', 'response', 'Generate an HTTP response contract.'],
    ['make:http-resource-transformer', 'resource-transformer', 'Generate an HTTP resource transformer.'],
    ['make:http-action', 'action', 'Generate a reusable HTTP application action.'],
    ['make:http-middleware', 'middleware', 'Generate HTTP middleware.'],
    ['make:http-policy', 'policy', 'Generate an HTTP authorization policy.'],
    ['make:http-contract', 'contract', 'Generate a shared HTTP contract.'],
    ['make:http-webhook', 'webhook', 'Generate a signed, idempotent webhook definition.'],
    ['make:http-sse', 'sse', 'Generate a Server-Sent Events stream.'],
    ['make:http-stream', 'stream', 'Generate a bounded HTTP stream.'],
    ['make:http-upload', 'upload', 'Generate a bounded upload definition.'],
    ['make:http-download', 'download', 'Generate a protected download definition.'],
    ['make:http-client-application', 'client-application', 'Generate a browser/service HTTP client application.'],
    ['make:http-client-router', 'client-router', 'Generate a ClientHttpRouter module.'],
    ['make:http-client-route', 'client-route', 'Generate a browser/service HTTP route module.'],
    ['make:http-client-controller', 'client-controller', 'Generate an HTTP client controller.'],
    ['make:http-client-middleware', 'client-middleware', 'Generate HTTP client middleware.'],
    ['make:http-story', 'story', 'Generate a deterministic HTTP story.'],
    ['make:http-scenario', 'scenario', 'Generate a deterministic HTTP scenario.'],
    ['make:http-integration', 'integration', 'Generate an HTTP integration definition.'],
    ['make:http-feature', 'feature', 'Generate a complete HTTP feature transaction.'],
    ['make:http-realtime-app', 'realtime-app', 'Generate an HTTP SSE or hybrid realtime application.'],
    ['make:http-test', 'test', 'Generate an HTTP Studio test.'],
    ['make:http-sdk', 'client-application', 'Generate an HTTP SDK application shell.'],
  ];
  for (const item of generators) commands.push(generatorCommand(manager, ...item));

  commands.push(command(manager, {
    signature: 'http:studio:doctor {--strict} {--refresh} {--require-manifest} {--compare-current}',
    description: 'Diagnose HTTP contracts, parity, security, runtime configuration, integrations, and manifest.',
    async run(input) {
      return manager.doctor({
        strict: parseBoolean(commandOption(input, 'strict'), undefined),
        refresh: parseBoolean(commandOption(input, 'refresh'), false),
        requireManifest: parseBoolean(commandOption(input, 'require-manifest'), undefined),
        compareCurrent: parseBoolean(commandOption(input, 'compare-current'), false),
      });
    },
  }));

  commands.push(command(manager, {
    signature: 'http:studio:refresh',
    description: 'Rediscover HTTP Studio definitions.',
    destructive: true,
    remoteAllowed: false,
    async run() {
      const result = await manager.ensureDefinitions({ refresh: true });
      return { ok: !(result.issues || []).some((entry) => entry.severity === 'error'), ...result };
    },
  }));

  const catalogs = [
    ['http:studio:catalog', null, 'List every HTTP Studio definition.'],
    ['http:studio:applications', 'application', 'List HTTP applications.'],
    ['http:studio:endpoints', 'endpoint', 'List HTTP endpoint definitions.'],
    ['http:studio:operations', 'endpoint', 'List HTTP operations.'],
    ['http:studio:requests', 'request', 'List HTTP request contracts.'],
    ['http:studio:responses', 'response', 'List HTTP response contracts.'],
    ['http:studio:resources', 'resource', 'List HTTP resource definitions.'],
    ['http:studio:webhooks', 'webhook', 'List HTTP webhooks.'],
    ['http:studio:streams', 'stream', 'List HTTP streams.'],
    ['http:studio:sse', 'sse', 'List Server-Sent Events streams.'],
    ['http:studio:uploads', 'upload', 'List upload definitions.'],
    ['http:studio:downloads', 'download', 'List download definitions.'],
    ['http:studio:caches', 'cache', 'List HTTP cache definitions.'],
    ['http:studio:security-definitions', 'security', 'List HTTP security definitions.'],
    ['http:studio:clients', 'client-application', 'List browser/service client definitions.'],
    ['http:studio:integrations', 'integration', 'List HTTP integration definitions.'],
    ['http:stories', 'story', 'List HTTP stories.'],
    ['http:scenarios', 'scenario', 'List HTTP scenarios.'],
    ['http:fixtures', 'fixture', 'List HTTP fixtures.'],
  ];
  for (const item of catalogs) commands.push(catalogCommand(manager, ...item));

  commands.push(command(manager, {
    signature: 'http:studio:show {id} {--kind=}',
    description: 'Inspect one HTTP Studio definition.',
    async run(input) {
      return manager.show(commandArgument(input, 'id'), commandOption(input, 'kind', null));
    },
  }));

  const direct = [
    ['http:contract:compile', async () => manager.contract(), 'Compile the canonical HTTP contract.'],
    ['http:studio:graph', async () => manager.graph(), 'Compile the server and client HTTP route graphs.'],
    ['http:studio:parity', async () => manager.parity(), 'Validate server/client HTTP contract parity.'],
    ['http:studio:dependencies', async () => (await manager.analyses({ refresh: true })).dependencies, 'Inspect HTTP definition dependencies.'],
    ['http:studio:references', async () => (await manager.analyses({ refresh: true })).dependencies, 'Inspect HTTP definition references.'],
    ['http:client-manifest', async () => manager.clientManifest(), 'Compile the browser/service HTTP client manifest.'],
    ['http:openapi', async () => manager.openApi(), 'Compile the OpenAPI 3.1 document.'],
    ['http:documentation', async () => ({ content: await manager.documentation() }), 'Compile Markdown HTTP contract documentation.'],
    ['http:capacity', async () => manager.capacity(), 'Build an HTTP capacity plan.'],
    ['http:runtime:snapshot', async () => manager.runtimeSnapshot(), 'Inspect existing HTTP bindings without creating a server.'],
  ];
  for (const [signature, run, description] of direct) commands.push(reportCommand(manager, signature, description, run));

  commands.push(command(manager, {
    signature: 'http:contract:show {id}',
    description: 'Show one compiled HTTP contract.',
    async run(input) { return manager.show(commandArgument(input, 'id')); },
  }));
  commands.push(command(manager, {
    signature: 'http:contract:diff {--previous=} {--current=}',
    description: 'Diff HTTP contract versions.',
    async run(input) {
      const previous = parseJson(commandOption(input, 'previous'), { definitions: [] });
      const current = parseJson(commandOption(input, 'current'), await manager.contract());
      return manager.protocolPlan(previous, current);
    },
  }));
  commands.push(command(manager, {
    signature: 'http:contract:compatibility {--previous=} {--current=}',
    description: 'Evaluate HTTP contract compatibility.',
    async run(input) {
      return manager.protocolPlan(
        parseJson(commandOption(input, 'previous'), { definitions: [] }),
        parseJson(commandOption(input, 'current'), await manager.contract()),
      );
    },
  }));

  commands.push(command(manager, {
    signature: 'http:manifest:build {--write} {--path=} {--sign}',
    description: 'Build the deterministic HTTP Studio manifest.',
    destructive: true,
    remoteAllowed: false,
    async run(input) {
      const context = await manager.manifestContext();
      if (parseBoolean(commandOption(input, 'write'), false)) {
        return manager.manifest.write(context, {
          path: commandOption(input, 'path'),
          signingKey: parseBoolean(commandOption(input, 'sign'), false)
            ? process.env.HTTP_STUDIO_MANIFEST_HMAC_KEY
            : null,
        });
      }
      return manager.manifest.build(context);
    },
  }));
  commands.push(command(manager, {
    signature: 'http:manifest:verify {--required} {--compare-current} {--path=}',
    description: 'Verify the HTTP Studio manifest.',
    async run(input) {
      return manager.manifest.verify({
        required: parseBoolean(commandOption(input, 'required'), manager.settings.manifest.required),
        compareCurrent: parseBoolean(commandOption(input, 'compare-current'), false),
        path: commandOption(input, 'path'),
        context: await manager.manifestContext(),
        signingKey: process.env.HTTP_STUDIO_MANIFEST_HMAC_KEY || null,
        requireSignature: manager.settings.manifest.requireSignature,
      });
    },
  }));
  commands.push(command(manager, {
    signature: 'http:manifest:diff {--path=}',
    description: 'Diff the stored and current HTTP Studio manifests.',
    async run(input) {
      return manager.manifest.diff({
        path: commandOption(input, 'path'),
        context: await manager.manifestContext(),
      });
    },
  }));
  commands.push(command(manager, {
    signature: 'http:manifest:fingerprint',
    description: 'Print deterministic HTTP contract fingerprints.',
    async run() {
      const manifest = await manager.manifest.build(await manager.manifestContext());
      const client = await manager.clientManifest();
      return { buildId: manifest.buildId, client: client.fingerprint };
    },
  }));

  commands.push(command(manager, {
    signature: 'http:client-manifest:build {--write} {--path=}',
    description: 'Build the browser/service HTTP route manifest.',
    destructive: true,
    remoteAllowed: false,
    async run(input) {
      return parseBoolean(commandOption(input, 'write'), false)
        ? manager.writeClientManifest({ path: commandOption(input, 'path') })
        : manager.clientManifest();
    },
  }));
  commands.push(command(manager, {
    signature: 'http:client-manifest:verify {--path=}',
    description: 'Verify a generated HTTP client manifest.',
    async run(input) {
      const file = commandOption(input, 'path', manager.settings.manifest.clientPath);
      const current = await manager.clientManifest();
      const stored = await readJson(file, null);
      return {
        ok: Boolean(stored && (stored.fingerprint === current.fingerprint || stored.default?.fingerprint === current.fingerprint)),
        path: file,
        stored: stored?.fingerprint || stored?.default?.fingerprint || null,
        current: current.fingerprint,
      };
    },
  }));
  commands.push(command(manager, {
    signature: 'http:client-manifest:diff {--path=}',
    description: 'Diff generated and current HTTP client manifests.',
    async run(input) {
      const current = await manager.clientManifest();
      const stored = await readJson(commandOption(input, 'path', manager.settings.manifest.clientPath), null);
      return {
        ok: stored?.fingerprint === current.fingerprint,
        before: stored?.fingerprint || null,
        after: current.fingerprint,
      };
    },
  }));

  commands.push(command(manager, {
    signature: 'http:openapi:build {--write} {--path=} {--title=} {--version=}',
    description: 'Build the OpenAPI 3.1 contract document.',
    destructive: true,
    remoteAllowed: false,
    async run(input) {
      const options = {
        path: commandOption(input, 'path'),
        title: commandOption(input, 'title'),
        version: commandOption(input, 'version'),
      };
      return parseBoolean(commandOption(input, 'write'), false)
        ? manager.writeOpenApi(options)
        : manager.openApi(options);
    },
  }));
  commands.push(command(manager, {
    signature: 'http:openapi:verify {--path=}',
    description: 'Verify generated OpenAPI output against current contracts.',
    async run(input) {
      const current = await manager.openApi();
      const stored = await readJson(commandOption(input, 'path', manager.settings.openapi.path), null);
      return {
        ok: Boolean(stored && sha256(stableStringify(stored)) === sha256(stableStringify(current))),
        stored: stored ? sha256(stableStringify(stored)) : null,
        current: sha256(stableStringify(current)),
      };
    },
  }));
  commands.push(command(manager, {
    signature: 'http:openapi:diff {--path=}',
    description: 'Diff stored and current OpenAPI documents.',
    async run(input) {
      const current = await manager.openApi();
      const stored = await readJson(commandOption(input, 'path', manager.settings.openapi.path), null);
      return {
        ok: Boolean(stored && sha256(stableStringify(stored)) === sha256(stableStringify(current))),
        before: stored ? sha256(stableStringify(stored)) : null,
        after: sha256(stableStringify(current)),
        paths: { before: Object.keys(stored?.paths || {}).length, after: Object.keys(current.paths || {}).length },
      };
    },
  }));
  commands.push(command(manager, {
    signature: 'http:sdk:build {--write} {--path=} {--class=}',
    description: 'Build a zero-dependency ESM HTTP client SDK.',
    destructive: true,
    remoteAllowed: false,
    async run(input) {
      const options = { path: commandOption(input, 'path'), className: commandOption(input, 'class') };
      return parseBoolean(commandOption(input, 'write'), false)
        ? manager.writeSdk(options)
        : { source: await manager.sdk(options) };
    },
  }));

  const analyses = [
    ['http:validate', 'contract', 'Validate HTTP definitions and contracts.'],
    ['http:lint', 'contract', 'Lint HTTP definitions.'],
    ['http:security', 'security', 'Analyze HTTP security posture.'],
    ['http:cors:doctor', 'cors', 'Diagnose HTTP CORS policy.'],
    ['http:csrf:doctor', 'csrf', 'Diagnose HTTP CSRF policy.'],
    ['http:proxy:doctor', 'proxy', 'Diagnose trusted proxy and HSTS configuration.'],
    ['http:headers:doctor', 'security', 'Diagnose HTTP security headers.'],
    ['http:rate-limit:doctor', 'performance', 'Diagnose HTTP rate limits and cardinality.'],
    ['http:idempotency:doctor', 'idempotency', 'Diagnose HTTP idempotency policy.'],
    ['http:cache:doctor', 'cache', 'Diagnose HTTP representation caching.'],
    ['http:stream:doctor', 'streaming', 'Diagnose HTTP streaming contracts.'],
    ['http:sse:doctor', 'streaming', 'Diagnose Server-Sent Events contracts.'],
    ['http:upload:doctor', 'upload', 'Diagnose HTTP uploads.'],
    ['http:download:doctor', 'security', 'Diagnose HTTP downloads.'],
    ['http:webhook:doctor', 'webhook', 'Diagnose HTTP webhook contracts.'],
    ['http:client:doctor', 'parity', 'Diagnose browser/service client parity.'],
    ['http:axios:doctor', 'integrations', 'Diagnose RawNode Axios integration.'],
    ['http:runtime:doctor', 'runtime', 'Inspect existing HTTP runtime bindings without starting a listener.'],
    ['http:routes:doctor', 'parity', 'Diagnose HTTP route contracts.'],
    ['http:events:doctor', 'integrations', 'Diagnose RawNode Events integration.'],
    ['http:cache-integration:doctor', 'integrations', 'Diagnose RawNode Cache integration.'],
    ['http:security-integration:doctor', 'integrations', 'Diagnose RawNode Security integration.'],
    ['http:view:doctor', 'integrations', 'Diagnose RawNode View integration.'],
    ['http:sdspa:doctor', 'integrations', 'Diagnose RawNode SDSPA integration.'],
    ['http:live:doctor', 'integrations', 'Diagnose RawNode Live integration.'],
    ['http:websocket:doctor', 'integrations', 'Diagnose RawNode WebSocket integration.'],
    ['http:unified:doctor', 'integrations', 'Diagnose RawNode Unified integration.'],
    ['http:environment:doctor', 'environment', 'Diagnose HTTP environment configuration.'],
    ['http:performance:doctor', 'performance', 'Diagnose HTTP performance budgets.'],
    ['http:dependency:doctor', 'dependencies', 'Diagnose HTTP definition dependencies.'],
  ];
  for (const item of analyses) commands.push(analysisCommand(manager, ...item));

  const simulations = [
    ['http:simulate:request', 'request', 'Simulate an in-memory HTTP request.'],
    ['http:simulate:timeout', 'timeout', 'Simulate an HTTP route deadline.'],
    ['http:simulate:abort', 'abort', 'Simulate a client-aborted request.'],
    ['http:simulate:body-limit', 'body-limit', 'Simulate HTTP request-body rejection.'],
    ['http:simulate:slow-client', 'slow-client', 'Simulate a slow HTTP client.'],
    ['http:simulate:sse-disconnect', 'sse-disconnect', 'Simulate SSE disconnect cleanup.'],
    ['http:simulate:stream-backpressure', 'stream-backpressure', 'Simulate HTTP stream backpressure.'],
    ['http:simulate:upload', 'upload', 'Simulate bounded multipart upload behavior.'],
    ['http:simulate:webhook-replay', 'webhook-replay', 'Simulate webhook replay rejection.'],
    ['http:simulate:cache-stampede', 'cache-stampede', 'Simulate single-flight cache loading.'],
    ['http:simulate:cors-preflight', 'cors-preflight', 'Simulate a CORS preflight.'],
    ['http:simulate:retry', 'retry', 'Simulate outbound HTTP retries.'],
    ['http:simulate:circuit-breaker', 'circuit-breaker', 'Simulate an outbound circuit breaker.'],
  ];
  for (const item of simulations) commands.push(simulationCommand(manager, ...item));

  commands.push(command(manager, {
    signature: 'http:story:show {id}',
    description: 'Show one HTTP story.',
    async run(input) { return manager.show(commandArgument(input, 'id'), 'story'); },
  }));
  commands.push(command(manager, {
    signature: 'http:scenario:run {id}',
    description: 'Run a deterministic HTTP scenario.',
    async run(input) {
      await manager.ensureDefinitions();
      return manager.scenarioRunner.run(manager.registry.require(commandArgument(input, 'id'), 'scenario'));
    },
  }));
  commands.push(command(manager, {
    signature: 'http:snapshot {id} {--update}',
    description: 'Compare or update an HTTP scenario snapshot.',
    destructive: true,
    remoteAllowed: false,
    async run(input) {
      const id = commandArgument(input, 'id');
      await manager.ensureDefinitions();
      const result = await manager.scenarioRunner.run(manager.registry.require(id, 'scenario'));
      return parseBoolean(commandOption(input, 'update'), false)
        ? manager.snapshots.update(id, result)
        : manager.snapshots.compare(id, result);
    },
  }));

  commands.push(command(manager, {
    signature: 'http:protocol:plan {--previous=} {--current=}',
    description: 'Plan HTTP protocol evolution.',
    async run(input) {
      return manager.protocolPlan(
        parseJson(commandOption(input, 'previous'), { definitions: [] }),
        parseJson(commandOption(input, 'current'), await manager.contract()),
      );
    },
  }));
  commands.push(command(manager, {
    signature: 'http:protocol:deprecations',
    description: 'List deprecated HTTP definitions.',
    async run() {
      return { definitions: (await manager.catalog()).filter((entry) => entry.metadata?.deprecated === true) };
    },
  }));
  commands.push(command(manager, {
    signature: 'http:protocol:client-matrix',
    description: 'Build an HTTP client compatibility matrix.',
    async run() {
      const client = await manager.clientManifest();
      return { routes: client.routes.map((route) => ({ name: route.name, version: route.metadata?.contractVersion || null })) };
    },
  }));

  for (const [signature, options, description] of [
    ['http:release:plan', { requireManifest: false, compareCurrent: true }, 'Build a non-mutating HTTP release plan.'],
    ['http:release:gate', { requireManifest: true, compareCurrent: true }, 'Evaluate the production HTTP release gate.'],
    ['http:release:report', { requireManifest: false, compareCurrent: true }, 'Build a consolidated HTTP release report.'],
  ]) {
    commands.push(command(manager, {
      signature,
      description,
      async run() {
        const value = await manager.release(options);
        return signature.endsWith(':report') ? { title: 'RawNode HTTP Studio Release Report', ...value } : value;
      },
    }));
  }
  commands.push(command(manager, {
    signature: 'http:release:evidence',
    description: 'Build redacted HTTP release evidence.',
    async run() {
      const value = await manager.release({ requireManifest: false });
      return { ok: value.ok, blockers: value.blockers, warnings: value.warnings, generatedAt: new Date().toISOString() };
    },
  }));

  const reports = [
    ['http:studio:snapshot', async () => manager.snapshot()],
    ['http:studio:config', async () => manager.settings],
    ['http:studio:source', async () => manager.sources()],
    ['http:studio:fingerprint', async () => ({ contract: sha256(stableStringify(await manager.contract())), client: (await manager.clientManifest()).fingerprint })],
    ['http:studio:security', async () => (await manager.analyses({ refresh: true })).security],
    ['http:studio:cors', async () => (await manager.analyses({ refresh: true })).cors],
    ['http:studio:csrf', async () => (await manager.analyses({ refresh: true })).csrf],
    ['http:studio:proxy', async () => (await manager.analyses({ refresh: true })).proxy],
    ['http:studio:idempotency', async () => (await manager.analyses({ refresh: true })).idempotency],
    ['http:studio:cache', async () => (await manager.analyses({ refresh: true })).cache],
    ['http:studio:streaming', async () => (await manager.analyses({ refresh: true })).streaming],
    ['http:analysis:uploads', async () => (await manager.analyses({ refresh: true })).upload],
    ['http:analysis:webhooks', async () => (await manager.analyses({ refresh: true })).webhook],
    ['http:studio:performance', async () => (await manager.analyses({ refresh: true })).performance],
    ['http:studio:environment', async () => (await manager.analyses({ refresh: true })).environment],
    ['http:studio:integrations:status', async () => manager.integrationAnalyzer.analyze()],
    ['http:studio:runtime', async () => manager.runtimeSnapshot()],
    ['http:studio:routes', async () => manager.serverGraph()],
    ['http:studio:client-routes', async () => manager.clientGraph()],
    ['http:studio:openapi', async () => manager.openApi()],
    ['http:studio:sdk', async () => ({ source: await manager.sdk() })],
    ['http:studio:documentation', async () => ({ content: await manager.documentation() })],
    ['http:studio:capacity', async () => manager.capacity()],
  ];
  for (const [signature, run] of reports) {
    commands.push(reportCommand(manager, signature, `Inspect ${signature.replaceAll(':', ' ')}.`, run));
  }

  // More focused operational views keep the recursive Console tree expressive
  // without introducing another runtime or transport layer.
  const focused = [
    ['http:endpoints:public', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.security?.expose === true) })],
    ['http:endpoints:protected', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.auth?.required === true) })],
    ['http:endpoints:session', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.session === true) })],
    ['http:endpoints:stateless', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.session !== true) })],
    ['http:endpoints:mutations', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => ['POST','PUT','PATCH','DELETE'].includes(entry.method)) })],
    ['http:endpoints:idempotent', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.idempotency?.required === true) })],
    ['http:endpoints:cached', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.cache?.enabled === true) })],
    ['http:endpoints:streaming', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => ['stream','sse','ndjson'].includes(entry.response?.mode)) })],
    ['http:endpoints:webhooks', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.endpointKind === 'webhook') })],
    ['http:endpoints:uploads', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.endpointKind === 'upload') })],
    ['http:endpoints:downloads', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.endpointKind === 'download') })],
    ['http:endpoints:internal', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.endpointKind === 'internal') })],
    ['http:contracts:versions', async () => ({ versions: (await manager.catalog()).map((entry) => ({ id: entry.id, kind: entry.kind, version: entry.version })) })],
    ['http:contracts:deprecated', async () => ({ definitions: (await manager.catalog()).filter((entry) => entry.metadata?.deprecated === true) })],
    ['http:contracts:limits', async () => ({ endpoints: (await manager.catalog('endpoint')).map((entry) => ({ id: entry.id, request: entry.request?.maxBytes, response: entry.response?.maxBytes, timeoutMs: entry.timeoutMs })) })],
    ['http:contracts:auth', async () => ({ endpoints: (await manager.catalog('endpoint')).map((entry) => ({ id: entry.id, auth: entry.auth })) })],
    ['http:contracts:cache', async () => ({ endpoints: (await manager.catalog('endpoint')).filter((entry) => entry.cache?.enabled).map((entry) => ({ id: entry.id, cache: entry.cache })) })],
    ['http:contracts:idempotency', async () => ({ endpoints: (await manager.catalog('endpoint')).map((entry) => ({ id: entry.id, idempotency: entry.idempotency })) })],
    ['http:contracts:media-types', async () => ({ endpoints: (await manager.catalog('endpoint')).map((entry) => ({ id: entry.id, request: entry.request?.contentTypes || [], response: entry.response?.contentTypes || [] })) })],
    ['http:contracts:middleware', async () => ({ endpoints: (await manager.catalog('endpoint')).map((entry) => ({ id: entry.id, middleware: entry.middleware || [] })) })],
    ['http:clients:coverage', async () => manager.parity()],
    ['http:clients:routes', async () => manager.clientGraph()],
    ['http:clients:manifest', async () => manager.clientManifest()],
    ['http:clients:sdk', async () => ({ source: await manager.sdk() })],
    ['http:openapi:summary', async () => { const document = await manager.openApi(); return { title: document.info.title, version: document.info.version, paths: Object.keys(document.paths || {}).length }; }],
    ['http:openapi:paths', async () => ({ paths: (await manager.openApi()).paths })],
    ['http:openapi:security', async () => ({ securitySchemes: (await manager.openApi()).components?.securitySchemes || {} })],
    ['http:source:controllers', async () => ({ sources: (await manager.sources()).sources.filter((entry) => entry.kind === 'controller') })],
    ['http:source:middleware', async () => ({ sources: (await manager.sources()).sources.filter((entry) => entry.kind === 'middleware') })],
    ['http:source:routes', async () => ({ sources: (await manager.sources()).sources.filter((entry) => entry.kind === 'server-route') })],
    ['http:source:clients', async () => ({ sources: (await manager.sources()).sources.filter((entry) => entry.kind === 'browser-client') })],
    ['http:source:stories', async () => ({ sources: (await manager.sources()).sources.filter((entry) => entry.kind === 'story') })],
    ['http:source:scenarios', async () => ({ sources: (await manager.sources()).sources.filter((entry) => entry.kind === 'scenario') })],
    ['http:metrics:dimensions', async () => ({ allowed: ['route','method','status_class'], forbidden: ['request_id','user_id','tenant_id','raw_url','query_string','idempotency_key'] })],
    ['http:security:headers', async () => (await manager.analyses({ refresh: true })).security],
    ['http:security:cors', async () => (await manager.analyses({ refresh: true })).cors],
    ['http:security:csrf', async () => (await manager.analyses({ refresh: true })).csrf],
    ['http:security:proxy', async () => (await manager.analyses({ refresh: true })).proxy],
    ['http:security:webhooks', async () => (await manager.analyses({ refresh: true })).webhook],
    ['http:performance:capacity', async () => manager.capacity()],
    ['http:performance:streams', async () => (await manager.analyses({ refresh: true })).streaming],
    ['http:performance:caches', async () => (await manager.analyses({ refresh: true })).cache],
    ['http:performance:uploads', async () => (await manager.analyses({ refresh: true })).upload],
    ['http:lifecycle:ownership', async () => ({ listenerOwners: [], backgroundOwners: ['http:studio:watch'], transportAutoStartOwners: [], backgroundAutoStartOwners: [] })],
    ['http:lifecycle:transport-passivity', async () => ({ ok: true, listenerOwned: false, transportOwned: false, serverCreateOwned: false })],
  ];
  for (const [signature, run] of focused) {
    commands.push(reportCommand(manager, signature, `Inspect ${signature.replaceAll(':', ' ')}.`, run));
  }

  commands.push(command(manager, {
    signature: 'http:studio:watch {--debounce=} {--persistent} {--no-block}',
    description: 'Explicitly watch HTTP Studio source definitions.',
    processMode: 'long-running',
    allowBackgroundStart: true,
    remoteAllowed: false,
    async run(input, context) {
      const status = await manager.startWatch({
        debounceMs: parseInteger(commandOption(input, 'debounce'), 100, { min: 10 }),
        persistent: parseBoolean(commandOption(input, 'persistent'), false),
      });
      if (parseBoolean(commandOption(input, 'no-block'), false)) return status;
      await waitForAbort(signalOf(context));
      await manager.close();
      return { ...status, stopped: true };
    },
  }));

  return commands;
}

export default createHttpStudioCommands;
