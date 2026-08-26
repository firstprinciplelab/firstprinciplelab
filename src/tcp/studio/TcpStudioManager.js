'use strict';

import path from 'node:path';

import {
  parseBoolean,
  parseInteger,
  projectDiagnostic,
  resolveService,
  rootOf,
} from './support/index.js';
import { resolveTcpStudioCompatibility }
  from './compatibility/CompatibilityProfile.js';
import TcpDefinitionRegistry
  from './registry/TcpDefinitionRegistry.js';
import TcpStoryRegistry
  from './registry/TcpStoryRegistry.js';
import TcpScenarioRegistry
  from './registry/TcpScenarioRegistry.js';
import TcpPresetRegistry
  from './registry/TcpPresetRegistry.js';
import TcpSourceDiscovery
  from './discovery/TcpSourceDiscovery.js';
import TcpContractCompiler
  from './compiler/TcpContractCompiler.js';
import TcpClientManifestCompiler
  from './compiler/TcpClientManifestCompiler.js';
import TcpServerRouteGraphCompiler
  from './compiler/TcpServerRouteGraphCompiler.js';
import TcpParityCompiler
  from './compiler/TcpParityCompiler.js';
import TcpApplicationCompiler
  from './compiler/TcpApplicationCompiler.js';
import TcpContractAnalyzer
  from './analysis/TcpContractAnalyzer.js';
import TcpSecurityAnalyzer
  from './analysis/TcpSecurityAnalyzer.js';
import TcpDeliveryAnalyzer
  from './analysis/TcpDeliveryAnalyzer.js';
import TcpBackpressureAnalyzer
  from './analysis/TcpBackpressureAnalyzer.js';
import TcpDurabilityAnalyzer
  from './analysis/TcpDurabilityAnalyzer.js';
import TcpGraphAnalyzer
  from './analysis/TcpGraphAnalyzer.js';
import TcpEnvironmentAnalyzer
  from './analysis/TcpEnvironmentAnalyzer.js';
import TcpIntegrationAnalyzer
  from './analysis/TcpIntegrationAnalyzer.js';
import TcpRuntimeAnalyzer
  from './analysis/TcpRuntimeAnalyzer.js';
import TcpStudioValidator
  from './validation/TcpStudioValidator.js';
import TcpStudioManifestCompiler
  from './manifest/TcpStudioManifestCompiler.js';
import TcpStudioManifestManager
  from './manifest/TcpStudioManifestManager.js';
import TcpStudioGenerator
  from './generation/TcpStudioGenerator.js';
import TcpSimulationHarness
  from './simulation/TcpSimulationHarness.js';
import TcpScenarioRunner
  from './testing/TcpScenarioRunner.js';
import TcpSnapshotManager
  from './testing/TcpSnapshotManager.js';
import TcpDefinitionRegistrar
  from './runtime/TcpDefinitionRegistrar.js';
import TcpStudioWatcher
  from './runtime/TcpStudioWatcher.js';
import TcpStudioHttpBridge
  from './runtime/TcpStudioHttpBridge.js';
import TcpCapacityPlanner
  from './operations/TcpCapacityPlanner.js';
import TcpDrainPlanner
  from './operations/TcpDrainPlanner.js';
import TcpProtocolEvolutionPlanner
  from './operations/TcpProtocolEvolutionPlanner.js';
import TcpReleaseGate
  from './operations/TcpReleaseGate.js';

function csv(value, fallback) {
  if (Array.isArray(value)) {
    return [...new Set(value.map(String).map((entry) => entry.trim()).filter(Boolean))];
  }

  return [...new Set(
    String(value ?? fallback)
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  )];
}

function settingsOf(input = {}) {
  const profile = String(
    input.profile
    || process.env.TCP_STUDIO_PROFILE
    || 'enterprise',
  ).trim().toLowerCase();

  const compatibility = resolveTcpStudioCompatibility(profile);
  const manifest = input.manifest && typeof input.manifest === 'object'
    ? input.manifest
    : {};
  const limits = input.limits && typeof input.limits === 'object'
    ? input.limits
    : {};
  const lifecycle = input.lifecycle && typeof input.lifecycle === 'object'
    ? input.lifecycle
    : {};
  const watch = input.watch && typeof input.watch === 'object'
    ? input.watch
    : {};

  if (
    lifecycle.allowTransportStart
    || lifecycle.allowTransportAutoStart
    || lifecycle.allowControlPlaneListener
    || lifecycle.allowBackgroundAutoStart
  ) {
    throw new Error(
      'TCP Studio is transport-passive and cannot own listeners or automatic startup.',
    );
  }

  return Object.freeze({
    enabled: input.enabled
      ?? parseBoolean(process.env.TCP_STUDIO_ENABLED, true),
    profile,
    compatibility,
    strict: input.strict
      ?? parseBoolean(
        process.env.TCP_STUDIO_STRICT,
        compatibility.strictConfiguration,
      ),
    failFast: input.failFast
      ?? parseBoolean(
        process.env.TCP_STUDIO_FAIL_FAST,
        compatibility.failFast,
      ),
    discovery: input.discovery
      ?? parseBoolean(
        process.env.TCP_STUDIO_DISCOVERY,
        compatibility.discoverOnBoot,
      ),
    discoveryPaths: csv(
      input.discoveryPaths
      ?? process.env.TCP_STUDIO_DISCOVERY_PATHS,
      'app/Tcp,resources/tcp-studio/definitions,resources/tcp-studio/stories,resources/tcp-studio/scenarios',
    ),
    sourceDirectories: csv(
      input.sourceDirectories
      ?? process.env.TCP_STUDIO_SOURCE_DIRS,
      'app/Tcp,routes/tcp,resources/clients/tcp,resources/tcp-studio',
    ),
    registerDefinitions: input.registerDefinitions
      ?? parseBoolean(
        process.env.TCP_STUDIO_REGISTER_DEFINITIONS,
        compatibility.registerDefinitionsOnBoot,
      ),
    manifest: Object.freeze({
      path: String(
        manifest.path
        || input.manifestPath
        || process.env.TCP_STUDIO_MANIFEST_PATH
        || 'storage/framework/tcp-studio/manifests/tcp-studio.json',
      ),
      required: manifest.required
        ?? input.manifestRequired
        ?? parseBoolean(
          process.env.TCP_STUDIO_MANIFEST_REQUIRED,
          compatibility.requireManifest,
        ),
      verifyOnBoot: manifest.verifyOnBoot
        ?? input.manifestVerifyOnBoot
        ?? parseBoolean(
          process.env.TCP_STUDIO_MANIFEST_VERIFY_ON_BOOT,
          compatibility.verifyManifestOnBoot,
        ),
      requireSignature: manifest.requireSignature
        ?? input.manifestRequireSignature
        ?? parseBoolean(
          process.env.TCP_STUDIO_MANIFEST_REQUIRE_SIGNATURE,
          false,
        ),
    }),
    limits: Object.freeze({
      maxDefinitions: parseInteger(
        limits.maxDefinitions
        ?? process.env.TCP_STUDIO_MAX_DEFINITIONS,
        compatibility.limits.maxDefinitions,
        { min: 1 },
      ),
      maxContractBytes: parseInteger(
        limits.maxContractBytes
        ?? process.env.TCP_STUDIO_MAX_CONTRACT_BYTES,
        compatibility.limits.maxContractBytes,
        { min: 1024 },
      ),
      maxManifestBytes: parseInteger(
        limits.maxManifestBytes
        ?? process.env.TCP_STUDIO_MAX_MANIFEST_BYTES,
        compatibility.limits.maxManifestBytes,
        { min: 1024 },
      ),
      maxIssues: parseInteger(
        limits.maxIssues
        ?? process.env.TCP_STUDIO_MAX_ISSUES,
        compatibility.limits.maxIssues,
        { min: 1 },
      ),
      maxSourceBytes: parseInteger(
        limits.maxSourceBytes
        ?? process.env.TCP_STUDIO_MAX_SOURCE_BYTES,
        8 * 1024 * 1024,
        { min: 1024 },
      ),
    }),
    watch: Object.freeze({
      debounceMs: parseInteger(
        watch.debounceMs
        ?? input.watchDebounceMs
        ?? process.env.TCP_STUDIO_WATCH_DEBOUNCE_MS,
        100,
        { min: 10 },
      ),
      persistent: watch.persistent
        ?? input.watchPersistent
        ?? parseBoolean(
          process.env.TCP_STUDIO_WATCH_PERSISTENT,
          false,
        ),
    }),
    lifecycle: Object.freeze({
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowControlPlaneListener: false,
      allowBackgroundAutoStart: false,
    }),
  });
}

export class TcpStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.runtime = options.manager
      || options.runtime
      || resolveService(
        this.app,
        'tcp.manager',
        null,
        { passive: true },
      );
    this.providerSettings = options.providerSettings
      || options.settings?.provider
      || resolveService(
        this.app,
        'tcp.settings',
        {},
        { passive: true },
      )
      || {};
    this.settings = settingsOf(options.settings || {});

    this.registry = new TcpDefinitionRegistry({
      app: this.app,
      root: this.root,
      paths: this.settings.discoveryPaths,
      maxDefinitions: this.settings.limits.maxDefinitions,
    });
    this.stories = new TcpStoryRegistry(this.registry);
    this.scenarios = new TcpScenarioRegistry(this.registry);
    this.presets = new TcpPresetRegistry();
    this.sourceDiscovery = new TcpSourceDiscovery({
      app: this.app,
      root: this.root,
      directories: this.settings.sourceDirectories,
      maxSourceBytes: this.settings.limits.maxSourceBytes,
    });
    this.contractCompiler = new TcpContractCompiler({
      registry: this.registry,
      maxBytes: this.settings.limits.maxContractBytes,
    });
    this.clientCompiler = new TcpClientManifestCompiler({
      registry: this.registry,
      maxBytes: this.settings.limits.maxManifestBytes,
    });
    this.graphCompiler = new TcpServerRouteGraphCompiler({
      registry: this.registry,
    });
    this.parityCompiler = new TcpParityCompiler();
    this.applicationCompiler = new TcpApplicationCompiler({
      registry: this.registry,
    });

    this.contractAnalyzer = new TcpContractAnalyzer();
    this.securityAnalyzer = new TcpSecurityAnalyzer();
    this.deliveryAnalyzer = new TcpDeliveryAnalyzer();
    this.backpressureAnalyzer = new TcpBackpressureAnalyzer();
    this.durabilityAnalyzer = new TcpDurabilityAnalyzer();
    this.graphAnalyzer = new TcpGraphAnalyzer();
    this.environmentAnalyzer = new TcpEnvironmentAnalyzer();
    this.integrationAnalyzer = new TcpIntegrationAnalyzer(this.app);
    this.runtimeAnalyzer = new TcpRuntimeAnalyzer();
    this.validator = new TcpStudioValidator();

    this.registrar = new TcpDefinitionRegistrar({
      app: this.app,
      registry: this.registry,
    });
    this.generator = new TcpStudioGenerator({
      app: this.app,
      root: this.root,
      presets: this.presets,
    });
    this.simulation = new TcpSimulationHarness({
      registry: this.registry,
    });
    this.scenarioRunner = new TcpScenarioRunner({ manager: this });
    this.snapshots = new TcpSnapshotManager({ root: this.root });
    this.capacityPlanner = new TcpCapacityPlanner();
    this.drainPlanner = new TcpDrainPlanner();
    this.protocolPlanner = new TcpProtocolEvolutionPlanner();
    this.releaseGate = new TcpReleaseGate();

    this.manifest = new TcpStudioManifestManager({
      root: this.root,
      path: this.settings.manifest.path,
      compiler: new TcpStudioManifestCompiler({
        registry: this.registry,
        contractCompiler: this.contractCompiler,
        clientCompiler: this.clientCompiler,
        graphCompiler: this.graphCompiler,
        sourceDiscovery: this.sourceDiscovery,
        maxBytes: this.settings.limits.maxManifestBytes,
        analyzers: [
          this.contractAnalyzer,
          this.securityAnalyzer,
          this.deliveryAnalyzer,
          this.backpressureAnalyzer,
          this.durabilityAnalyzer,
        ],
      }),
    });

    this.httpBridge = new TcpStudioHttpBridge({ manager: this });
    this.discovered = false;
    this.booted = false;
    this.watcher = null;
    this.lastDiscovery = null;
    this.lastRegistration = null;
  }

  async ensureDefinitions(options = {}) {
    if (this.discovered && options.refresh !== true) return this.registry;

    if (options.refresh === true) {
      this.registry.entries.clear();
      this.registry.byId.clear();
      this.registry.revision += 1;
      this.registrar.clear();
    }

    this.lastDiscovery = await this.registry.discover({
      replace: options.replace === true,
    });
    this.discovered = true;
    return this.registry;
  }

  async boot(context = {}) {
    if (this.booted || !this.settings.enabled) return this;

    if (
      context.startTransports === true
      || context.startBackground === true
    ) {
      throw new Error(
        'TCP Studio boot cannot receive transport or background ownership.',
      );
    }

    if (this.settings.discovery) await this.ensureDefinitions();

    if (this.settings.registerDefinitions) {
      this.lastRegistration = await this.registrar.registerAll({
        router: context.router,
      });
    }

    if (this.settings.manifest.verifyOnBoot) {
      const expected = await this.manifest.build({
        profile: this.settings.profile,
      });
      const verification = await this.manifest.verify({
        required: this.settings.manifest.required,
        requireSignature: this.settings.manifest.requireSignature,
        expected,
      });

      if (!verification.ok && this.settings.failFast) {
        const error = new Error(
          'TCP Studio manifest verification failed during boot.',
        );
        error.verification = verification;
        throw error;
      }
    }

    if (this.settings.compatibility.freezeDefinitions) {
      this.registry.freeze();
    }

    this.booted = true;
    return this;
  }

  async catalog(kind = null) {
    await this.ensureDefinitions();
    return this.registry.all(kind).map(({ implementation, ...entry }) => (
      projectDiagnostic(entry)
    ));
  }

  async show(id, kind = null) {
    await this.ensureDefinitions();
    const { implementation, ...entry } = this.registry.require(id, kind);
    return projectDiagnostic(entry);
  }

  async contract() {
    await this.ensureDefinitions();
    return this.contractCompiler.compile();
  }

  async clientManifest() {
    await this.ensureDefinitions();
    return this.clientCompiler.compile();
  }

  async graph() {
    await this.ensureDefinitions();
    return this.graphCompiler.compile();
  }

  async parity() {
    return this.parityCompiler.compare(
      await this.contract(),
      await this.clientManifest(),
    );
  }

  async analyses() {
    await this.ensureDefinitions();
    const graph = await this.graph();

    return {
      contract: this.contractAnalyzer.analyze(this.registry),
      security: this.securityAnalyzer.analyze(this.registry, {
        environment: process.env.APP_ENV || process.env.NODE_ENV,
        providerSettings: this.providerSettings,
      }),
      delivery: this.deliveryAnalyzer.analyze(this.registry),
      backpressure: this.backpressureAnalyzer.analyze(this.registry),
      durability: this.durabilityAnalyzer.analyze(this.registry),
      graph: this.graphAnalyzer.analyze(graph),
      environment: this.environmentAnalyzer.analyze(
        this.settings,
        this.providerSettings,
      ),
      integrations: this.integrationAnalyzer.all(),
    };
  }

  async validate(options = {}) {
    await this.ensureDefinitions({ refresh: options.refresh === true });
    const analyses = await this.analyses();
    const base = this.validator.validate(this.registry, {
      strict: options.strict ?? this.settings.strict,
    }).toJSON();

    const issues = [
      ...base.issues,
      ...Object.values(analyses).flatMap((value) => value?.issues || []),
    ].slice(0, this.settings.limits.maxIssues);

    const strict = options.strict ?? this.settings.strict;

    return {
      ok: issues.every((issue) => (
        !['error', 'critical'].includes(issue.severity)
        && (!strict || issue.severity !== 'warning')
      )),
      strict,
      counts: issues.reduce((output, issue) => {
        output[issue.severity] = (output[issue.severity] || 0) + 1;
        return output;
      }, {}),
      issues,
      analyses,
    };
  }

  async runtimeSnapshot() {
    return this.runtimeAnalyzer.analyze(this.runtime);
  }

  async doctor(options = {}) {
    const validation = await this.validate({
      strict: options.strict,
      refresh: options.refresh,
    });
    const runtime = await this.runtimeSnapshot();
    const manifest = await this.manifest.verify({
      required: options.requireManifest
        ?? this.settings.manifest.required,
      requireSignature: this.settings.manifest.requireSignature,
      expected: options.compareCurrent
        ? await this.manifest.build({ profile: this.settings.profile })
        : null,
    });

    return {
      ok: this.settings.enabled && validation.ok && manifest.ok,
      enabled: this.settings.enabled,
      profile: this.settings.profile,
      root: this.root,
      definitions: this.registry.all().length,
      runtime,
      validation,
      manifest,
      parity: await this.parity(),
      registration: projectDiagnostic(this.lastRegistration),
      transportPassive: true,
      transportOwnership: 'forbidden',
      backgroundOwnership: 'explicit-only',
      listenerOwned: false,
      remediation: {
        manifest: manifest.missing
          ? 'Run: node raw tcp:manifest:build --write'
          : null,
      },
    };
  }

  generate(kind, name, options = {}) {
    return this.generator.generate(kind, name, options);
  }

  simulate(type, options = {}) {
    return this.simulation.simulate(type, options);
  }

  async release(options = {}) {
    const validation = await this.validate({ strict: true });
    const parity = await this.parity();
    const manifest = await this.manifest.verify({
      required: options.requireManifest ?? true,
      expected: options.compareCurrent === false
        ? null
        : await this.manifest.build({ profile: this.settings.profile }),
    });
    const security = (await this.analyses()).security;

    return this.releaseGate.evaluate({
      validation,
      parity,
      manifest,
      security,
    });
  }

  defaultConnectionSettings() {
    const name = this.providerSettings.default;
    return this.providerSettings.connections?.[name]
      || this.providerSettings.defaults
      || this.providerSettings;
  }

  capacity() {
    return this.capacityPlanner.plan(this.defaultConnectionSettings());
  }

  drainPlan() {
    return this.drainPlanner.plan(
      this.providerSettings.lifecycle
      || this.defaultConnectionSettings(),
    );
  }

  async startWatch(options = {}) {
    if (!this.watcher) {
      this.watcher = new TcpStudioWatcher({
        app: this.app,
        root: this.root,
        debounceMs: options.debounceMs
          ?? this.settings.watch.debounceMs,
        persistent: options.persistent
          ?? this.settings.watch.persistent,
        callback: async () => {
          this.discovered = false;
          await this.ensureDefinitions({ refresh: true });
        },
      });
    }

    return this.watcher.start();
  }

  watchStatus() {
    return this.watcher?.status() || {
      active: false,
      listenerOwned: false,
      transportOwned: false,
    };
  }

  async close() {
    await this.watcher?.close?.();
    this.watcher = null;
  }
}

export default TcpStudioManager;
