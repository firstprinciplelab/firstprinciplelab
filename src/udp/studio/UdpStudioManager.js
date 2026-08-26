'use strict';

import path from 'node:path';

import {
  parseBoolean,
  parseInteger,
  projectDiagnostic,
  resolveService,
  rootOf,
} from './support/index.js';
import { resolveUdpStudioCompatibility } from './compatibility/CompatibilityProfile.js';
import UdpDefinitionRegistry from './registry/UdpDefinitionRegistry.js';
import UdpStoryRegistry from './registry/UdpStoryRegistry.js';
import UdpScenarioRegistry from './registry/UdpScenarioRegistry.js';
import UdpPresetRegistry from './registry/UdpPresetRegistry.js';
import UdpSourceDiscovery from './discovery/UdpSourceDiscovery.js';
import UdpContractCompiler from './compiler/UdpContractCompiler.js';
import UdpClientManifestCompiler from './compiler/UdpClientManifestCompiler.js';
import UdpClientRouteGraphCompiler from './compiler/UdpClientRouteGraphCompiler.js';
import UdpServerRouteGraphCompiler from './compiler/UdpServerRouteGraphCompiler.js';
import UdpRouteGraphCompiler from './compiler/UdpRouteGraphCompiler.js';
import UdpParityCompiler from './compiler/UdpParityCompiler.js';
import UdpApplicationCompiler from './compiler/UdpApplicationCompiler.js';
import UdpWireCompatibilityCompiler from './compiler/UdpWireCompatibilityCompiler.js';
import UdpContractAnalyzer from './analysis/UdpContractAnalyzer.js';
import UdpSecurityAnalyzer from './analysis/UdpSecurityAnalyzer.js';
import UdpReliabilityAnalyzer from './analysis/UdpReliabilityAnalyzer.js';
import UdpAmplificationAnalyzer from './analysis/UdpAmplificationAnalyzer.js';
import UdpFragmentationAnalyzer from './analysis/UdpFragmentationAnalyzer.js';
import UdpReassemblyAnalyzer from './analysis/UdpReassemblyAnalyzer.js';
import UdpDeliveryAnalyzer from './analysis/UdpDeliveryAnalyzer.js';
import UdpBackpressureAnalyzer from './analysis/UdpBackpressureAnalyzer.js';
import UdpDurabilityAnalyzer from './analysis/UdpDurabilityAnalyzer.js';
import UdpCompatibilityAnalyzer from './analysis/UdpCompatibilityAnalyzer.js';
import UdpGraphAnalyzer from './analysis/UdpGraphAnalyzer.js';
import UdpEnvironmentAnalyzer from './analysis/UdpEnvironmentAnalyzer.js';
import UdpIntegrationAnalyzer from './analysis/UdpIntegrationAnalyzer.js';
import UdpRuntimeAnalyzer from './analysis/UdpRuntimeAnalyzer.js';
import UdpStudioValidator from './validation/UdpStudioValidator.js';
import UdpStudioManifestCompiler from './manifest/UdpStudioManifestCompiler.js';
import UdpStudioManifestManager from './manifest/UdpStudioManifestManager.js';
import UdpStudioManifestValidator from './manifest/UdpStudioManifestValidator.js';
import UdpStudioGenerator from './generation/UdpStudioGenerator.js';
import UdpSimulationHarness from './simulation/UdpSimulationHarness.js';
import UdpScenarioRunner from './testing/UdpScenarioRunner.js';
import UdpSnapshotManager from './testing/UdpSnapshotManager.js';
import UdpDefinitionRegistrar from './runtime/UdpDefinitionRegistrar.js';
import UdpPeerGroupRegistry from './runtime/UdpPeerGroupRegistry.js';
import UdpPresenceRegistry from './runtime/UdpPresenceRegistry.js';
import UdpStudioWatcher from './runtime/UdpStudioWatcher.js';
import UdpStudioHttpBridge from './runtime/UdpStudioHttpBridge.js';
import UdpCapacityPlanner from './operations/UdpCapacityPlanner.js';
import UdpTransportAdvisor from './operations/UdpTransportAdvisor.js';
import UdpProtocolEvolutionPlanner from './operations/UdpProtocolEvolutionPlanner.js';
import UdpKeyRotationPlanner from './operations/UdpKeyRotationPlanner.js';
import UdpClusterPlanner from './operations/UdpClusterPlanner.js';
import UdpReleaseGate from './operations/UdpReleaseGate.js';

function csv(value, fallback) {
  if (Array.isArray(value)) {
    return [...new Set(value.map(String).map((entry) => entry.trim()).filter(Boolean))];
  }
  return [...new Set(String(value ?? fallback).split(',').map((entry) => entry.trim()).filter(Boolean))];
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function settingsOf(input = {}) {
  const profile = String(
    input.profile
    || process.env.UDP_STUDIO_PROFILE
    || 'enterprise',
  ).trim().toLowerCase();
  const compatibility = resolveUdpStudioCompatibility(profile);
  const manifest = object(input.manifest);
  const limits = object(input.limits);
  const watch = object(input.watch);
  const lifecycle = object(input.lifecycle);
  const diagnostics = object(input.diagnostics);

  if (
    lifecycle.allowSocketCreate
    || lifecycle.allowBind
    || lifecycle.allowConnect
    || lifecycle.allowTransportStart
    || lifecycle.allowTransportAutoStart
    || lifecycle.allowControlPlaneListener
    || lifecycle.allowBackgroundAutoStart
  ) {
    throw new Error(
      'UDP Studio is transport-passive and cannot own sockets, listeners, '
      + 'connections, or automatic startup.',
    );
  }

  return Object.freeze({
    enabled: input.enabled ?? parseBoolean(process.env.UDP_STUDIO_ENABLED, true),
    profile,
    compatibility,
    strict: input.strict
      ?? parseBoolean(process.env.UDP_STUDIO_STRICT, compatibility.strictConfiguration),
    failFast: input.failFast
      ?? parseBoolean(process.env.UDP_STUDIO_FAIL_FAST, compatibility.failFast),
    discovery: input.discovery
      ?? parseBoolean(process.env.UDP_STUDIO_DISCOVERY, compatibility.discoverOnBoot),
    discoveryPaths: csv(
      input.discoveryPaths ?? process.env.UDP_STUDIO_DISCOVERY_PATHS,
      'app/Udp,resources/udp-studio/definitions,resources/udp-studio/stories,resources/udp-studio/scenarios',
    ),
    sourceDirectories: csv(
      input.sourceDirectories ?? process.env.UDP_STUDIO_SOURCE_DIRS,
      'app/Udp,routes/udp,resources/clients/udp,resources/udp-studio',
    ),
    registerDefinitions: input.registerDefinitions
      ?? parseBoolean(
        process.env.UDP_STUDIO_REGISTER_DEFINITIONS,
        compatibility.registerDefinitionsOnBoot,
      ),
    manifest: Object.freeze({
      path: String(
        manifest.path
        || input.manifestPath
        || process.env.UDP_STUDIO_MANIFEST_PATH
        || 'storage/framework/udp-studio/manifests/udp-studio.json',
      ),
      clientPath: String(
        manifest.clientPath
        || process.env.UDP_STUDIO_CLIENT_MANIFEST_PATH
        || 'resources/clients/udp/generated/routes.manifest.js',
      ),
      contractPath: String(
        manifest.contractPath
        || process.env.UDP_STUDIO_CONTRACT_MANIFEST_PATH
        || 'storage/framework/udp-studio/manifests/contracts.json',
      ),
      required: manifest.required ?? input.manifestRequired
        ?? parseBoolean(process.env.UDP_STUDIO_MANIFEST_REQUIRED, compatibility.requireManifest),
      verifyOnBoot: manifest.verifyOnBoot ?? input.manifestVerifyOnBoot
        ?? parseBoolean(
          process.env.UDP_STUDIO_MANIFEST_VERIFY_ON_BOOT,
          compatibility.verifyManifestOnBoot,
        ),
      requireSignature: manifest.requireSignature ?? input.manifestRequireSignature
        ?? parseBoolean(process.env.UDP_STUDIO_MANIFEST_REQUIRE_SIGNATURE, false),
    }),
    limits: Object.freeze({
      maxDefinitions: parseInteger(
        limits.maxDefinitions ?? process.env.UDP_STUDIO_MAX_DEFINITIONS,
        compatibility.limits.maxDefinitions,
        { min: 1 },
      ),
      maxContractBytes: parseInteger(
        limits.maxContractBytes ?? process.env.UDP_STUDIO_MAX_CONTRACT_BYTES,
        compatibility.limits.maxContractBytes,
        { min: 1_024 },
      ),
      maxManifestBytes: parseInteger(
        limits.maxManifestBytes ?? process.env.UDP_STUDIO_MAX_MANIFEST_BYTES,
        compatibility.limits.maxManifestBytes,
        { min: 1_024 },
      ),
      maxIssues: parseInteger(
        limits.maxIssues ?? process.env.UDP_STUDIO_MAX_ISSUES,
        compatibility.limits.maxIssues,
        { min: 1 },
      ),
      maxSourceBytes: parseInteger(
        limits.maxSourceBytes ?? process.env.UDP_STUDIO_MAX_SOURCE_BYTES,
        8 * 1024 * 1024,
        { min: 1_024 },
      ),
      maxGroups: parseInteger(
        limits.maxGroups ?? process.env.UDP_STUDIO_MAX_PEER_GROUPS,
        100_000,
        { min: 1 },
      ),
      maxPeersPerGroup: parseInteger(
        limits.maxPeersPerGroup ?? process.env.UDP_STUDIO_MAX_PEERS_PER_GROUP,
        10_000,
        { min: 1 },
      ),
    }),
    diagnostics: Object.freeze({
      maxDepth: parseInteger(
        diagnostics.maxDepth ?? process.env.UDP_STUDIO_DIAGNOSTIC_MAX_DEPTH,
        12,
        { min: 1, max: 64 },
      ),
      maxEntries: parseInteger(
        diagnostics.maxEntries ?? process.env.UDP_STUDIO_DIAGNOSTIC_MAX_ENTRIES,
        256,
        { min: 1, max: 10_000 },
      ),
      maxArrayItems: parseInteger(
        diagnostics.maxArrayItems ?? process.env.UDP_STUDIO_DIAGNOSTIC_MAX_ARRAY_ITEMS,
        256,
        { min: 1, max: 10_000 },
      ),
      maxStringBytes: parseInteger(
        diagnostics.maxStringBytes ?? process.env.UDP_STUDIO_DIAGNOSTIC_MAX_STRING_BYTES,
        16_384,
        { min: 64 },
      ),
      maxNodes: parseInteger(
        diagnostics.maxNodes ?? process.env.UDP_STUDIO_DIAGNOSTIC_MAX_NODES,
        10_000,
        { min: 64 },
      ),
    }),
    watch: Object.freeze({
      debounceMs: parseInteger(
        watch.debounceMs
        ?? input.watchDebounceMs
        ?? process.env.UDP_STUDIO_WATCH_DEBOUNCE_MS,
        100,
        { min: 10 },
      ),
      persistent: watch.persistent ?? input.watchPersistent
        ?? parseBoolean(process.env.UDP_STUDIO_WATCH_PERSISTENT, false),
    }),
    lifecycle: Object.freeze({
      allowSocketCreate: false,
      allowBind: false,
      allowConnect: false,
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowControlPlaneListener: false,
      allowBackgroundAutoStart: false,
      explicitBackgroundOwner: 'udp:studio:watch',
      listenerOwners: Object.freeze([]),
    }),
  });
}

export class UdpStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.runtime = options.manager
      || options.runtime
      || resolveService(this.app, 'udp.manager', null, { passive: true });
    this.providerSettings = options.runtimeSettings
      || options.providerSettings
      || options.settings?.provider
      || resolveService(this.app, 'udp.settings', {}, { passive: true })
      || {};
    this.settings = settingsOf(options.settings || {});

    this.registry = new UdpDefinitionRegistry({
      app: this.app,
      root: this.root,
      paths: this.settings.discoveryPaths,
      maxDefinitions: this.settings.limits.maxDefinitions,
    });
    this.stories = new UdpStoryRegistry(this.registry);
    this.scenarios = new UdpScenarioRegistry(this.registry);
    this.presets = new UdpPresetRegistry();
    this.sourceDiscovery = new UdpSourceDiscovery({
      app: this.app,
      root: this.root,
      directories: this.settings.sourceDirectories,
      maxSourceBytes: this.settings.limits.maxSourceBytes,
    });

    this.contractCompiler = new UdpContractCompiler({
      registry: this.registry,
      maxBytes: this.settings.limits.maxContractBytes,
    });
    this.serverGraphCompiler = new UdpServerRouteGraphCompiler({
      registry: this.registry,
      routeManager: options.routeManager || null,
    });
    this.clientGraphCompiler = new UdpClientRouteGraphCompiler({
      registry: this.registry,
    });
    this.clientManifestCompiler = new UdpClientManifestCompiler({
      registry: this.registry,
      clientGraph: this.clientGraphCompiler,
      maxBytes: this.settings.limits.maxManifestBytes,
    });
    this.routeGraphCompiler = new UdpRouteGraphCompiler({ registry: this.registry });
    this.parityCompiler = new UdpParityCompiler();
    this.applicationCompiler = new UdpApplicationCompiler({ registry: this.registry });
    this.wireCompatibility = new UdpWireCompatibilityCompiler();

    /* Compatibility aliases used by early Studio integrations. */
    this.clientCompiler = this.clientManifestCompiler;
    this.graphCompiler = this.routeGraphCompiler;

    this.contractAnalyzer = new UdpContractAnalyzer();
    this.securityAnalyzer = new UdpSecurityAnalyzer();
    this.reliabilityAnalyzer = new UdpReliabilityAnalyzer();
    this.amplificationAnalyzer = new UdpAmplificationAnalyzer();
    this.fragmentationAnalyzer = new UdpFragmentationAnalyzer();
    this.reassemblyAnalyzer = new UdpReassemblyAnalyzer();
    this.deliveryAnalyzer = new UdpDeliveryAnalyzer();
    this.backpressureAnalyzer = new UdpBackpressureAnalyzer();
    this.durabilityAnalyzer = new UdpDurabilityAnalyzer();
    this.compatibilityAnalyzer = new UdpCompatibilityAnalyzer();
    this.graphAnalyzer = new UdpGraphAnalyzer();
    this.environmentAnalyzer = new UdpEnvironmentAnalyzer();
    this.integrationAnalyzer = new UdpIntegrationAnalyzer(this.app);
    this.runtimeAnalyzer = new UdpRuntimeAnalyzer({ manager: this.runtime });
    this.validator = new UdpStudioValidator();

    this.registrar = new UdpDefinitionRegistrar({ app: this.app, registry: this.registry });
    this.peerGroups = new UdpPeerGroupRegistry({
      maxGroups: this.settings.limits.maxGroups,
      maxPeersPerGroup: this.settings.limits.maxPeersPerGroup,
    });
    this.presence = new UdpPresenceRegistry({
      maxGroups: this.settings.limits.maxGroups,
      maxPeersPerGroup: this.settings.limits.maxPeersPerGroup,
    });
    this.generator = new UdpStudioGenerator({
      app: this.app,
      root: this.root,
      presets: this.presets,
    });
    this.simulation = new UdpSimulationHarness({ registry: this.registry });
    this.scenarioRunner = new UdpScenarioRunner({ manager: this });
    this.snapshots = new UdpSnapshotManager({ root: this.root });
    this.capacityPlanner = new UdpCapacityPlanner();
    this.transportAdvisor = new UdpTransportAdvisor();
    this.protocolPlanner = new UdpProtocolEvolutionPlanner({
      compatibility: this.wireCompatibility,
    });
    this.keyRotationPlanner = new UdpKeyRotationPlanner();
    this.clusterPlanner = new UdpClusterPlanner();

    const manifestCompiler = new UdpStudioManifestCompiler({
      registry: this.registry,
      contractCompiler: this.contractCompiler,
      clientManifestCompiler: this.clientManifestCompiler,
      serverGraphCompiler: this.serverGraphCompiler,
      clientGraphCompiler: this.clientGraphCompiler,
      routeGraphCompiler: this.routeGraphCompiler,
      sourceDiscovery: this.sourceDiscovery,
      maxBytes: this.settings.limits.maxManifestBytes,
      analyzers: [
        this.contractAnalyzer,
        this.securityAnalyzer,
        this.reliabilityAnalyzer,
        this.amplificationAnalyzer,
        this.fragmentationAnalyzer,
        this.reassemblyAnalyzer,
        this.deliveryAnalyzer,
        this.backpressureAnalyzer,
        this.durabilityAnalyzer,
      ],
    });
    this.manifest = new UdpStudioManifestManager({
      root: this.root,
      path: this.settings.manifest.path,
      compiler: manifestCompiler,
      validator: new UdpStudioManifestValidator(),
    });
    this.releaseGate = new UdpReleaseGate({
      validator: this.validator,
      manifest: this.manifest,
      parity: this.parityCompiler,
      serverGraph: this.serverGraphCompiler,
      clientGraph: this.clientGraphCompiler,
    });

    this.httpBridge = new UdpStudioHttpBridge({ manager: this });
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
      this.registry.frozen = false;
      this.registrar.clear();
    }
    this.lastDiscovery = this.settings.discovery
      ? await this.registry.discover({ replace: options.replace === true })
      : { files: 0, loaded: 0, definitions: this.registry.all().length, issues: [] };
    this.discovered = true;
    return this.registry;
  }

  async boot(context = {}) {
    if (this.booted || !this.settings.enabled) return this;
    if (
      context.startTransports === true
      || context.startBackground === true
      || context.allowRuntimeInstantiation === true
    ) {
      throw new Error(
        'UDP Studio boot cannot receive socket, transport, background, '
        + 'or runtime-instantiation ownership.',
      );
    }

    await this.ensureDefinitions();
    if (this.settings.registerDefinitions) {
      this.lastRegistration = await this.registrar.registerAll({
        router: context.router || null,
        handlers: context.handlers || {},
      });
    }
    if (this.settings.manifest.verifyOnBoot) {
      const verification = await this.manifest.verify({
        required: this.settings.manifest.required,
        requireSignature: this.settings.manifest.requireSignature,
        compareCurrent: true,
        context: this.manifestContext(),
        signingKey: context.signingKey,
      });
      if (!verification.ok && this.settings.failFast) {
        const error = new Error('UDP Studio manifest verification failed during boot.');
        error.verification = verification;
        throw error;
      }
    }
    if (this.settings.compatibility.freezeDefinitions) this.registry.freeze();
    this.booted = true;
    return this;
  }

  manifestContext(extra = {}) {
    const environment = process.env.APP_ENV || process.env.NODE_ENV || 'development';
    const integrationReport = this.integrationAnalyzer.analyze();
    return {
      environment,
      profile: this.settings.profile,
      strict: this.settings.strict,
      production: ['production', 'prod'].includes(String(environment).toLowerCase()),
      providerSettings: this.providerSettings,
      integrations: integrationReport.integrations,
      transportOwner: false,
      ...extra,
    };
  }

  async catalog(kind = null) {
    await this.ensureDefinitions();
    return this.registry
      .all(kind)
      .map(({ implementation, ...entry }) => projectDiagnostic(entry));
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

  async serverGraph(options = {}) {
    await this.ensureDefinitions();
    return this.serverGraphCompiler.compile(options);
  }

  async clientGraph(options = {}) {
    await this.ensureDefinitions();
    return this.clientGraphCompiler.compile(options);
  }

  async clientManifest(options = {}) {
    await this.ensureDefinitions();
    return this.clientManifestCompiler.compile(options);
  }

  async graph() {
    await this.ensureDefinitions();
    return this.routeGraphCompiler.compile();
  }

  async parity(options = {}) {
    return this.parityCompiler.compare(
      await this.serverGraph(options),
      await this.clientGraph(options),
    );
  }

  compatibility(previous, current) {
    return this.wireCompatibility.compare(previous, current);
  }

  async analyses() {
    await this.ensureDefinitions();
    const graph = await this.graph();
    const context = this.manifestContext();
    const integrationReport = this.integrationAnalyzer.analyze();

    return {
      contract: this.contractAnalyzer.analyze(this.registry, context),
      security: this.securityAnalyzer.analyze(this.registry, context),
      reliability: this.reliabilityAnalyzer.analyze(this.registry, context),
      amplification: this.amplificationAnalyzer.analyze(this.registry, context),
      fragmentation: this.fragmentationAnalyzer.analyze(this.registry, context),
      reassembly: this.reassemblyAnalyzer.analyze(this.registry, context),
      delivery: this.deliveryAnalyzer.analyze(this.registry, context),
      backpressure: this.backpressureAnalyzer.analyze(this.registry, context),
      durability: this.durabilityAnalyzer.analyze(this.registry, context),
      compatibility: this.compatibilityAnalyzer.analyze(this.registry, context),
      graph: this.graphAnalyzer.analyze(this.registry, { graph }),
      environment: this.environmentAnalyzer.analyze(this.registry, context),
      integrations: integrationReport,
    };
  }

  async validate(options = {}) {
    await this.ensureDefinitions({ refresh: options.refresh === true });
    const analyses = await this.analyses();
    const baseReport = this.validator.validate(this.registry, {
      strict: options.strict ?? this.settings.strict,
    });
    const base = typeof baseReport?.toJSON === 'function'
      ? baseReport.toJSON()
      : baseReport;
    const issues = [
      ...(base?.issues || []),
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
      required: options.requireManifest ?? this.settings.manifest.required,
      requireSignature: this.settings.manifest.requireSignature,
      compareCurrent: options.compareCurrent === true,
      context: this.manifestContext(),
      signingKey: options.signingKey,
    });
    const parity = await this.parity();
    const result = {
      ok: this.settings.enabled && validation.ok && manifest.ok && parity.ok,
      enabled: this.settings.enabled,
      profile: this.settings.profile,
      root: this.root,
      definitions: this.registry.all().length,
      runtime,
      validation,
      manifest,
      parity,
      registration: this.lastRegistration,
      peerGroups: this.peerGroups.snapshot(),
      presence: this.presence.snapshot(),
      transportPassive: true,
      lifecycle: {
        socketCreation: 'forbidden',
        bind: 'forbidden',
        connect: 'forbidden',
        transportOwnership: 'forbidden',
        transportAutoStart: false,
        backgroundAutoStart: false,
        listenerOwners: [],
        explicitBackgroundOwners: ['udp:studio:watch'],
      },
      remediation: {
        manifest: manifest.missing
          ? 'Run: node raw udp:manifest:build --write'
          : null,
      },
    };
    return projectDiagnostic(result, this.settings.diagnostics);
  }

  generate(kind, name, options = {}) {
    return this.generator.generate(kind, name, options);
  }

  simulate(type, options = {}) {
    return this.simulation.simulate(type, options);
  }

  advise(options = {}) {
    return this.transportAdvisor.advise(options);
  }

  capacity(options = {}) {
    return this.capacityPlanner.plan(options.settings || this.providerSettings);
  }

  keyRotationPlan(options = {}) {
    return this.keyRotationPlanner.plan(options);
  }

  clusterPlan(options = {}) {
    return this.clusterPlanner.plan(options.settings || this.providerSettings);
  }

  protocolPlan(previous = {}, current = {}) {
    return this.protocolPlanner.plan(previous, current);
  }

  async release(options = {}) {
    const validation = await this.validate({ strict: true });
    const parity = await this.parity();
    const manifest = await this.manifest.verify({
      required: options.requireManifest ?? true,
      compareCurrent: options.compareCurrent !== false,
      requireSignature: options.requireSignature === true,
      signingKey: options.signingKey,
      context: this.manifestContext(),
    });
    const analyses = await this.analyses();
    return this.releaseGate.evaluate({
      validation,
      parity,
      manifest,
      security: analyses.security,
      reliability: analyses.reliability,
      amplification: analyses.amplification,
      fragmentation: analyses.fragmentation,
      reassembly: analyses.reassembly,
      environment: analyses.environment,
      durability: analyses.durability,
      backpressure: analyses.backpressure,
      delivery: analyses.delivery,
    });
  }

  async startWatch(options = {}) {
    if (!this.watcher) {
      this.watcher = new UdpStudioWatcher({
        app: this.app,
        root: this.root,
        debounceMs: options.debounceMs ?? this.settings.watch.debounceMs,
        persistent: options.persistent ?? this.settings.watch.persistent,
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
      socketOwned: false,
      transportOwned: false,
      backgroundOwned: false,
    };
  }

  snapshotState() {
    return projectDiagnostic({
      booted: this.booted,
      discovered: this.discovered,
      settings: this.settings,
      registry: this.registry.snapshot(),
      registration: this.lastRegistration,
      watch: this.watchStatus(),
      peerGroups: this.peerGroups.snapshot(),
      presence: this.presence.snapshot(),
      lifecycle: this.settings.lifecycle,
    }, this.settings.diagnostics);
  }

  async close() {
    await this.watcher?.close?.();
    this.watcher = null;
    return true;
  }
}

export default UdpStudioManager;
