'use strict';

import {
  commandArgument,
  commandOption,
  parseBoolean,
  parseInteger,
  parseJson,
  resolveService,
  stableStringify,
  writeAtomic,
} from '../support/index.js';

function signalOf(context) {
  return context?.signal
    || context?.abortSignal
    || context?.bootContext?.signal
    || null;
}

async function waitForAbort(signal) {
  if (!signal) return new Promise(() => {});
  if (signal.aborted) return;
  await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
}

class TcpStudioCommand {
  constructor(manager, definition) {
    this.manager = manager;
    Object.assign(this, {
      aliases: [],
      examples: [],
      outputFormats: ['ansi', 'plain', 'json'],
      processMode: 'finite',
      boot: 'application',
      bootProfile: 'application',
      requires: ['tcp.studio'],
      optional: ['logger'],
      destructive: false,
      remoteAllowed: true,
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundStart: false,
      allowBackgroundAutoStart: false,
      ...definition,
    });
    this.name = String(this.signature).trim().split(/\s+/)[0];
  }
  handle(input = {}, context = {}) { return this.run(input, context); }
  execute(input = {}, context = {}) { return this.run(input, context); }
}

function command(manager, definition) {
  return new TcpStudioCommand(manager, definition);
}

function generatorCommand(manager, name, kind, description) {
  return command(manager, {
    signature: `${name} {name} {--preset=} {--method=} {--path=} {--event=} {--connection=} {--with-client} {--with-presence} {--with-durability} {--with-recovery} {--with-stream} {--with-codec} {--with-events} {--with-tests} {--dry-run} {--diff} {--force} {--json}`,
    description,
    boot: 'none',
    bootProfile: 'none',
    requires: [],
    async run(input) {
      return manager.generate(kind, commandArgument(input, 'name'), {
        preset: commandOption(input, 'preset'),
        method: commandOption(input, 'method'),
        path: commandOption(input, 'path'),
        event: commandOption(input, 'event'),
        connection: commandOption(input, 'connection'),
        withClient: parseBoolean(commandOption(input, 'with-client'), false),
        withPresence: parseBoolean(commandOption(input, 'with-presence'), false),
        withDurability: parseBoolean(commandOption(input, 'with-durability'), false),
        withRecovery: parseBoolean(commandOption(input, 'with-recovery'), false),
        withStream: parseBoolean(commandOption(input, 'with-stream'), false),
        withCodec: parseBoolean(commandOption(input, 'with-codec'), false),
        withEvents: parseBoolean(commandOption(input, 'with-events'), false),
        withTests: parseBoolean(commandOption(input, 'with-tests'), false),
        dryRun: parseBoolean(commandOption(input, 'dry-run'), false),
        diff: parseBoolean(commandOption(input, 'diff'), false),
        force: parseBoolean(commandOption(input, 'force'), false),
      });
    },
  });
}

function catalog(manager, signature, description, kind = null) {
  return command(manager, {
    signature,
    description,
    async run() { return { definitions: await manager.catalog(kind) }; },
  });
}

function analysis(manager, signature, description, key) {
  return command(manager, {
    signature,
    description,
    async run() { return (await manager.analyses())[key]; },
  });
}

function simulation(manager, name, type, description) {
  return command(manager, {
    signature: `${name} {--options=}`,
    description,
    async run(input) {
      return manager.simulate(type, parseJson(commandOption(input, 'options'), {}));
    },
  });
}

export function createTcpStudioCommands(manager) {
  const commands = [];

  const generators = [
    ['make:tcp-application', 'application', 'Generate a TCP application definition.'],
    ['make:tcp-realtime-app', 'realtime-app', 'Generate a complete TCP server/service-client application.'],
    ['make:tcp-rpc', 'rpc', 'Generate a TCP RPC definition.'],
    ['make:tcp-command', 'command', 'Generate a client-to-server TCP command.'],
    ['make:tcp-event', 'event', 'Generate a TCP event definition.'],
    ['make:tcp-broadcast', 'broadcast', 'Generate a server-to-client TCP broadcast.'],
    ['make:tcp-stream', 'stream', 'Generate a bounded TCP stream definition.'],
    ['make:tcp-contract', 'contract', 'Generate a TCP request/response contract.'],
    ['make:tcp-room', 'room', 'Generate a TCP room definition.'],
    ['make:tcp-presence', 'presence', 'Generate a TCP presence definition.'],
    ['make:tcp-durable-channel', 'durability', 'Generate a durable Redis Stream channel.'],
    ['make:tcp-recovery', 'recovery', 'Generate a TCP recovery definition.'],
    ['make:tcp-codec', 'codec', 'Generate a TCP codec definition.'],
    ['make:tcp-client', 'client', 'Generate an application-owned TCP client definition.'],
    ['make:tcp-client-application', 'client-application', 'Generate a service-client TCP application.'],
    ['make:tcp-client-router', 'client-router', 'Generate a ClientTcpRouter module.'],
    ['make:tcp-client-route', 'client-route', 'Generate a service-client route module.'],
    ['make:tcp-client-controller', 'client-controller', 'Generate a TCP service-client controller.'],
    ['make:tcp-client-middleware', 'client-middleware', 'Generate TCP service-client middleware.'],
    ['make:tcp-controller', 'controller', 'Generate a TCP server controller.'],
    ['make:tcp-story', 'story', 'Generate a deterministic TCP story.'],
    ['make:tcp-scenario', 'scenario', 'Generate a deterministic TCP scenario.'],
    ['make:tcp-integration', 'integration', 'Generate a TCP integration definition.'],
    ['make:tcp-feature', 'feature', 'Generate a complete TCP feature transaction.'],
    ['make:tcp-test', 'test', 'Generate a TCP Studio test.'],
  ];
  for (const [name, kind, description] of generators) {
    commands.push(generatorCommand(manager, name, kind, description));
  }

  commands.push(command(manager, {
    signature: 'tcp:studio:doctor {--strict} {--refresh} {--require-manifest} {--compare-current}',
    description: 'Diagnose TCP Studio contracts, parity, runtime, integrations, and manifest.',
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
    signature: 'tcp:studio:refresh',
    description: 'Rediscover TCP Studio definitions.',
    destructive: true,
    remoteAllowed: false,
    async run() { await manager.ensureDefinitions({ refresh: true }); return { ok: true, definitions: manager.registry.all().length }; },
  }));

  const catalogs = [
    ['tcp:studio:catalog', null, 'List every TCP Studio definition.'],
    ['tcp:studio:applications', 'application', 'List TCP application definitions.'],
    ['tcp:studio:operations', null, 'List TCP operation definitions.'],
    ['tcp:studio:rpc', 'rpc', 'List TCP RPC definitions.'],
    ['tcp:studio:commands', 'command', 'List TCP command definitions.'],
    ['tcp:studio:events', 'event', 'List TCP event definitions.'],
    ['tcp:studio:broadcasts', 'broadcast', 'List TCP broadcast definitions.'],
    ['tcp:studio:streams', 'stream', 'List TCP stream definitions.'],
    ['tcp:studio:rooms', 'room', 'List TCP room definitions.'],
    ['tcp:studio:presence', 'presence', 'List TCP presence definitions.'],
    ['tcp:studio:contracts', 'contract', 'List TCP data contracts.'],
    ['tcp:studio:durability', 'durability', 'List TCP durability definitions.'],
    ['tcp:studio:recovery', 'recovery', 'List TCP recovery definitions.'],
    ['tcp:studio:codecs', 'codec', 'List TCP codec definitions.'],
    ['tcp:studio:clients', 'client-application', 'List TCP service-client applications.'],
    ['tcp:studio:integrations', 'integration', 'List TCP integration definitions.'],
    ['tcp:stories', 'story', 'List TCP stories.'],
    ['tcp:scenarios', 'scenario', 'List TCP scenarios.'],
  ];
  for (const [signature, kind, description] of catalogs) {
    commands.push(catalog(manager, signature, description, kind));
  }

  commands.push(command(manager, {
    signature: 'tcp:studio:show {id} {--kind=}',
    description: 'Inspect one TCP Studio definition.',
    async run(input) { return manager.show(commandArgument(input, 'id'), commandOption(input, 'kind', null)); },
  }));

  commands.push(command(manager, {
    signature: 'tcp:contract:compile',
    description: 'Compile the canonical TCP contract document.',
    async run() { return manager.contract(); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:contract:show {id}',
    description: 'Show one TCP operation contract.',
    async run(input) { return manager.show(commandArgument(input, 'id')); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:contract:diff',
    description: 'Compare stored and current TCP contracts.',
    async run() { return manager.manifest.diff(await manager.manifest.build({ profile: manager.settings.profile })); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:contract:compatibility {--previous=} {--current=}',
    description: 'Evaluate TCP protocol compatibility.',
    async run(input) {
      const previous = parseJson(commandOption(input, 'previous'), { operations: [] });
      const current = parseJson(commandOption(input, 'current'), await manager.contract());
      return manager.protocolPlanner.plan(previous, current);
    },
  }));

  commands.push(command(manager, {
    signature: 'tcp:studio:graph',
    description: 'Compile the TCP definition and route graph.',
    async run() { return manager.graph(); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:studio:dependencies',
    description: 'Inspect TCP dependency graph cycles.',
    async run() { return manager.graphAnalyzer.analyze(await manager.graph()); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:studio:references {id?}',
    description: 'Inspect TCP definition references.',
    async run(input) {
      const id = commandArgument(input, 'id', null);
      const graph = await manager.graph();
      return id ? { id, edges: graph.edges.filter((edge) => edge.from.includes(id) || edge.to.includes(id)) } : graph;
    },
  }));
  commands.push(command(manager, {
    signature: 'tcp:studio:parity',
    description: 'Validate TCP server/service-client contract parity.',
    async run() { return manager.parity(); },
  }));

  commands.push(command(manager, {
    signature: 'tcp:client-manifest:build {--write} {--path=} {--format=}',
    description: 'Build the deterministic TCP service-client manifest.',
    async run(input) {
      const manifest = await manager.clientManifest();
      if (!parseBoolean(commandOption(input, 'write'), false)) return manifest;
      const target = commandOption(input, 'path') || 'resources/clients/tcp/generated/routes.manifest.js';
      const format = commandOption(input, 'format') || 'esm';
      const absolute = manager.generator.target(target);
      await writeAtomic(absolute, manager.clientCompiler.render(manifest, format), { mode: 0o644 });
      return { ok: true, path: target, fingerprint: manifest.fingerprint, bytes: manifest.bytes };
    },
  }));
  commands.push(command(manager, {
    signature: 'tcp:client-manifest:verify',
    description: 'Verify TCP service-client parity.',
    async run() { return manager.parity(); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:client-manifest:diff',
    description: 'Show the current TCP service-client fingerprint.',
    async run() { const manifest = await manager.clientManifest(); return { fingerprint: manifest.fingerprint, routes: manifest.routes.length }; },
  }));

  commands.push(command(manager, {
    signature: 'tcp:manifest:build {--write} {--sign}',
    description: 'Build the deterministic source-free TCP Studio manifest.',
    async run(input) {
      const manifest = await manager.manifest.build({ profile: manager.settings.profile });
      return parseBoolean(commandOption(input, 'write'), false)
        ? manager.manifest.write(manifest, { sign: parseBoolean(commandOption(input, 'sign'), false) })
        : manifest;
    },
  }));
  commands.push(command(manager, {
    signature: 'tcp:manifest:verify {--required} {--compare-current}',
    description: 'Verify the stored TCP Studio manifest.',
    async run(input) {
      return manager.manifest.verify({
        required: parseBoolean(commandOption(input, 'required'), manager.settings.manifest.required),
        requireSignature: manager.settings.manifest.requireSignature,
        expected: parseBoolean(commandOption(input, 'compare-current'), false) ? await manager.manifest.build({ profile: manager.settings.profile }) : null,
      });
    },
  }));
  commands.push(command(manager, {
    signature: 'tcp:manifest:diff',
    description: 'Compare the stored and current TCP Studio manifests.',
    async run() { return manager.manifest.diff(await manager.manifest.build({ profile: manager.settings.profile })); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:manifest:fingerprint',
    description: 'Print the current TCP Studio build fingerprint.',
    async run() { const manifest = await manager.manifest.build({ profile: manager.settings.profile }); return { buildId: manifest.buildId, bytes: manifest.bytes }; },
  }));
  commands.push(command(manager, {
    signature: 'tcp:manifest:inspect',
    description: 'Inspect the stored TCP Studio manifest.',
    async run() { return manager.manifest.load(); },
  }));

  commands.push(command(manager, {
    signature: 'tcp:validate {--strict} {--refresh}',
    description: 'Validate TCP contracts, security, delivery, parity, and environment.',
    async run(input) { return manager.validate({ strict: parseBoolean(commandOption(input, 'strict'), manager.settings.strict), refresh: parseBoolean(commandOption(input, 'refresh'), false) }); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:lint',
    description: 'Run strict TCP Studio linting.',
    async run() { return manager.validate({ strict: true }); },
  }));

  const analysisCommands = [
    ['tcp:security', 'security', 'Audit TCP authentication, authorization, TLS, and proxy posture.'],
    ['tcp:ack:doctor', 'delivery', 'Diagnose TCP acknowledgement contracts.'],
    ['tcp:deadline:doctor', 'delivery', 'Diagnose TCP deadlines and timeout compatibility.'],
    ['tcp:idempotency:doctor', 'contract', 'Diagnose TCP idempotency contracts.'],
    ['tcp:backpressure:doctor', 'backpressure', 'Diagnose TCP backpressure contracts.'],
    ['tcp:durability:doctor', 'durability', 'Diagnose TCP durable-delivery contracts.'],
    ['tcp:presence:doctor', 'contract', 'Diagnose TCP presence contracts.'],
    ['tcp:recovery:doctor', 'delivery', 'Diagnose TCP reconnect and recovery contracts.'],
    ['tcp:codec:doctor', 'contract', 'Diagnose TCP codec contracts.'],
    ['tcp:compression:doctor', 'environment', 'Diagnose TCP compression bounds.'],
    ['tcp:tls:doctor', 'security', 'Diagnose TCP TLS posture.'],
    ['tcp:mtls:doctor', 'security', 'Diagnose TCP mTLS posture.'],
    ['tcp:proxy:doctor', 'security', 'Diagnose TCP PROXY protocol and trusted upstream posture.'],
    ['tcp:cluster:doctor', 'delivery', 'Diagnose TCP cluster-delivery contracts.'],
  ];
  for (const [signature, key, description] of analysisCommands) {
    commands.push(analysis(manager, signature, description, key));
  }

  const simulations = [
    ['tcp:simulate:rpc', 'rpc', 'Simulate a TCP RPC exchange without a listener.'],
    ['tcp:simulate:ack', 'ack', 'Simulate TCP acknowledgement timing.'],
    ['tcp:simulate:fragmentation', 'fragmentation', 'Simulate fragmented TCP ingress.'],
    ['tcp:simulate:sticky-packets', 'sticky-packets', 'Simulate multiple frames arriving in one TCP read.'],
    ['tcp:simulate:slow-consumer', 'slow-consumer', 'Simulate a slow TCP consumer.'],
    ['tcp:simulate:backpressure', 'backpressure', 'Simulate bounded TCP backpressure.'],
    ['tcp:simulate:half-open', 'half-open', 'Simulate a half-open TCP connection.'],
    ['tcp:simulate:disconnect', 'disconnect', 'Simulate TCP outcome-unknown disconnect semantics.'],
    ['tcp:simulate:reconnect', 'reconnect', 'Simulate TCP reconnect recovery.'],
    ['tcp:simulate:cluster', 'cluster', 'Simulate TCP cluster deduplication.'],
    ['tcp:simulate:presence', 'presence', 'Simulate TCP presence heartbeat and TTL coherence.'],
    ['tcp:simulate:durability', 'durability', 'Simulate TCP durable delivery.'],
    ['tcp:simulate:dead-letter', 'dead-letter', 'Simulate TCP dead-letter escalation.'],
    ['tcp:simulate:corruption', 'corruption', 'Simulate TCP frame corruption detection.'],
    ['tcp:simulate:compression-bomb', 'compression-bomb', 'Simulate TCP compression-ratio enforcement.'],
  ];
  for (const [name, type, description] of simulations) commands.push(simulation(manager, name, type, description));

  commands.push(command(manager, {
    signature: 'tcp:story:show {id}',
    description: 'Show one TCP story.',
    async run(input) { return manager.show(commandArgument(input, 'id'), 'story'); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:scenario:run {id}',
    description: 'Run a deterministic TCP scenario.',
    async run(input) {
      await manager.ensureDefinitions();
      const entry = manager.registry.require(commandArgument(input, 'id'), 'scenario');
      return manager.scenarioRunner.run(entry);
    },
  }));
  commands.push(command(manager, {
    signature: 'tcp:snapshot {id} {--update}',
    description: 'Compare or update a TCP scenario snapshot.',
    destructive: true,
    remoteAllowed: false,
    async run(input) {
      const id = commandArgument(input, 'id');
      await manager.ensureDefinitions();
      const entry = manager.registry.require(id, 'scenario');
      const result = await manager.scenarioRunner.run(entry);
      return parseBoolean(commandOption(input, 'update'), false)
        ? manager.snapshots.update(id, result)
        : manager.snapshots.compare(id, result);
    },
  }));

  commands.push(command(manager, {
    signature: 'tcp:capacity:plan',
    description: 'Build a bounded TCP capacity plan.',
    async run() { return manager.capacity(); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:drain:plan',
    description: 'Build a graceful TCP drain plan.',
    async run() { return manager.drainPlan(); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:protocol:plan {--previous=} {--current=}',
    description: 'Plan TCP protocol evolution.',
    async run(input) { return manager.protocolPlanner.plan(parseJson(commandOption(input, 'previous'), { operations: [] }), parseJson(commandOption(input, 'current'), await manager.contract())); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:protocol:deprecations',
    description: 'List deprecated TCP definitions.',
    async run() { return { definitions: (await manager.catalog()).filter((entry) => entry.metadata?.deprecated === true) }; },
  }));

  commands.push(command(manager, {
    signature: 'tcp:release:plan',
    description: 'Build a non-mutating TCP release plan.',
    async run() { return manager.release({ requireManifest: false, compareCurrent: true }); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:release:gate',
    description: 'Evaluate the production TCP release gate.',
    async run() { return manager.release({ requireManifest: true, compareCurrent: true }); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:release:report',
    description: 'Build a consolidated TCP release report.',
    async run() { return { title: 'RawNode TCP Studio Release Report', ...(await manager.release({ requireManifest: false })) }; },
  }));
  commands.push(command(manager, {
    signature: 'tcp:release:evidence',
    description: 'Build redacted TCP release evidence.',
    async run() { const value = await manager.release({ requireManifest: false }); return { ok: value.ok, blockers: value.blockers, generatedAt: new Date().toISOString() }; },
  }));

  commands.push(command(manager, {
    signature: 'tcp:runtime:snapshot',
    description: 'Inspect the provider-owned TCP runtime without creating transports.',
    async run() { return manager.runtimeSnapshot(); },
  }));
  commands.push(command(manager, {
    signature: 'tcp:studio:http:bridge {--prefix=}',
    description: 'Register read-only TCP Studio routes on an existing HTTP router.',
    async run(input) {
      const router = resolveService(manager.app, 'router', null, { passive: true }) || resolveService(manager.app, 'routes.http', null, { passive: true });
      return manager.httpBridge.register(router, { prefix: commandOption(input, 'prefix') });
    },
  }));

  for (const name of ['events','redis','cache','security','unified','routes','microservice','mongo','validator']) {
    commands.push(command(manager, {
      signature: `tcp:${name}:doctor`,
      description: `Diagnose RawNode ${name} integration with TCP Studio.`,
      async run() { return manager.integrationAnalyzer.probe(name); },
    }));
  }

  commands.push(command(manager, {
    signature: 'tcp:studio:watch {--debounce=} {--persistent} {--no-block}',
    description: 'Explicitly watch TCP Studio source definitions.',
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

  // Dense operational aliases and reports remain finite and transport-passive.
  const finiteReports = [
    ['tcp:studio:snapshot', async () => ({ doctor: await manager.doctor(), catalog: await manager.catalog(), integrations: manager.integrationAnalyzer.all() })],
    ['tcp:studio:metrics', async () => (await manager.runtimeSnapshot()).metrics || { available: false }],
    ['tcp:studio:health', async () => (await manager.runtimeSnapshot()).health || { available: false }],
    ['tcp:studio:readiness', async () => (await manager.runtimeSnapshot()).readiness || { available: false }],
    ['tcp:studio:config', async () => manager.settings],
    ['tcp:studio:source', async () => manager.sourceDiscovery.discover()],
    ['tcp:studio:fingerprint', async () => ({ contract: (await manager.contract()).fingerprint, client: (await manager.clientManifest()).fingerprint })],
    ['tcp:studio:delivery', async () => (await manager.analyses()).delivery],
    ['tcp:studio:backpressure', async () => (await manager.analyses()).backpressure],
    ['tcp:studio:security', async () => (await manager.analyses()).security],
  ];
  for (const [signature, run] of finiteReports) commands.push(command(manager, { signature, description: `Inspect ${signature.replaceAll(':',' ')}.`, run }));

  return commands;
}

export default createTcpStudioCommands;
