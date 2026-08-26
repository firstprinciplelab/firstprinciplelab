'use strict';

import {
  actorId,
  commandArgument,
  commandOption,
  parseBoolean,
  parseInteger,
  parseJson,
  resolveService,
} from './support.js';

function signalOf(context) {
  return context?.signal || context?.abortSignal || context?.bootContext?.signal || null;
}

async function waitForAbort(signal) {
  if (!signal) return new Promise(() => {});
  if (signal.aborted) return;
  await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
}

export class SecurityStudioCommand {
  constructor(manager, definition) {
    this.manager = manager;
    Object.assign(this, {
      aliases: [],
      examples: [],
      outputFormats: ['text', 'json'],
      processMode: 'finite',
      boot: 'application',
      bootProfile: 'application',
      requiredServices: [],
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
  async handle(input = {}, context = {}) { return this.run(input, context); }
  async execute(input = {}, context = {}) { return this.run(input, context); }
}

function command(manager, definition) { return new SecurityStudioCommand(manager, definition); }

function generator(manager, name, kind, description) {
  return command(manager, {
    signature: `${name} {name} {--state=} {--all} {--dry-run} {--diff} {--force} {--json}`,
    description,
    boot: 'none',
    bootProfile: 'none',
    async run(input) {
      return manager.generator.generate(kind, commandArgument(input, 'name'), {
        state: commandOption(input, 'state'),
        all: parseBoolean(commandOption(input, 'all'), false),
        dryRun: parseBoolean(commandOption(input, 'dry-run'), false),
        diff: parseBoolean(commandOption(input, 'diff'), false),
        force: parseBoolean(commandOption(input, 'force'), false),
      });
    },
  });
}

function read(manager, signature, description, domain, action) {
  return command(manager, {
    signature,
    description,
    async run(input) {
      return manager.query(domain, action, {
        id: commandArgument(input, 'id', commandArgument(input, 'target', null)),
        input: parseJson(commandOption(input, 'context'), {}),
        deep: parseBoolean(commandOption(input, 'deep'), false),
        refresh: parseBoolean(commandOption(input, 'refresh'), false),
      });
    },
  });
}

export function createSecurityStudioCommands(manager) {
  const commands = [
    generator(manager, 'make:security-operation', 'operation', 'Generate a guarded Security operation.'),
    generator(manager, 'make:security-baseline', 'baseline', 'Generate a Security baseline or complete baseline feature.'),
    generator(manager, 'make:security-control', 'control', 'Generate a Security control.'),
    generator(manager, 'make:security-playbook', 'playbook', 'Generate an incident-response playbook.'),
    generator(manager, 'make:security-exception', 'exception', 'Generate an expiring Security exception.'),
    generator(manager, 'make:security-integration', 'integration', 'Generate a module Security integration.'),
    generator(manager, 'make:security-story', 'story', 'Generate a deterministic Security story.'),

    command(manager, {
      signature: 'security:studio:doctor {--require-manifest} {--compare-current}',
      description: 'Diagnose Security Operations Studio, manifest, operation journal, definitions, and integrations.',
      async run(input) {
        return manager.doctor({
          requireManifest: parseBoolean(commandOption(input, 'require-manifest'), undefined),
          compareCurrent: parseBoolean(commandOption(input, 'compare-current'), false),
        });
      },
    }),
    command(manager, {
      signature: 'security:manifest:build {--write}',
      description: 'Compile the deterministic value-free Security manifest.',
      async run(input) {
        const manifest = await manager.manifest.build();
        return parseBoolean(commandOption(input, 'write'), false)
          ? manager.manifest.write(manifest)
          : manifest;
      },
    }),
    command(manager, {
      signature: 'security:manifest:verify {--required} {--compare-current}',
      description: 'Verify the stored Security Operations Studio manifest.',
      async run(input) {
        return manager.manifestStatus({
          required: parseBoolean(commandOption(input, 'required'), false),
          compareCurrent: parseBoolean(commandOption(input, 'compare-current'), false),
        });
      },
    }),
    command(manager, {
      signature: 'security:manifest:diff',
      description: 'Compare stored and freshly compiled Security manifests.',
      async run() { return manager.manifest.diff(await manager.manifest.build()); },
    }),
    command(manager, {
      signature: 'security:manifest:fingerprint',
      description: 'Print the current Security manifest fingerprint.',
      async run() {
        const manifest = await manager.manifest.build();
        return { buildId: manifest.buildId, bytes: manifest.bytes };
      },
    }),

    command(manager, {
      signature: 'security:baseline:list',
      description: 'List Security baselines.',
      async run() { await manager.ensureDefinitions(); return { baselines: manager.baselines.all().map((entry) => ({ ...entry, class: undefined })) }; },
    }),
    command(manager, {
      signature: 'security:baseline:show {id}',
      description: 'Show one Security baseline.',
      async run(input) { await manager.ensureDefinitions(); return { ...manager.baselines.require(commandArgument(input, 'id')), class: undefined }; },
    }),
    command(manager, {
      signature: 'security:baseline:verify {id}',
      description: 'Verify current Security state against a baseline.',
      async run(input) { return manager.baseline(commandArgument(input, 'id')); },
    }),

    command(manager, {
      signature: 'security:operation:list',
      description: 'List guarded Security operations.',
      async run() { return { operations: await manager.operationsList() }; },
    }),
    command(manager, {
      signature: 'security:operation:show {id}',
      description: 'Show one guarded Security operation.',
      async run(input) { await manager.ensureDefinitions(); return { ...manager.operations.require(commandArgument(input, 'id')), class: undefined }; },
    }),
    command(manager, {
      signature: 'security:operation:plan {id} {--input=} {--reason=} {--actor=} {--base-fingerprint=}',
      description: 'Create an expiring fingerprint-bound Security operation plan.',
      async run(input, context) {
        return manager.operationPlan(commandArgument(input, 'id'), parseJson(commandOption(input, 'input'), {}), {
          reason: commandOption(input, 'reason'),
          actor: {
            id: commandOption(input, 'actor') || actorId(context?.actor) || process.env.USER || 'local-console',
            type: 'console',
          },
          baseFingerprint: commandOption(input, 'base-fingerprint'),
        });
      },
    }),
    command(manager, {
      signature: 'security:operation:approve {plan} {--actor=} {--reason=}',
      description: 'Approve a guarded Security operation plan.',
      destructive: true,
      remoteAllowed: false,
      async run(input, context) {
        return manager.approvals.approve(commandArgument(input, 'plan'), {
          id: commandOption(input, 'actor') || actorId(context?.actor) || process.env.USER || 'local-console',
          type: 'console',
        }, { reason: commandOption(input, 'reason') });
      },
    }),
    command(manager, {
      signature: 'security:operation:apply {id} {--plan=} {--input=} {--reason=} {--actor=} {--approval=*} {--mfa} {--recent-auth} {--apply}',
      description: 'Apply a verified guarded Security operation plan.',
      destructive: true,
      remoteAllowed: false,
      async run(input, context) {
        const id = commandArgument(input, 'id');
        const actor = {
          id: commandOption(input, 'actor') || actorId(context?.actor) || process.env.USER || 'local-console',
          type: 'console',
        };
        const supplied = parseJson(commandOption(input, 'plan'), null);
        if (manager.guard.requirePlanInput && !supplied) throw new Error('This profile requires --plan=<json>.');
        const plan = supplied || await manager.operationPlan(id, parseJson(commandOption(input, 'input'), {}), {
          actor,
          reason: commandOption(input, 'reason'),
        });
        const raw = commandOption(input, 'approval', []);
        const approvals = (Array.isArray(raw) ? raw : String(raw || '').split(','))
          .map((value) => ({ id: String(value).trim(), type: 'console' }))
          .filter((value) => value.id);
        return manager.operationApply(id, plan, {
          apply: parseBoolean(commandOption(input, 'apply'), false),
          actor,
          approvals,
          mfa: parseBoolean(commandOption(input, 'mfa'), false),
          recentAuthentication: parseBoolean(commandOption(input, 'recent-auth'), false),
          remote: context?.remote === true,
        });
      },
    }),
    command(manager, {
      signature: 'security:operation:journal',
      description: 'Verify the tamper-evident Security operation journal.',
      async run() { return manager.journal.verify(); },
    }),
    command(manager, {
      signature: 'security:operation:locks',
      description: 'Inspect active in-process Security operation locks.',
      async run() { return { locks: manager.runner.status() }; },
    }),

    command(manager, {
      signature: 'security:playbook:list',
      description: 'List Security playbooks.',
      async run() { return { playbooks: await manager.playbooksList() }; },
    }),
    command(manager, {
      signature: 'security:playbook:validate {id}',
      description: 'Validate a Security playbook.',
      async run(input) {
        await manager.ensureDefinitions();
        return manager.playbookCompiler.validator.validate(manager.playbooks.require(commandArgument(input, 'id')), manager.operations);
      },
    }),
    command(manager, {
      signature: 'security:playbook:plan {id} {--input=} {--reason=} {--actor=}',
      description: 'Plan a Security response playbook without mutation.',
      async run(input, context) {
        return manager.playbookPlan(commandArgument(input, 'id'), parseJson(commandOption(input, 'input'), {}), {
          reason: commandOption(input, 'reason'),
          actor: { id: commandOption(input, 'actor') || actorId(context?.actor) || process.env.USER || 'local-console', type: 'console' },
        });
      },
    }),
    command(manager, {
      signature: 'security:playbook:apply {id} {--input=} {--reason=} {--actor=} {--approval=*} {--mfa} {--recent-auth} {--apply}',
      description: 'Apply an approved Security response playbook.',
      destructive: true,
      remoteAllowed: false,
      async run(input, context) {
        const raw = commandOption(input, 'approval', []);
        return manager.playbookApply(commandArgument(input, 'id'), parseJson(commandOption(input, 'input'), {}), {
          reason: commandOption(input, 'reason'),
          actor: { id: commandOption(input, 'actor') || actorId(context?.actor) || process.env.USER || 'local-console', type: 'console' },
          approvals: (Array.isArray(raw) ? raw : String(raw || '').split(','))
            .map((id) => ({ id: String(id).trim(), type: 'console' }))
            .filter((entry) => entry.id),
          mfa: parseBoolean(commandOption(input, 'mfa'), false),
          recentAuthentication: parseBoolean(commandOption(input, 'recent-auth'), false),
          apply: parseBoolean(commandOption(input, 'apply'), false),
          remote: context?.remote === true,
        });
      },
    }),

    command(manager, {
      signature: 'security:release:plan {--baseline=}',
      description: 'Build a Security release-gate plan.',
      async run(input) { return manager.release({ baseline: commandOption(input, 'baseline'), requireManifest: false }); },
    }),
    command(manager, {
      signature: 'security:release:gate {--baseline=}',
      description: 'Evaluate the Security release gate.',
      async run(input) { return manager.release({ baseline: commandOption(input, 'baseline'), requireManifest: true }); },
    }),
    command(manager, {
      signature: 'security:release:report',
      description: 'Build a consolidated Security Operations Studio report.',
      async run() { return manager.report(); },
    }),
    command(manager, {
      signature: 'security:posture:remediation',
      description: 'Build a non-automatic remediation plan from current findings.',
      async run() {
        const report = await manager.report();
        return manager.remediation.build(report.issues || []);
      },
    }),
    command(manager, {
      signature: 'security:studio:export',
      description: 'Export a redacted Security Operations Studio snapshot.',
      async run() { return manager.snapshot({ deep: false }); },
    }),
    command(manager, {
      signature: 'security:studio:serve {--host=} {--port=} {--token=} {--allow-remote} {--no-block}',
      description: 'Start the read-only loopback Security Operations Studio.',
      processMode: 'long-running',
      allowTransportStart: true,
      allowBackgroundStart: true,
      remoteAllowed: false,
      async run(input, context) {
        const signal = signalOf(context);
        const guard = resolveService(manager.app, 'console.transport-guard') || resolveService(manager.app, 'console.transport.guard');
        const address = await manager.startServer({
          host: commandOption(input, 'host') || manager.settings.host,
          port: parseInteger(commandOption(input, 'port'), manager.settings.port, { min: 0, max: 65_535 }),
          token: commandOption(input, 'token'),
          allowRemote: parseBoolean(commandOption(input, 'allow-remote'), false),
          signal,
          assertTransportStartAllowed: () => {
            guard?.assertAllowed?.('security:studio:serve');
            guard?.assertTransportStartAllowed?.('security:studio:serve');
          },
        });
        if (parseBoolean(commandOption(input, 'no-block'), false)) return address;
        await waitForAbort(signal);
        await manager.close();
        return { ...address, stopped: true };
      },
    }),
  ];

  const specs = [
    ['security:policy:list', 'List compiled Security policies.', 'policy', 'list'],
    ['security:policy:show {id}', 'Show one Security policy.', 'policy', 'show'],
    ['security:policy:evaluate {id} {--context=}', 'Evaluate a Security policy.', 'policy', 'evaluate'],
    ['security:policy:explain {id} {--context=}', 'Explain a Security policy decision.', 'policy', 'explain'],
    ['security:policy:trace {id} {--context=}', 'Trace Security policy evaluation.', 'policy', 'trace'],
    ['security:policy:graph', 'Build the Security policy graph.', 'policy', 'graph'],
    ['security:policy:coverage', 'Inspect Security policy coverage.', 'analysis', 'policy-coverage'],
    ['security:policy:conflicts', 'Detect Security policy conflicts.', 'analysis', 'policy-conflicts'],
    ['security:capability:list', 'List Security capabilities.', 'capability', 'list'],
    ['security:capability:show {id}', 'Show one Security capability.', 'capability', 'show'],
    ['security:capability:probe {id} {--deep}', 'Probe one Security capability.', 'capability', 'probe'],
    ['security:capability:coverage', 'Inspect Security capability coverage.', 'capability', 'coverage'],
    ['security:capability:drift', 'Inspect Security capability drift.', 'capability', 'drift'],
    ['security:control:list', 'List Security controls.', 'control', 'list'],
    ['security:control:show {id}', 'Show one Security control.', 'control', 'show'],
    ['security:control:evidence {id}', 'Inspect Security control evidence.', 'control', 'evidence'],
    ['security:control:coverage', 'Inspect Security control coverage.', 'control', 'coverage'],
    ['security:posture:history', 'Inspect Security posture history.', 'posture', 'history'],
    ['security:posture:drift', 'Inspect Security posture drift.', 'posture', 'drift'],
    ['security:posture:gate', 'Evaluate the Security posture gate.', 'posture', 'status'],
    ['security:surface:routes', 'Inspect route Security surface.', 'module', 'routes'],
    ['security:surface:middleware', 'Inspect middleware Security surface.', 'surface', 'show'],
    ['security:surface:providers', 'Inspect provider Security surface.', 'surface', 'list'],
    ['security:surface:listeners', 'Inspect listener Security surface.', 'surface', 'history'],
    ['security:surface:transports', 'Inspect transport Security surface.', 'analysis', 'transport'],
    ['security:surface:browser', 'Inspect browser Security surface.', 'analysis', 'browser'],
    ['security:surface:storage', 'Inspect storage Security surface.', 'analysis', 'filesystem'],
    ['security:surface:processes', 'Inspect process Security surface.', 'analysis', 'process'],
    ['security:surface:secrets', 'Inspect secret-exposure Security surface.', 'analysis', 'secrets'],
    ['security:surface:diff', 'Inspect attack-surface drift.', 'surface', 'drift'],
    ['security:audit:status', 'Inspect Security audit status.', 'audit', 'status'],
    ['security:audit:sinks', 'List Security audit sinks.', 'audit', 'sinks'],
    ['security:audit:tail', 'Inspect recent redacted Security audit entries.', 'audit', 'tail'],
    ['security:audit:evidence', 'Build Security audit evidence.', 'analysis', 'audit-coverage'],
    ['security:audit:doctor', 'Diagnose Security audit integrity and delivery.', 'audit', 'verify'],
    ['security:admission:status', 'Inspect Security admission state.', 'admission', 'status'],
    ['security:admission:policies', 'Inspect Security admission policies.', 'admission', 'rules'],
    ['security:admission:test {--context=}', 'Test Security admission policy.', 'admission', 'test'],
    ['security:admission:reconcile', 'Inspect Security admission reconciliation.', 'admission', 'reconcile'],
    ['security:concurrency:status', 'Inspect Security concurrency gates.', 'concurrency', 'status'],
    ['security:concurrency:test {--context=}', 'Test Security concurrency policy.', 'concurrency', 'test'],
    ['security:risk:status', 'Inspect Security risk state.', 'risk', 'status'],
    ['security:risk:score {id}', 'Score Security risk.', 'risk', 'evaluate'],
    ['security:risk:explain {id}', 'Explain Security risk.', 'risk', 'explain'],
    ['security:threat:signals', 'Inspect Security threat signals.', 'threat', 'signals'],
    ['security:threat:rules', 'Inspect Security threat rules.', 'threat', 'rules'],
    ['security:threat:test {--context=}', 'Test Security threat detection.', 'threat', 'test'],
    ['security:incident:timeline {id}', 'Inspect Security incident timeline.', 'incident', 'timeline'],
    ['security:incident:evidence {id}', 'Build Security incident evidence.', 'incident', 'evidence'],
    ['security:quarantine:show {id}', 'Inspect one quarantined identity.', 'quarantine', 'show'],
    ['security:quarantine:reconcile', 'Inspect quarantine reconciliation.', 'quarantine', 'reconcile'],
    ['security:key:list', 'List Security key purposes.', 'key', 'list'],
    ['security:key:show {id}', 'Inspect one Security key purpose.', 'key', 'show'],
    ['security:key:purposes', 'Inspect Security key purposes.', 'key', 'purposes'],
    ['security:key:rotation:plan {id}', 'Plan Security key rotation.', 'key', 'explain'],
    ['security:key:rotation:verify {id}', 'Verify Security key rotation.', 'key', 'verify'],
    ['security:key:drift', 'Inspect Security key drift.', 'key', 'drift'],
    ['security:key:expiry', 'Inspect Security key expiry.', 'key', 'expiry'],
    ['security:key:strength', 'Inspect Security key strength.', 'key', 'strength'],
    ['security:key:duplicates', 'Inspect duplicate Security key purposes.', 'key', 'duplicates'],
    ['security:cluster:status', 'Inspect signed Security cluster state.', 'cluster', 'status'],
    ['security:cluster:verify', 'Verify signed Security cluster state.', 'cluster', 'verify'],
  ];
  for (const spec of specs) commands.push(read(manager, ...spec));

  const modules = [
    ['auth', 'Auth'], ['access', 'Access'], ['hash', 'Hash'], ['jwt', 'JWT'], ['session', 'Session'],
    ['http', 'HTTP'], ['websocket', 'WebSocket'], ['tcp', 'TCP'], ['udp', 'UDP'], ['unified', 'Unified'],
    ['routes', 'Routes'], ['view', 'View'], ['live', 'Live'], ['sdspa', 'SDSPA'], ['editor', 'Editor'],
    ['rawmongo', 'RawMongo'], ['redis', 'Redis'], ['cache', 'Cache'], ['fs', 'Storage'], ['events', 'Events'],
    ['logger', 'Logger'], ['monitor', 'Monitor'], ['pm', 'Process'], ['config', 'Config'], ['dotenv', 'Environment'],
    ['validator', 'Validator'], ['mail', 'Mail'], ['payment', 'Payment'], ['phone', 'Phone'],
  ];
  for (const [id, label] of modules) {
    commands.push(read(manager, `security:${id}:doctor {--deep}`, `Diagnose ${label} Security controls and evidence.`, 'module', id));
  }

  return commands;
}
