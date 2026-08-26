'use strict';

import {
  commandArgument,
  commandOption,
  parseBoolean,
  parseInteger,
  parseJson,
  resolveInside,
  resolveService,
  writeAtomic,
} from '../support/index.js';

function signalOf(context) {
  return context?.signal || context?.abortSignal || context?.bootContext?.signal || null;
}
async function waitForAbort(signal) {
  if (!signal) return new Promise(() => {});
  if (signal.aborted) return;
  await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
}

class UdpStudioCommand {
  constructor(manager, definition) {
    this.manager = manager;
    Object.assign(this, {
      aliases: [],
      examples: [],
      outputFormats: ['ansi', 'plain', 'json'],
      processMode: 'finite',
      boot: 'application',
      bootProfile: 'application',
      requires: ['udp.studio'],
      optional: ['logger'],
      destructive: false,
      remoteAllowed: true,
      allowSocketCreate: false,
      allowBind: false,
      allowConnect: false,
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundStart: false,
      allowBackgroundAutoStart: false,
      allowControlPlaneListener: false,
      ...definition,
    });
    this.name = String(this.signature).trim().split(/\s+/)[0];
  }
  handle(input = {}, context = {}) { return this.run(input, context); }
  execute(input = {}, context = {}) { return this.run(input, context); }
}

const command = (manager, definition) => new UdpStudioCommand(manager, definition);

function generatorCommand(manager, name, kind, description) {
  return command(manager, {
    signature: `${name} {name} {--preset=} {--path=} {--with-client} {--with-presence} {--with-encryption} {--with-idempotency} {--with-durability} {--with-recovery} {--with-compression} {--with-codec} {--with-events} {--with-tests} {--dry-run} {--diff} {--force} {--json}`,
    description,
    boot: 'none',
    bootProfile: 'none',
    requires: [],
    async run(input) {
      return manager.generate(kind, commandArgument(input, 'name'), {
        preset: commandOption(input, 'preset'),
        path: commandOption(input, 'path'),
        withClient: parseBoolean(commandOption(input, 'with-client'), false),
        withPresence: parseBoolean(commandOption(input, 'with-presence'), false),
        withEncryption: parseBoolean(commandOption(input, 'with-encryption'), false),
        withIdempotency: parseBoolean(commandOption(input, 'with-idempotency'), false),
        withDurability: parseBoolean(commandOption(input, 'with-durability'), false),
        withRecovery: parseBoolean(commandOption(input, 'with-recovery'), false),
        withCompression: parseBoolean(commandOption(input, 'with-compression'), false),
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
    async run() { return (await manager.analyses())[key]; },
  });
}
function simulationCommand(manager, signature, type, description) {
  return command(manager, {
    signature: `${signature} {--options=}`,
    description,
    async run(input) { return manager.simulate(type, parseJson(commandOption(input, 'options'), {})); },
  });
}

export function createUdpStudioCommands(manager) {
  const commands = [];

  const generators = [
    ['make:udp-application', 'application', 'Generate a UDP application definition.'],
    ['make:udp-realtime-app', 'realtime-app', 'Generate a complete UDP server/device-client application.'],
    ['make:udp-datagram', 'datagram', 'Generate a best-effort UDP datagram definition.'],
    ['make:udp-command', 'command', 'Generate a correlated client-to-server UDP command.'],
    ['make:udp-query', 'query', 'Generate a correlated UDP query.'],
    ['make:udp-event', 'event', 'Generate a server-to-client UDP event.'],
    ['make:udp-broadcast', 'broadcast', 'Generate a server-to-client UDP broadcast.'],
    ['make:udp-peer-group', 'peer-group', 'Generate an application-level UDP peer-group definition.'],
    ['make:udp-room', 'peer-group', 'Generate a UDP peer group using the room-friendly alias.'],
    ['make:udp-presence', 'presence', 'Generate a bounded UDP presence definition.'],
    ['make:udp-contract', 'contract', 'Generate a UDP payload/response contract.'],
    ['make:udp-reliability', 'reliability', 'Generate a UDP reliability policy.'],
    ['make:udp-handshake-policy', 'handshake', 'Generate a cookie-handshake and anti-amplification policy.'],
    ['make:udp-encryption-policy', 'encryption', 'Generate a UDP AEAD and replay-protection policy.'],
    ['make:udp-compression-policy', 'compression', 'Generate a bounded UDP compression policy.'],
    ['make:udp-codec', 'codec', 'Generate a UDP codec definition.'],
    ['make:udp-durable-channel', 'durability', 'Generate a post-admission durable channel.'],
    ['make:udp-recovery', 'recovery', 'Generate a UDP recovery and outbox definition.'],
    ['make:udp-client', 'client', 'Generate a Node/native/device UDP client application.'],
    ['make:udp-client-application', 'client', 'Generate a service/device client application.'],
    ['make:udp-client-router', 'client-router', 'Generate a ClientUdpRouter module.'],
    ['make:udp-client-route', 'client-route', 'Generate a service-client UDP route module.'],
    ['make:udp-client-controller', 'client-controller', 'Generate a UDP client controller.'],
    ['make:udp-client-middleware', 'client-middleware', 'Generate UDP client middleware.'],
    ['make:udp-story', 'story', 'Generate a deterministic UDP story.'],
    ['make:udp-scenario', 'scenario', 'Generate a deterministic UDP scenario.'],
    ['make:udp-integration', 'integration', 'Generate a UDP integration definition.'],
    ['make:udp-feature', 'feature', 'Generate a complete UDP feature transaction.'],
    ['make:udp-test', 'test', 'Generate a UDP Studio test.'],
  ];
  for (const item of generators) commands.push(generatorCommand(manager, ...item));

  commands.push(command(manager, {
    signature: 'udp:studio:doctor {--strict} {--refresh} {--require-manifest} {--compare-current}',
    description: 'Diagnose UDP contracts, parity, security, reliability, runtime state, integrations, and manifest.',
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
    signature: 'udp:studio:refresh',
    description: 'Rediscover UDP Studio definitions.',
    destructive: true,
    remoteAllowed: false,
    async run() { await manager.ensureDefinitions({ refresh: true }); return { ok: true, definitions: manager.registry.all().length }; },
  }));

  const catalogs = [
    ['udp:studio:catalog', null, 'List every UDP Studio definition.'],
    ['udp:studio:applications', 'application', 'List UDP applications.'],
    ['udp:studio:operations', null, 'List UDP operations.'],
    ['udp:studio:datagrams', 'datagram', 'List best-effort UDP datagrams.'],
    ['udp:studio:commands', 'command', 'List UDP commands.'],
    ['udp:studio:queries', 'query', 'List UDP queries.'],
    ['udp:studio:events', 'event', 'List UDP events.'],
    ['udp:studio:broadcasts', 'broadcast', 'List UDP broadcasts.'],
    ['udp:studio:peer-groups', 'peer-group', 'List UDP peer groups.'],
    ['udp:studio:rooms', 'peer-group', 'List UDP peer groups using the room-friendly view.'],
    ['udp:studio:presence', 'presence', 'List UDP presence definitions.'],
    ['udp:studio:contracts', 'contract', 'List UDP payload contracts.'],
    ['udp:studio:reliability', 'reliability', 'List UDP reliability policies.'],
    ['udp:studio:handshakes', 'handshake', 'List UDP handshake policies.'],
    ['udp:studio:encryption', 'encryption', 'List UDP encryption policies.'],
    ['udp:studio:compression', 'compression', 'List UDP compression policies.'],
    ['udp:studio:codecs', 'codec', 'List UDP codec definitions.'],
    ['udp:studio:durability', 'durability', 'List UDP durability definitions.'],
    ['udp:studio:recovery', 'recovery', 'List UDP recovery definitions.'],
    ['udp:studio:clients', 'client-application', 'List UDP service/device clients.'],
    ['udp:studio:integrations', 'integration', 'List UDP integrations.'],
    ['udp:stories', 'story', 'List UDP stories.'],
    ['udp:scenarios', 'scenario', 'List UDP scenarios.'],
  ];
  for (const [signature, kind, description] of catalogs) commands.push(catalogCommand(manager, signature, kind, description));

  commands.push(command(manager, {
    signature: 'udp:studio:show {id} {--kind=}',
    description: 'Inspect one UDP Studio definition.',
    async run(input) { return manager.show(commandArgument(input, 'id'), commandOption(input, 'kind', null)); },
  }));

  const contractCommands = [
    ['udp:contract:compile', async () => manager.contract(), 'Compile the canonical UDP contract document.'],
    ['udp:studio:graph', async () => manager.graph(), 'Compile the UDP definition and server route graph.'],
    ['udp:studio:parity', async () => manager.parity(), 'Validate server/device-client UDP parity.'],
    ['udp:contract:diff', async () => manager.manifest.diff({ current: await manager.manifest.build(manager.manifestContext()) }), 'Compare stored and current UDP contracts.'],
    ['udp:manifest:inspect', async () => manager.manifest.read(), 'Inspect the stored UDP Studio manifest.'],
    ['udp:manifest:fingerprint', async () => { const value = await manager.manifest.build(manager.manifestContext()); return { buildId: value.buildId, fingerprint: value.buildId, bytes: value.bytes }; }, 'Print the current UDP Studio manifest fingerprint.'],
  ];
  for (const [signature, run, description] of contractCommands) commands.push(command(manager, { signature, description, run }));

  commands.push(command(manager, {
    signature: 'udp:contract:show {id}',
    description: 'Show one UDP operation contract.',
    async run(input) { return manager.show(commandArgument(input, 'id')); },
  }));
  commands.push(command(manager, {
    signature: 'udp:contract:compatibility {--previous=} {--current=}',
    description: 'Evaluate UDP protocol compatibility.',
    async run(input) {
      return manager.protocolPlanner.plan(
        parseJson(commandOption(input, 'previous'), { operations: [] }),
        parseJson(commandOption(input, 'current'), await manager.contract()),
      );
    },
  }));
  commands.push(command(manager, {
    signature: 'udp:studio:dependencies',
    description: 'Inspect UDP graph cycles and dependencies.',
    async run() { const graph = await manager.graph(); return manager.graphAnalyzer.analyze(manager.registry, { graph }); },
  }));
  commands.push(command(manager, {
    signature: 'udp:studio:references {id?}',
    description: 'Inspect UDP definition references.',
    async run(input) {
      const graph = await manager.graph();
      const id = commandArgument(input, 'id', null);
      return id ? { id, edges: graph.edges.filter((edge) => edge.from.includes(id) || edge.to.includes(id)) } : graph;
    },
  }));

  commands.push(command(manager, {
    signature: 'udp:client-manifest:build {--write} {--path=} {--format=}',
    description: 'Build the deterministic UDP service/device-client manifest.',
    async run(input) {
      const manifest = await manager.clientManifest();
      if (!parseBoolean(commandOption(input, 'write'), false)) return manifest;
      const target = commandOption(input, 'path') || 'resources/clients/udp/generated/routes.manifest.js';
      const absolute = resolveInside(manager.root, target, 'UDP client manifest path');
      await writeAtomic(absolute, manager.clientCompiler.render(manifest, commandOption(input, 'format') || 'esm'), { mode: 0o644 });
      return { ok: true, path: target, fingerprint: manifest.fingerprint, bytes: manifest.bytes };
    },
  }));
  commands.push(command(manager, { signature: 'udp:client-manifest:verify', description: 'Verify UDP service-client parity.', async run() { return manager.parity(); } }));
  commands.push(command(manager, { signature: 'udp:client-manifest:diff', description: 'Show the current UDP client fingerprint.', async run() { const manifest = await manager.clientManifest(); return { fingerprint: manifest.fingerprint, routes: manifest.routes.length }; } }));

  commands.push(command(manager, {
    signature: 'udp:manifest:build {--write} {--sign}',
    description: 'Build the deterministic source-free UDP Studio manifest.',
    async run(input) {
      const context = manager.manifestContext();
      if (!parseBoolean(commandOption(input, 'write'), false)) return manager.manifest.build(context);
      return manager.manifest.write(context, {
        signingKey: parseBoolean(commandOption(input, 'sign'), false) ? process.env.UDP_STUDIO_MANIFEST_HMAC_KEY : null,
      });
    },
  }));
  commands.push(command(manager, {
    signature: 'udp:manifest:verify {--required} {--compare-current}',
    description: 'Verify the stored UDP Studio manifest.',
    async run(input) {
      return manager.manifest.verify({
        required: parseBoolean(commandOption(input, 'required'), manager.settings.manifest.required),
        compareCurrent: parseBoolean(commandOption(input, 'compare-current'), false),
        context: manager.manifestContext(),
        signingKey: process.env.UDP_STUDIO_MANIFEST_HMAC_KEY || null,
      });
    },
  }));
  commands.push(command(manager, { signature: 'udp:manifest:diff', description: 'Compare stored and current UDP manifests.', async run() { return manager.manifest.diff({ current: await manager.manifest.build(manager.manifestContext()) }); } }));

  commands.push(command(manager, {
    signature: 'udp:validate {--strict} {--refresh}',
    description: 'Validate UDP contracts, security, reliability, parity, and environment.',
    async run(input) { return manager.validate({ strict: parseBoolean(commandOption(input, 'strict'), manager.settings.strict), refresh: parseBoolean(commandOption(input, 'refresh'), false) }); },
  }));
  commands.push(command(manager, { signature: 'udp:lint', description: 'Run strict UDP Studio linting.', async run() { return manager.validate({ strict: true }); } }));

  const analyses = [
    ['udp:security', 'security', 'Audit peer validation, encryption, replay, secrets, and payload capture.'],
    ['udp:handshake:doctor', 'security', 'Diagnose UDP cookie-handshake posture.'],
    ['udp:amplification:doctor', 'amplification', 'Diagnose anti-amplification bounds.'],
    ['udp:encryption:doctor', 'security', 'Diagnose UDP AEAD posture.'],
    ['udp:replay:doctor', 'security', 'Diagnose UDP replay policies.'],
    ['udp:reliability:doctor', 'reliability', 'Diagnose UDP reliable-session contracts.'],
    ['udp:fragmentation:doctor', 'fragmentation', 'Diagnose fragmentation bounds.'],
    ['udp:reassembly:doctor', 'reassembly', 'Diagnose reassembly limits and memory pressure.'],
    ['udp:ack:doctor', 'reliability', 'Diagnose acknowledgement and RTO contracts.'],
    ['udp:rto:doctor', 'reliability', 'Diagnose retransmission timing.'],
    ['udp:idempotency:doctor', 'contract', 'Diagnose idempotency contracts.'],
    ['udp:deadline:doctor', 'delivery', 'Diagnose operation deadlines.'],
    ['udp:backpressure:doctor', 'backpressure', 'Diagnose UDP queue and memory limits.'],
    ['udp:outbox:doctor', 'backpressure', 'Diagnose client outbox bounds.'],
    ['udp:durability:doctor', 'durability', 'Diagnose post-admission durability.'],
    ['udp:presence:doctor', 'contract', 'Diagnose UDP presence contracts.'],
    ['udp:cluster:doctor', 'environment', 'Diagnose UDP cluster configuration.'],
    ['udp:lease:doctor', 'environment', 'Diagnose Redis lease ownership.'],
    ['udp:codec:doctor', 'compatibility', 'Diagnose UDP codec compatibility.'],
    ['udp:compression:doctor', 'environment', 'Diagnose UDP compression bounds.'],
  ];
  for (const [signature, key, description] of analyses) commands.push(analysisCommand(manager, signature, key, description));

  const simulations = [
    ['udp:simulate:loss', 'loss', 'Simulate UDP packet loss.'],
    ['udp:simulate:duplication', 'duplication', 'Simulate duplicate packets.'],
    ['udp:simulate:reordering', 'reordering', 'Simulate packet reordering.'],
    ['udp:simulate:fragmentation', 'fragmentation', 'Simulate logical-message fragmentation.'],
    ['udp:simulate:reassembly-timeout', 'reassembly-timeout', 'Simulate reassembly expiry.'],
    ['udp:simulate:ack-loss', 'ack-loss', 'Simulate acknowledgement loss.'],
    ['udp:simulate:retry-exhaustion', 'retry-exhaustion', 'Simulate retry exhaustion and outcome uncertainty.'],
    ['udp:simulate:spoofing', 'spoofing', 'Simulate source spoofing rejection.'],
    ['udp:simulate:replay', 'replay', 'Simulate replay-window enforcement.'],
    ['udp:simulate:handshake-flood', 'handshake-flood', 'Simulate a handshake flood.'],
    ['udp:simulate:amplification', 'amplification', 'Simulate amplification-budget enforcement.'],
    ['udp:simulate:key-rotation', 'key-rotation', 'Simulate key rotation compatibility.'],
    ['udp:simulate:codec-downgrade', 'codec-downgrade', 'Simulate legacy codec downgrade.'],
    ['udp:simulate:client-outbox', 'client-outbox', 'Simulate bounded pre-connect outbox behavior.'],
    ['udp:simulate:lease-failover', 'lease-failover', 'Simulate Redis lease failover.'],
    ['udp:simulate:compression-bomb', 'compression-bomb', 'Simulate inflate-limit enforcement.'],
    ['udp:simulate:malformed-packet', 'malformed-packet', 'Simulate malformed packet rejection.'],
  ];
  for (const item of simulations) commands.push(simulationCommand(manager, ...item));

  commands.push(command(manager, { signature: 'udp:story:show {id}', description: 'Show one UDP story.', async run(input) { return manager.show(commandArgument(input, 'id'), 'story'); } }));
  commands.push(command(manager, {
    signature: 'udp:scenario:run {id}',
    description: 'Run a deterministic UDP scenario.',
    async run(input) { await manager.ensureDefinitions(); return manager.scenarioRunner.run(manager.registry.require(commandArgument(input, 'id'), 'scenario')); },
  }));
  commands.push(command(manager, {
    signature: 'udp:snapshot {id} {--update}',
    description: 'Compare or update a UDP scenario snapshot.',
    destructive: true,
    remoteAllowed: false,
    async run(input) {
      const id = commandArgument(input, 'id');
      await manager.ensureDefinitions();
      const result = await manager.scenarioRunner.run(manager.registry.require(id, 'scenario'));
      return parseBoolean(commandOption(input, 'update'), false) ? manager.snapshots.update(id, result) : manager.snapshots.compare(id, result);
    },
  }));

  commands.push(command(manager, { signature: 'udp:advisor {--use-case=} {--bytes=} {--ordered} {--durable} {--browser} {--reliable}', description: 'Recommend UDP, TCP, WebSocket, or HTTP for a workload.', async run(input) { return manager.advise({ useCase: commandOption(input, 'use-case'), bytes: parseInteger(commandOption(input, 'bytes'), 0, { min: 0 }), ordered: parseBoolean(commandOption(input, 'ordered'), false), durable: parseBoolean(commandOption(input, 'durable'), false), browser: parseBoolean(commandOption(input, 'browser'), false), reliable: parseBoolean(commandOption(input, 'reliable'), false) }); } }));
  commands.push(command(manager, { signature: 'udp:capacity', description: 'Build a bounded UDP capacity plan.', async run() { return manager.capacity(); } }));
  commands.push(command(manager, { signature: 'udp:key-rotation:plan {--active=} {--next=} {--accepted=}', description: 'Build a staged UDP key-rotation plan.', async run(input) { return manager.keyRotationPlan({ activeKeyId: commandOption(input, 'active'), nextKeyId: commandOption(input, 'next'), acceptedKeyIds: String(commandOption(input, 'accepted') || '').split(',').filter(Boolean) }); } }));
  commands.push(command(manager, { signature: 'udp:cluster:plan', description: 'Build a UDP cluster ownership plan.', async run() { return manager.clusterPlan(); } }));
  commands.push(command(manager, { signature: 'udp:protocol:plan {--previous=} {--current=}', description: 'Plan UDP protocol evolution.', async run(input) { return manager.protocolPlanner.plan(parseJson(commandOption(input, 'previous'), { operations: [] }), parseJson(commandOption(input, 'current'), await manager.contract())); } }));
  commands.push(command(manager, { signature: 'udp:protocol:deprecations', description: 'List deprecated UDP definitions.', async run() { return { definitions: (await manager.catalog()).filter((entry) => entry.metadata?.deprecated === true) }; } }));

  for (const [signature, options, description] of [
    ['udp:release:plan', { requireManifest: false, compareCurrent: true }, 'Build a non-mutating UDP release plan.'],
    ['udp:release:gate', { requireManifest: true, compareCurrent: true }, 'Evaluate the production UDP release gate.'],
    ['udp:release:report', { requireManifest: false, compareCurrent: true }, 'Build a consolidated UDP release report.'],
  ]) commands.push(command(manager, { signature, description, async run() { const value = await manager.release(options); return signature.endsWith(':report') ? { title: 'RawNode UDP Studio Release Report', ...value } : value; } }));
  commands.push(command(manager, { signature: 'udp:release:evidence', description: 'Build redacted UDP release evidence.', async run() { const value = await manager.release({ requireManifest: false }); return { ok: value.ok, blockers: value.blockers, warnings: value.warnings, generatedAt: new Date().toISOString() }; } }));

  commands.push(command(manager, { signature: 'udp:runtime:snapshot', description: 'Inspect existing provider-owned state without constructing a UDP runtime.', async run() { return manager.runtimeSnapshot(); } }));
  commands.push(command(manager, {
    signature: 'udp:studio:http:bridge {--prefix=}',
    description: 'Register read-only Studio routes on an existing HTTP router; no listener is created.',
    async run(input) {
      const router = resolveService(manager.app, 'router', null, { passive: true }) || resolveService(manager.app, 'routes.http', null, { passive: true });
      return manager.httpBridge.register(router, { prefix: commandOption(input, 'prefix') });
    },
  }));

  for (const name of ['events', 'redis', 'cache', 'security', 'unified', 'routes', 'microservice', 'mongo', 'validator', 'websocket', 'live', 'editor']) {
    commands.push(command(manager, { signature: `udp:${name}:doctor`, description: `Diagnose RawNode ${name} integration with UDP Studio.`, async run() { return manager.integrationAnalyzer.probe(name); } }));
  }

  const reports = [
    ['udp:studio:snapshot', async () => ({ doctor: await manager.doctor(), catalog: await manager.catalog(), integrations: manager.integrationAnalyzer.all() })],
    ['udp:studio:metrics', async () => (await manager.runtimeSnapshot()).runtime?.metrics || { available: false }],
    ['udp:studio:health', async () => (await manager.runtimeSnapshot()).runtime || { available: false }],
    ['udp:studio:config', async () => manager.settings],
    ['udp:studio:source', async () => manager.sourceDiscovery.discover()],
    ['udp:studio:fingerprint', async () => ({ contract: (await manager.contract()).fingerprint, client: (await manager.clientManifest()).fingerprint })],
    ['udp:studio:delivery', async () => (await manager.analyses()).delivery],
    ['udp:studio:amplification', async () => (await manager.analyses()).amplification],
    ['udp:studio:fragmentation', async () => (await manager.analyses()).fragmentation],
    ['udp:studio:reassembly', async () => (await manager.analyses()).reassembly],
    ['udp:studio:backpressure', async () => (await manager.analyses()).backpressure],
    ['udp:studio:security', async () => (await manager.analyses()).security],
    ['udp:studio:peer-groups:status', async () => manager.peerGroups.snapshot()],
    ['udp:studio:presence:status', async () => manager.presence.snapshot()],
  ];
  for (const [signature, run] of reports) commands.push(command(manager, { signature, description: `Inspect ${signature.replaceAll(':', ' ')}.`, run }));

  commands.push(command(manager, {
    signature: 'udp:studio:watch {--debounce=} {--persistent} {--no-block}',
    description: 'Explicitly watch UDP Studio source definitions.',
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

export default createUdpStudioCommands;
