'use strict';

import path from 'node:path';

import {
  parseBoolean,
  parseInteger,
  parseBytes,
  projectDiagnostic,
  resolveService,
  rootOf,
  writeAtomic,
} from './support/index.js';
import { resolveHttpStudioCompatibility } from './compatibility/CompatibilityProfile.js';
import HttpDefinitionRegistry from './registry/HttpDefinitionRegistry.js';
import HttpPresetRegistry from './registry/HttpPresetRegistry.js';
import HttpStoryRegistry from './registry/HttpStoryRegistry.js';
import HttpScenarioRegistry from './registry/HttpScenarioRegistry.js';
import HttpSourceDiscovery from './discovery/HttpSourceDiscovery.js';
import HttpRouteDiscovery from './discovery/HttpRouteDiscovery.js';
import HttpClientDiscovery from './discovery/HttpClientDiscovery.js';
import HttpContractCompiler from './compiler/HttpContractCompiler.js';
import HttpServerRouteGraphCompiler from './compiler/HttpServerRouteGraphCompiler.js';
import HttpClientRouteGraphCompiler from './compiler/HttpClientRouteGraphCompiler.js';
import HttpParityCompiler from './compiler/HttpParityCompiler.js';
import HttpClientManifestCompiler from './compiler/HttpClientManifestCompiler.js';
import HttpOpenApiCompiler from './compiler/HttpOpenApiCompiler.js';
import HttpSdkCompiler from './compiler/HttpSdkCompiler.js';
import HttpDocumentationCompiler from './compiler/HttpDocumentationCompiler.js';
import HttpContractAnalyzer from './analysis/HttpContractAnalyzer.js';
import HttpDependencyAnalyzer from './analysis/HttpDependencyAnalyzer.js';
import HttpParityAnalyzer from './analysis/HttpParityAnalyzer.js';
import HttpSecurityAnalyzer from './analysis/HttpSecurityAnalyzer.js';
import HttpCorsAnalyzer from './analysis/HttpCorsAnalyzer.js';
import HttpCsrfAnalyzer from './analysis/HttpCsrfAnalyzer.js';
import HttpProxyAnalyzer from './analysis/HttpProxyAnalyzer.js';
import HttpIdempotencyAnalyzer from './analysis/HttpIdempotencyAnalyzer.js';
import HttpCacheAnalyzer from './analysis/HttpCacheAnalyzer.js';
import HttpStreamingAnalyzer from './analysis/HttpStreamingAnalyzer.js';
import HttpUploadAnalyzer from './analysis/HttpUploadAnalyzer.js';
import HttpWebhookAnalyzer from './analysis/HttpWebhookAnalyzer.js';
import HttpPerformanceAnalyzer from './analysis/HttpPerformanceAnalyzer.js';
import HttpEnvironmentAnalyzer from './analysis/HttpEnvironmentAnalyzer.js';
import HttpIntegrationAnalyzer from './analysis/HttpIntegrationAnalyzer.js';
import HttpRuntimeAnalyzer from './analysis/HttpRuntimeAnalyzer.js';
import HttpStudioValidator from './validation/HttpStudioValidator.js';
import HttpStudioManifestCompiler from './manifest/HttpStudioManifestCompiler.js';
import HttpStudioManifestValidator from './manifest/HttpStudioManifestValidator.js';
import HttpStudioManifestManager from './manifest/HttpStudioManifestManager.js';
import HttpStudioGenerator from './generation/HttpStudioGenerator.js';
import HttpStudioPresets from './generation/HttpStudioPresets.js';
import HttpSimulationHarness from './simulation/HttpSimulationHarness.js';
import HttpScenarioRunner from './testing/HttpScenarioRunner.js';
import HttpSnapshotManager from './testing/HttpSnapshotManager.js';
import HttpDefinitionRegistrar from './runtime/HttpDefinitionRegistrar.js';
import HttpStudioWatcher from './runtime/HttpStudioWatcher.js';
import HttpCapacityPlanner from './operations/HttpCapacityPlanner.js';
import HttpProtocolEvolutionPlanner from './operations/HttpProtocolEvolutionPlanner.js';
import HttpReleaseGate from './operations/HttpReleaseGate.js';

function csv(value, fallback) {
  if (Array.isArray(value)) {
    return [...new Set(value.map(String).map((entry) => entry.trim()).filter(Boolean))];
  }
  return [...new Set(String(value ?? fallback).split(',').map((entry) => entry.trim()).filter(Boolean))];
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function normalizeSettings(input = {}) {
  const profile = String(
    input.profile
    || process.env.HTTP_STUDIO_PROFILE
    || (process.env.NODE_ENV === 'production' ? 'production' : 'enterprise'),
  ).trim().toLowerCase();
  const compatibility = resolveHttpStudioCompatibility(profile);
  const manifest = object(input.manifest);
  const openapi = object(input.openapi);
  const limits = object(input.limits);
  const diagnostics = object(input.diagnostics);
  const watch = object(input.watch);
  const lifecycle = object(input.lifecycle);

  if (
    lifecycle.allowListen
    || lifecycle.allowServerCreate
    || lifecycle.allowTransportStart
    || lifecycle.allowTransportAutoStart
    || lifecycle.allowControlPlaneListener
    || lifecycle.allowBackgroundAutoStart
  ) {
    throw new Error(
      'HTTP Studio is transport-passive and cannot own servers, listeners, '
      + 'transport startup, or automatic background work.',
    );
  }

  return Object.freeze({
    enabled: input.enabled ?? parseBoolean(process.env.HTTP_STUDIO_ENABLED, true),
    profile,
    compatibility,
    strict: input.strict
      ?? parseBoolean(process.env.HTTP_STUDIO_STRICT, compatibility.strictConfiguration),
    failFast: input.failFast
      ?? parseBoolean(process.env.HTTP_STUDIO_FAIL_FAST, compatibility.failFast),
    discovery: input.discovery
      ?? parseBoolean(process.env.HTTP_STUDIO_DISCOVERY, compatibility.discoverOnBoot),
    discoveryPaths: csv(
      input.discoveryPaths ?? process.env.HTTP_STUDIO_DISCOVERY_PATHS,
      'app/Http,resources/http-studio/definitions,resources/http-studio/stories,resources/http-studio/scenarios',
    ),
    sourceDirectories: csv(
      input.sourceDirectories ?? process.env.HTTP_STUDIO_SOURCE_DIRS,
      'app/Http,routes/http,resources/assets/js/http,resources/http-studio',
    ),
    registerDefinitions: input.registerDefinitions
      ?? parseBoolean(
        process.env.HTTP_STUDIO_REGISTER_DEFINITIONS,
        compatibility.registerDefinitionsOnBoot,
      ),
    manifest: Object.freeze({
      path: String(
        manifest.path
        || input.manifestPath
        || process.env.HTTP_STUDIO_MANIFEST_PATH
        || 'storage/framework/http-studio/manifests/http-studio.json',
      ),
      clientPath: String(
        manifest.clientPath
        || process.env.HTTP_STUDIO_CLIENT_MANIFEST_PATH
        || 'resources/assets/js/http/generated/http.routes.manifest.js',
      ),
      contractPath: String(
        manifest.contractPath
        || process.env.HTTP_STUDIO_CONTRACT_MANIFEST_PATH
        || 'storage/framework/http-studio/manifests/contracts.json',
      ),
      required: manifest.required ?? input.manifestRequired
        ?? parseBoolean(process.env.HTTP_STUDIO_MANIFEST_REQUIRED, compatibility.requireManifest),
      verifyOnBoot: manifest.verifyOnBoot ?? input.manifestVerifyOnBoot
        ?? parseBoolean(
          process.env.HTTP_STUDIO_MANIFEST_VERIFY_ON_BOOT,
          compatibility.verifyManifestOnBoot,
        ),
      requireSignature: manifest.requireSignature ?? input.manifestRequireSignature
        ?? parseBoolean(process.env.HTTP_STUDIO_MANIFEST_REQUIRE_SIGNATURE, false),
    }),
    openapi: Object.freeze({
      enabled: openapi.enabled
        ?? parseBoolean(process.env.HTTP_STUDIO_OPENAPI_ENABLED, true),
      path: String(
        openapi.path
        || process.env.HTTP_STUDIO_OPENAPI_PATH
        || 'storage/framework/http-studio/openapi/openapi.json',
      ),
      title: String(
        openapi.title
        || process.env.HTTP_STUDIO_OPENAPI_TITLE
        || process.env.APP_NAME
        || 'RawNode HTTP API',
      ),
      version: String(
        openapi.version
        || process.env.HTTP_STUDIO_OPENAPI_VERSION
        || '1.0.0',
      ),
    }),
    limits: Object.freeze({
      maxDefinitions: parseInteger(
        limits.maxDefinitions ?? process.env.HTTP_STUDIO_MAX_DEFINITIONS,
        compatibility.limits.maxDefinitions,
        { min: 1 },
      ),
      maxApplications: parseInteger(
        limits.maxApplications ?? process.env.HTTP_STUDIO_MAX_APPLICATIONS,
        compatibility.limits.maxApplications,
        { min: 1 },
      ),
      maxEndpoints: parseInteger(
        limits.maxEndpoints ?? process.env.HTTP_STUDIO_MAX_ENDPOINTS,
        compatibility.limits.maxEndpoints,
        { min: 1 },
      ),
      maxContractBytes: parseBytes(
        limits.maxContractBytes ?? process.env.HTTP_STUDIO_MAX_CONTRACT_BYTES,
        compatibility.limits.maxContractBytes,
        { min: 1_024 },
      ),
      maxManifestBytes: parseBytes(
        limits.maxManifestBytes ?? process.env.HTTP_STUDIO_MAX_MANIFEST_BYTES,
        compatibility.limits.maxManifestBytes,
        { min: 1_024 },
      ),
      maxIssues: parseInteger(
        limits.maxIssues ?? process.env.HTTP_STUDIO_MAX_ISSUES,
        compatibility.limits.maxIssues,
        { min: 1 },
      ),
      maxSourceBytes: parseBytes(
        limits.maxSourceBytes ?? process.env.HTTP_STUDIO_MAX_SOURCE_BYTES,
        8 * 1024 * 1024,
        { min: 1_024 },
      ),
    }),
    diagnostics: Object.freeze({
      maxDepth: parseInteger(
        diagnostics.maxDepth ?? process.env.HTTP_STUDIO_DIAGNOSTIC_MAX_DEPTH,
        12,
        { min: 1, max: 64 },
      ),
      maxEntries: parseInteger(
        diagnostics.maxEntries ?? process.env.HTTP_STUDIO_DIAGNOSTIC_MAX_ENTRIES,
        256,
        { min: 1, max: 10_000 },
      ),
      maxArrayItems: parseInteger(
        diagnostics.maxArrayItems ?? process.env.HTTP_STUDIO_DIAGNOSTIC_MAX_ARRAY_ITEMS,
        256,
        { min: 1, max: 10_000 },
      ),
      maxStringBytes: parseInteger(
        diagnostics.maxStringBytes ?? process.env.HTTP_STUDIO_DIAGNOSTIC_MAX_STRING_BYTES,
        16_384,
        { min: 64 },
      ),
      maxNodes: parseInteger(
        diagnostics.maxNodes ?? process.env.HTTP_STUDIO_DIAGNOSTIC_MAX_NODES,
        10_000,
        { min: 64 },
      ),
      includeStack: diagnostics.includeStack
        ?? parseBoolean(process.env.HTTP_STUDIO_DIAGNOSTIC_INCLUDE_STACK, false),
    }),
    watch: Object.freeze({
      debounceMs: parseInteger(
        watch.debounceMs ?? process.env.HTTP_STUDIO_WATCH_DEBOUNCE_MS,
        100,
        { min: 10 },
      ),
      persistent: watch.persistent
        ?? parseBoolean(process.env.HTTP_STUDIO_WATCH_PERSISTENT, false),
    }),
    events: input.events ?? parseBoolean(process.env.HTTP_STUDIO_EVENTS, true),
    metrics: input.metrics ?? parseBoolean(process.env.HTTP_STUDIO_METRICS, true),
    metricsPrefix: String(
      input.metricsPrefix
      || process.env.HTTP_STUDIO_METRICS_PREFIX
      || 'rawnode_http_studio',
    ),
    lifecycle: Object.freeze({
      allowListen: false,
      allowServerCreate: false,
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowControlPlaneListener: false,
      allowBackgroundAutoStart: false,
    }),
  });
}

export class HttpStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.provider = options.provider || null;
    this.root = path.resolve(options.root || rootOf(this.app));
    this.settings = normalizeSettings(options.settings || options.config || {});
    this.runtimeSettings = options.runtimeSettings || null;
    this.resolveRouter = options.resolveRouter || (() => resolveService(this.app, 'router', null, { passive: true }));
    this.resolveRouteManager = options.resolveRouteManager || (() => resolveService(this.app, 'routes.manager', null, { passive: true }));
    this.resolveHttpSettings = options.resolveHttpSettings || (() => (
      resolveService(this.app, 'http.settings', null, { passive: true })
      || resolveService(this.app, 'http.config', null, { passive: true })
      || this.runtimeSettings
      || {}
    ));

    this.registry = options.registry || new HttpDefinitionRegistry({
      app: this.app,
      root: this.root,
      paths: this.settings.discoveryPaths,
      maxDefinitions: this.settings.limits.maxDefinitions,
    });
    this.presets = options.presets || new HttpPresetRegistry();
    for (const value of HttpStudioPresets || []) {
      this.presets.register?.(value, { replace: true });
    }
    this.stories = options.stories || new HttpStoryRegistry();
    this.scenarios = options.scenarios || new HttpScenarioRegistry();
    this.sourceDiscovery = options.sourceDiscovery || new HttpSourceDiscovery({
      app: this.app,
      root: this.root,
      directories: this.settings.sourceDirectories,
      maxSourceBytes: this.settings.limits.maxSourceBytes,
    });
    this.routeDiscovery = options.routeDiscovery || new HttpRouteDiscovery({ app: this.app });
    this.clientDiscovery = options.clientDiscovery || new HttpClientDiscovery({ app: this.app, root: this.root });
    this.contractCompiler = options.contractCompiler || new HttpContractCompiler({
      registry: this.registry,
      maxContractBytes: this.settings.limits.maxContractBytes,
    });
    this.serverGraphCompiler = options.serverGraphCompiler || new HttpServerRouteGraphCompiler();
    this.clientGraphCompiler = options.clientGraphCompiler || new HttpClientRouteGraphCompiler();
    this.parityCompiler = options.parityCompiler || new HttpParityCompiler();
    this.clientManifestCompiler = options.clientManifestCompiler || new HttpClientManifestCompiler();
    this.openApiCompiler = options.openApiCompiler || new HttpOpenApiCompiler();
    this.sdkCompiler = options.sdkCompiler || new HttpSdkCompiler();
    this.documentationCompiler = options.documentationCompiler || new HttpDocumentationCompiler();

    this.integrationAnalyzer = options.integrationAnalyzer || new HttpIntegrationAnalyzer({ app: this.app });
    this.runtimeAnalyzer = options.runtimeAnalyzer || new HttpRuntimeAnalyzer({ app: this.app });
    this.analyzers = options.analyzers || {
      contract: new HttpContractAnalyzer(),
      dependencies: new HttpDependencyAnalyzer(),
      parity: new HttpParityAnalyzer(),
      security: new HttpSecurityAnalyzer(),
      cors: new HttpCorsAnalyzer(),
      csrf: new HttpCsrfAnalyzer(),
      proxy: new HttpProxyAnalyzer(),
      idempotency: new HttpIdempotencyAnalyzer(),
      cache: new HttpCacheAnalyzer(),
      streaming: new HttpStreamingAnalyzer(),
      upload: new HttpUploadAnalyzer(),
      webhook: new HttpWebhookAnalyzer(),
      performance: new HttpPerformanceAnalyzer(),
      environment: new HttpEnvironmentAnalyzer(),
      integrations: this.integrationAnalyzer,
      runtime: this.runtimeAnalyzer,
    };
    this.validator = options.validator || new HttpStudioValidator({ analyzers: this.analyzers });
    this.manifestCompiler = options.manifestCompiler || new HttpStudioManifestCompiler();
    this.manifestValidator = options.manifestValidator || new HttpStudioManifestValidator();
    this.manifest = options.manifest || new HttpStudioManifestManager({
      app: this.app,
      root: this.root,
      path: this.settings.manifest.path,
      compiler: this.manifestCompiler,
      validator: this.manifestValidator,
    });
    this.generator = options.generator || new HttpStudioGenerator({ app: this.app, root: this.root });
    this.simulation = options.simulation || new HttpSimulationHarness();
    this.scenarioRunner = options.scenarioRunner || new HttpScenarioRunner({ manager: this });
    this.snapshots = options.snapshots || new HttpSnapshotManager({ app: this.app, root: this.root });
    this.registrar = options.registrar || new HttpDefinitionRegistrar({ registry: this.registry });
    this.capacityPlanner = options.capacityPlanner || new HttpCapacityPlanner();
    this.protocolPlanner = options.protocolPlanner || new HttpProtocolEvolutionPlanner();
    this.releaseGate = options.releaseGate || new HttpReleaseGate({ manager: this });
    this.watcher = null;
    this.booted = false;
    this.closed = false;
    this.lastDiscovery = null;
    this.lastAnalysis = null;
    this.lastDoctor = null;
  }

  async boot(context = {}) {
    if (this.booted || !this.settings.enabled) return this;
    if (
      context.startTransports === true
      || context.allowListener === true
      || context.allowTransportStart === true
      || context.allowTransportAutoStart === true
      || context.allowBackgroundAutoStart === true
    ) {
      throw new Error('HTTP Studio boot may not receive network or automatic-start ownership.');
    }
    if (this.settings.discovery) {
      this.lastDiscovery = await this.ensureDefinitions();
    }
    if (this.settings.manifest.verifyOnBoot) {
      const verification = await this.manifest.verify({
        required: this.settings.manifest.required,
        compareCurrent: true,
        context: await this.manifestContext(),
        signingKey: process.env.HTTP_STUDIO_MANIFEST_HMAC_KEY || null,
        requireSignature: this.settings.manifest.requireSignature,
      });
      if (!verification.ok && this.settings.failFast) {
        const error = new Error('HTTP Studio manifest verification failed.');
        error.code = 'HTTP_STUDIO_MANIFEST_VERIFICATION_FAILED';
        error.details = verification;
        throw error;
      }
    }
    if (this.settings.compatibility.freezeDefinitions) this.registry.freeze();
    this.booted = true;
    return this;
  }

  async ensureDefinitions(options = {}) {
    if (!this.settings.enabled) return { files: 0, loaded: 0, definitions: 0, issues: [] };
    if (this.registry.discovered && options.refresh !== true) {
      return this.lastDiscovery || {
        files: 0,
        loaded: 0,
        definitions: this.registry.all().length,
        issues: [],
      };
    }
    if (options.refresh === true && this.registry.frozen) {
      throw new Error('HTTP Studio definitions are frozen.');
    }
    this.lastDiscovery = await this.registry.discover({
      replace: options.refresh === true,
      paths: options.paths,
    });
    this._indexSecondaryRegistries();
    return this.lastDiscovery;
  }

  _indexSecondaryRegistries() {
    for (const entry of this.registry.all('story')) this.stories.register?.(entry, { replace: true });
    for (const entry of this.registry.all('scenario')) this.scenarios.register?.(entry, { replace: true });
  }

  async catalog(kind = null, options = {}) {
    await this.ensureDefinitions(options);
    if (kind === 'operation') kind = 'endpoint';
    return this.registry.all(kind).map(({ implementation, ...entry }) => entry);
  }

  async show(id, kind = null) {
    await this.ensureDefinitions();
    return this.registry.require(String(id), kind || null);
  }

  async contract(options = {}) {
    await this.ensureDefinitions(options);
    return this.contractCompiler.compile();
  }

  async serverGraph(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    const router = options.router || this.resolveRouter?.() || null;
    return this.serverGraphCompiler.compile({
      router,
      routes: options.routes,
      definitions: contracts.definitions,
    });
  }

  async clientGraph(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    return this.clientGraphCompiler.compile({ definitions: contracts.definitions });
  }

  async graph(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    const server = options.serverGraph || await this.serverGraph({ ...options, contracts });
    const client = options.clientGraph || await this.clientGraph({ ...options, contracts });
    return Object.freeze({
      protocol: 'http',
      definitions: contracts.definitions,
      server,
      client,
    });
  }

  async parity(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    const server = options.serverGraph || await this.serverGraph({ ...options, contracts });
    const client = options.clientGraph || await this.clientGraph({ ...options, contracts });
    return this.parityCompiler.compile(server, client, {
      requireClientParity: options.requireClientParity
        ?? this.settings.compatibility.requireClientParity,
    });
  }

  async clientManifest(options = {}) {
    const graph = options.clientGraph || await this.clientGraph(options);
    return this.clientManifestCompiler.compile(graph);
  }

  async writeClientManifest(options = {}) {
    const manifest = options.manifest || await this.clientManifest(options);
    const output = this.clientManifestCompiler.esm(manifest);
    const file = path.resolve(this.root, options.path || this.settings.manifest.clientPath);
    await writeAtomic(file, output, { mode: 0o644 });
    return { ok: true, path: file, manifest };
  }

  async openApi(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    return this.openApiCompiler.compile({
      definitions: contracts.definitions,
      title: options.title || this.settings.openapi.title,
      version: options.version || this.settings.openapi.version,
      description: options.description,
      servers: options.servers || [],
      schemas: options.schemas || {},
    });
  }

  async writeOpenApi(options = {}) {
    const document = options.document || await this.openApi(options);
    const file = path.resolve(this.root, options.path || this.settings.openapi.path);
    await writeAtomic(file, `${JSON.stringify(document, null, 2)}\n`, { mode: 0o644 });
    return { ok: true, path: file, document };
  }

  async sdk(options = {}) {
    const manifest = options.manifest || await this.clientManifest(options);
    return this.sdkCompiler.compile(manifest, options);
  }

  async writeSdk(options = {}) {
    const source = options.source || await this.sdk(options);
    const file = path.resolve(
      this.root,
      options.path || 'resources/assets/js/http/generated/http.client.js',
    );
    await writeAtomic(file, source, { mode: 0o644 });
    return { ok: true, path: file, sourceBytes: Buffer.byteLength(source) };
  }

  async documentation(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    return this.documentationCompiler.compile({ definitions: contracts.definitions });
  }

  async runtimeSnapshot() {
    const runtimeSettings = this.resolveHttpSettings?.() || this.runtimeSettings || {};
    const analysis = this.runtimeAnalyzer.analyze({
      runtimeSettings,
      diagnosticLimits: this.settings.diagnostics,
    });
    return projectDiagnostic({
      available: true,
      listenerOwned: false,
      transportOwned: false,
      booted: this.booted,
      closed: this.closed,
      provider: this.provider?.constructor?.name || null,
      manager: analysis,
      routeManager: this.resolveRouteManager?.() ? { available: true } : { available: false },
    }, this.settings.diagnostics);
  }

  async analysisContext(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    const parity = options.parity || await this.parity({ ...options, contracts });
    const runtimeSettings = this.resolveHttpSettings?.() || this.runtimeSettings || {};
    return {
      app: this.app,
      profile: this.settings.profile,
      environment: process.env.APP_ENV || process.env.NODE_ENV || 'development',
      contracts,
      parity,
      runtimeSettings,
      diagnosticLimits: this.settings.diagnostics,
      listenerOwner: 'serve',
    };
  }

  async analyses(options = {}) {
    if (this.lastAnalysis && options.refresh !== true) return this.lastAnalysis;
    const context = await this.analysisContext(options);
    const output = Object.create(null);
    for (const [name, analyzer] of Object.entries(this.analyzers)) {
      try {
        output[name] = await analyzer.analyze(context);
      } catch (error) {
        output[name] = {
          ok: false,
          errors: 1,
          warnings: 0,
          issues: [{
            code: 'HTTP_ANALYZER_FAILED',
            severity: 'error',
            area: name,
            message: error?.message || String(error),
          }],
        };
      }
    }
    this.lastAnalysis = Object.freeze(output);
    return this.lastAnalysis;
  }

  async validate(options = {}) {
    const context = await this.analysisContext(options);
    const report = await this.validator.validate(context);
    return report.toJSON?.() || report;
  }

  async sources() {
    return this.sourceDiscovery.discover();
  }

  async manifestContext(options = {}) {
    const contracts = options.contracts || await this.contract(options);
    const serverGraph = options.serverGraph || await this.serverGraph({ ...options, contracts });
    const clientGraph = options.clientGraph || await this.clientGraph({ ...options, contracts });
    const parity = options.parity || this.parityCompiler.compile(serverGraph, clientGraph, {
      requireClientParity: this.settings.compatibility.requireClientParity,
    });
    const sources = options.sources || await this.sources();
    const analysis = options.analysis || await this.analyses({ ...options, contracts, parity });
    return {
      profile: this.settings.profile,
      contracts,
      serverGraph,
      clientGraph,
      parity,
      sources,
      analysis,
    };
  }

  async doctor(options = {}) {
    if (options.refresh) {
      this.lastAnalysis = null;
      await this.ensureDefinitions({ refresh: true });
    } else {
      await this.ensureDefinitions();
    }
    const validation = await this.validate(options);
    const parity = await this.parity(options);
    const manifest = await this.manifest.verify({
      required: options.requireManifest ?? this.settings.manifest.required,
      compareCurrent: options.compareCurrent === true,
      context: await this.manifestContext(options),
      signingKey: process.env.HTTP_STUDIO_MANIFEST_HMAC_KEY || null,
      requireSignature: this.settings.manifest.requireSignature,
    });
    const report = {
      ok: validation.ok && parity.ok && manifest.ok,
      profile: this.settings.profile,
      root: this.root,
      listenerOwned: false,
      transportOwned: false,
      backgroundOwned: false,
      definitions: this.registry.counts(),
      validation,
      parity,
      manifest,
      runtime: await this.runtimeSnapshot(),
      integrations: this.integrationAnalyzer.analyze(),
      discovery: this.lastDiscovery,
    };
    this.lastDoctor = projectDiagnostic(report, this.settings.diagnostics);
    return this.lastDoctor;
  }

  async generate(kind, name, options = {}) {
    return this.generator.generate(kind, name, options);
  }

  async simulate(type, options = {}) {
    return this.simulation.simulate(type, options);
  }

  async capacity(options = {}) {
    return this.capacityPlanner.plan({
      contracts: options.contracts || await this.contract(options),
      runtimeSettings: this.resolveHttpSettings?.() || {},
    });
  }

  async protocolPlan(previous = {}, current = null) {
    return this.protocolPlanner.plan(previous, current || await this.contract());
  }

  async release(options = {}) {
    return this.releaseGate.evaluate(options);
  }

  async startWatch(options = {}) {
    if (!this.watcher) {
      this.watcher = new HttpStudioWatcher({
        app: this.app,
        root: this.root,
        directories: this.settings.sourceDirectories,
        debounceMs: options.debounceMs || this.settings.watch.debounceMs,
        persistent: options.persistent ?? this.settings.watch.persistent,
        callback: async () => {
          if (!this.registry.frozen) {
            this.lastAnalysis = null;
            await this.ensureDefinitions({ refresh: true });
          }
        },
      });
    }
    return this.watcher.start();
  }

  snapshot() {
    return projectDiagnostic({
      version: '1.0.0',
      profile: this.settings.profile,
      root: this.root,
      booted: this.booted,
      closed: this.closed,
      definitions: this.registry.snapshot(),
      doctor: this.lastDoctor,
      manifest: this.manifest.snapshot(),
      watcher: this.watcher?.status?.() || { active: false },
      listenerOwned: false,
      transportOwned: false,
    }, this.settings.diagnostics);
  }

  async close() {
    if (this.closed) return true;
    await this.watcher?.close?.();
    this.closed = true;
    return true;
  }
}

export { normalizeSettings as normalizeHttpStudioSettings };
export default HttpStudioManager;
