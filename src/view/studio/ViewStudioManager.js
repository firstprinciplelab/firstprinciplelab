'use strict';

import path from 'node:path';

import {
  callFirst,
  errorSnapshot,
  parseBoolean,
  parseInteger,
  redact,
  resolveService,
  rootOf,
} from './support/index.js';

import ViewDefinitionRegistry
  from './registry/ViewDefinitionRegistry.js';

import ViewStoryLoader
  from './registry/ViewStoryLoader.js';

import ViewComponentRegistry
  from './registry/ViewComponentRegistry.js';

import ViewPresetRegistry
  from './registry/ViewPresetRegistry.js';

import ViewSourceDiscovery
  from './discovery/ViewSourceDiscovery.js';

import ViewSourceAnalyzer
  from './analysis/ViewSourceAnalyzer.js';

import ViewDependencyAnalyzer
  from './analysis/ViewDependencyAnalyzer.js';

import ViewSecurityAnalyzer
  from './analysis/ViewSecurityAnalyzer.js';

import ViewAccessibilityAnalyzer
  from './analysis/ViewAccessibilityAnalyzer.js';

import ViewMarkdownAnalyzer
  from './analysis/ViewMarkdownAnalyzer.js';

import ViewDefinitionAnalyzer
  from './analysis/ViewDefinitionAnalyzer.js';

import ViewIntegrationAnalyzer
  from './analysis/ViewIntegrationAnalyzer.js';

import ViewPerformanceBudgetAnalyzer
  from './analysis/ViewPerformanceBudgetAnalyzer.js';

import ViewStudioValidator
  from './validation/ViewStudioValidator.js';

import ViewLintReport
  from './validation/ViewLintReport.js';

import ViewStudioManifestCompiler
  from './manifest/ViewStudioManifestCompiler.js';

import ViewStudioManifestManager
  from './manifest/ViewStudioManifestManager.js';

import ViewStudioGenerator
  from './generation/ViewStudioGenerator.js';

import ViewRuntimeRegistrar
  from './runtime/ViewRuntimeRegistrar.js';

import ViewStudioWatcher
  from './runtime/ViewStudioWatcher.js';

import ViewStudioScenarioRunner
  from './testing/ViewStudioScenarioRunner.js';

import ViewStudioSnapshotManager
  from './testing/ViewStudioSnapshotManager.js';

import ViewStudioServer
  from './preview/ViewStudioServer.js';

function settings(input = {}) {
  return Object.freeze({
    enabled:
      input.enabled
      ?? parseBoolean(
        process.env
          .VIEW_STUDIO_ENABLED,
        true,
      ),

    profile:
      String(
        input.profile
        || process.env
          .VIEW_STUDIO_PROFILE
        || 'enterprise',
      ),

    strict:
      input.strict
      ?? parseBoolean(
        process.env
          .VIEW_STUDIO_STRICT,
        true,
      ),

    discovery:
      input.discovery
      ?? parseBoolean(
        process.env
          .VIEW_STUDIO_DISCOVERY,
        true,
      ),

    discoveryPaths:
      (
        input.discoveryPaths
        || process.env
          .VIEW_STUDIO_DISCOVERY_PATHS
        || 'app/View,resources/view-studio/stories,resources/view-studio/fixtures'
      )
        .toString()
        .split(',')
        .map(
          (entry) => (
            entry.trim()
          ),
        )
        .filter(Boolean),

    sourceDirectories:
      (
        input.sourceDirectories
        || process.env
          .VIEW_STUDIO_SOURCE_DIRS
        || 'resources/views'
      )
        .toString()
        .split(',')
        .map(
          (entry) => (
            entry.trim()
          ),
        )
        .filter(Boolean),

    manifestPath:
      String(
        input.manifestPath
        || process.env
          .VIEW_STUDIO_MANIFEST_PATH
        || 'storage/framework/view-studio/manifests/view-studio.json',
      ),

    manifestRequired:
      input.manifestRequired
      ?? parseBoolean(
        process.env
          .VIEW_STUDIO_MANIFEST_REQUIRED,
        false,
      ),

    manifestVerifyOnBoot:
      input.manifestVerifyOnBoot
      ?? parseBoolean(
        process.env
          .VIEW_STUDIO_MANIFEST_VERIFY_ON_BOOT,
        false,
      ),

    registerOnBoot:
      input.registerOnBoot
      ?? parseBoolean(
        process.env
          .VIEW_STUDIO_REGISTER_ON_BOOT,
        true,
      ),

    maxDefinitions:
      parseInteger(
        input.maxDefinitions
        ?? process.env
          .VIEW_STUDIO_MAX_DEFINITIONS,
        10_000,
        {
          min: 1,
        },
      ),

    maxSourceBytes:
      parseInteger(
        input.maxSourceBytes
        ?? process.env
          .VIEW_STUDIO_MAX_SOURCE_BYTES,
        8 * 1024 * 1024,
        {
          min: 1,
        },
      ),

    maxManifestBytes:
      parseInteger(
        input.maxManifestBytes
        ?? process.env
          .VIEW_STUDIO_MAX_MANIFEST_BYTES,
        16 * 1024 * 1024,
        {
          min: 1,
        },
      ),

    maxIssues:
      parseInteger(
        input.maxIssues
        ?? process.env
          .VIEW_STUDIO_MAX_ISSUES,
        1_000,
        {
          min: 1,
        },
      ),

    diagnostics:
      Object.freeze({
        maxDepth:
          parseInteger(
            input.diagnostics?.maxDepth
            ?? process.env
              .VIEW_STUDIO_DIAGNOSTIC_MAX_DEPTH,
            12,
            {
              min: 1,
              max: 64,
            },
          ),

        maxEntries:
          parseInteger(
            input.diagnostics?.maxEntries
            ?? process.env
              .VIEW_STUDIO_DIAGNOSTIC_MAX_ENTRIES,
            256,
            {
              min: 1,
              max: 100_000,
            },
          ),

        maxArrayItems:
          parseInteger(
            input.diagnostics?.maxArrayItems
            ?? process.env
              .VIEW_STUDIO_DIAGNOSTIC_MAX_ARRAY_ITEMS,
            256,
            {
              min: 1,
              max: 100_000,
            },
          ),

        maxStringBytes:
          parseInteger(
            input.diagnostics?.maxStringBytes
            ?? process.env
              .VIEW_STUDIO_DIAGNOSTIC_MAX_STRING_BYTES,
            16_384,
            {
              min: 16,
              max: 16 * 1024 * 1024,
            },
          ),

        maxNodes:
          parseInteger(
            input.diagnostics?.maxNodes
            ?? process.env
              .VIEW_STUDIO_DIAGNOSTIC_MAX_NODES,
            10_000,
            {
              min: 1,
              max: 1_000_000,
            },
          ),

        includeStack:
          input.diagnostics?.includeStack
          ?? parseBoolean(
            process.env
              .VIEW_STUDIO_DIAGNOSTIC_INCLUDE_STACK,
            false,
          ),
      }),

    host:
      String(
        input.host
        || process.env
          .VIEW_STUDIO_PREVIEW_HOST
        || '127.0.0.1',
      ),

    port:
      parseInteger(
        input.port
        ?? process.env
          .VIEW_STUDIO_PREVIEW_PORT,
        0,
        {
          min: 0,
          max: 65_535,
        },
      ),

    watchDebounceMs:
      parseInteger(
        input.watchDebounceMs
        ?? process.env
          .VIEW_STUDIO_WATCH_DEBOUNCE_MS,
        100,
        {
          min: 10,
        },
      ),
  });
}

export class ViewStudioManager {
  constructor(options = {}) {
    this.app =
      options.app || null;

    this.root =
      path.resolve(
        options.root
        || rootOf(this.app),
      );

    this.view =
      options.view
      || resolveService(
        this.app,
        'view',
      )
      || resolveService(
        this.app,
        'view.manager',
      )
      || null;

    this.settings =
      settings(
        options.settings || {},
      );

    this.registry =
      options.registry
      || new ViewDefinitionRegistry({
        app:
          this.app,
        root:
          this.root,
        paths:
          this.settings
            .discoveryPaths,
        maxDefinitions:
          this.settings
            .maxDefinitions,
      });

    this.stories =
      new ViewStoryLoader(
        this.registry,
      );

    this.components =
      new ViewComponentRegistry(
        this.registry,
      );

    this.presets =
      new ViewPresetRegistry();

    this.sourceDiscovery =
      new ViewSourceDiscovery({
        app:
          this.app,
        root:
          this.root,
        directories:
          this.settings
            .sourceDirectories,
        maxSourceBytes:
          this.settings
            .maxSourceBytes,
      });

    this.sourceAnalyzer =
      new ViewSourceAnalyzer({
        root:
          this.root,
        maxBytes:
          this.settings
            .maxSourceBytes,
      });

    this.dependencyAnalyzer =
      new ViewDependencyAnalyzer();

    this.securityAnalyzer =
      new ViewSecurityAnalyzer({
        root:
          this.root,
      });

    this.accessibilityAnalyzer =
      new ViewAccessibilityAnalyzer({
        root:
          this.root,
      });

    this.markdownAnalyzer =
      new ViewMarkdownAnalyzer({
        root:
          this.root,
      });

    this.definitionAnalyzer =
      new ViewDefinitionAnalyzer();

    this.integrationAnalyzer =
      new ViewIntegrationAnalyzer(
        this.app,
        this.settings.diagnostics,
      );

    this.performanceAnalyzer =
      new ViewPerformanceBudgetAnalyzer();

    this.validator =
      new ViewStudioValidator();

    this.runtimeRegistrar =
      new ViewRuntimeRegistrar({
        view:
          this.view,
        root:
          this.root,
      });

    this.generator =
      new ViewStudioGenerator({
        app:
          this.app,
        root:
          this.root,
      });

    this.scenarios =
      new ViewStudioScenarioRunner({
        manager:
          this,
      });

    this.snapshots =
      new ViewStudioSnapshotManager({
        root:
          this.root,
      });

    this.manifest =
      new ViewStudioManifestManager({
        root:
          this.root,
        path:
          this.settings
            .manifestPath,
        maxBytes:
          this.settings
            .maxManifestBytes,
        compiler:
          new ViewStudioManifestCompiler({
            registry:
              this.registry,
            sourceDiscovery:
              this.sourceDiscovery,
            maxBytes:
              this.settings
                .maxManifestBytes,
            analyzers:
              [
                {
                  id:
                    'ViewDefinitionAnalyzer',
                  analyze:
                    async ({
                      registry,
                    }) => (
                      this.definitionAnalyzer
                        .analyze(registry)
                    ),
                },
                {
                  id:
                    'ViewSourceAnalyzer',
                  analyze:
                    async ({
                      sources,
                    }) => (
                      this.sourceAnalyzer
                        .analyze({
                          sources,
                        })
                    ),
                },
                {
                  id:
                    'ViewSecurityAnalyzer',
                  analyze:
                    async ({
                      sources,
                    }) => (
                      this.securityAnalyzer
                        .analyze({
                          sources,
                        })
                    ),
                },
                {
                  id:
                    'ViewAccessibilityAnalyzer',
                  analyze:
                    async ({
                      sources,
                    }) => (
                      this.accessibilityAnalyzer
                        .analyze({
                          sources,
                        })
                    ),
                },
                {
                  id:
                    'ViewMarkdownAnalyzer',
                  analyze:
                    async ({
                      sources,
                    }) => (
                      this.markdownAnalyzer
                        .analyze({
                          sources,
                        })
                    ),
                },
              ],
          }),
      });

    this.discovered = false;
    this.booted = false;
    this.server = null;
    this.watcher = null;
    this.lastDiscovery = null;
    this.lastRuntimeRegistration =
      null;
  }

  async ensureDefinitions(
    options = {},
  ) {
    if (
      this.discovered
      && options.refresh !== true
    ) {
      return this.registry;
    }

    if (options.refresh === true) {
      this.registry.entries.clear();
      this.registry.revision += 1;
      this.runtimeRegistrar.clearState();
    }

    this.lastDiscovery =
      await this.registry.discover();

    this.discovered = true;

    return this.registry;
  }

  async boot() {
    if (
      this.booted
      || !this.settings.enabled
    ) {
      return this;
    }

    if (this.settings.discovery) {
      await this.ensureDefinitions();

      if (
        this.settings.registerOnBoot
      ) {
        this.lastRuntimeRegistration =
          await this
            .registerRuntimeDefinitions();
      }
    }

    if (
      this.settings
        .manifestVerifyOnBoot
    ) {
      const verification =
        await this.manifest.verify({
          required:
            this.settings
              .manifestRequired,
          expected:
            this.settings.discovery
              ? await this.manifest
                  .build({
                    profile:
                      this.settings.profile,
                  })
              : null,
        });

      if (
        !verification.ok
        && this.settings.strict
      ) {
        const error =
          new Error(
            'View Studio manifest verification failed during boot.',
          );

        error.verification =
          verification;

        throw error;
      }
    }

    this.booted = true;

    return this;
  }

  async registerRuntimeDefinitions() {
    await this.ensureDefinitions();

    return this.runtimeRegistrar
      .registerAll(
        this.registry.all(),
        {
          app:
            this.app,
          manager:
            this,
        },
      );
  }

  async catalog(kind = null) {
    await this.ensureDefinitions();

    return this.registry.all(kind)
      .map(
        (entry) => {
          const output = {
            ...entry,
          };

          delete output.class;

          return redact(output);
        },
      );
  }

  async show(
    id,
    kind = null,
  ) {
    await this.ensureDefinitions();

    const definition =
      this.registry.require(
        id,
        kind,
      );

    const output = {
      ...definition,
    };

    delete output.class;

    return redact(output);
  }

  async discoverSources() {
    return this.sourceDiscovery
      .discover();
  }

  async analyses() {
    await this.ensureDefinitions();

    const discovered =
      await this.discoverSources();

    const source =
      await this.sourceAnalyzer
        .analyze({
          sources:
            discovered.sources,
        });

    const dependencies =
      this.dependencyAnalyzer
        .analyze({
          graph:
            source.graph,
          sources:
            discovered.sources,
        });

    return {
      sources:
        discovered,
      definitions:
        this.definitionAnalyzer
          .analyze(
            this.registry,
          ),
      source,
      dependencies,
      security:
        await this.securityAnalyzer
          .analyze({
            sources:
              discovered.sources,
          }),
      accessibility:
        await this
          .accessibilityAnalyzer
          .analyze({
            sources:
              discovered.sources,
          }),
      markdown:
        await this
          .markdownAnalyzer
          .analyze({
            sources:
              discovered.sources,
          }),
      integrations:
        await this.integrationAnalyzer
          .all(),
    };
  }

  async validate(options = {}) {
    await this.ensureDefinitions({
      refresh:
        options.refresh === true,
    });

    const discovered =
      await this.discoverSources();

    const analyses =
      await this.analyses();

    const issues = [
      ...discovered.issues,
      ...this.validator
        .validate(
          this.registry,
          {
            sources:
              discovered.sources,
            strict:
              options.strict
              ?? this.settings.strict,
          },
        )
        .issues,
      ...analyses.definitions.issues,
      ...analyses.source.issues,
      ...analyses.dependencies.issues,
      ...analyses.security.issues,
      ...analyses.accessibility.issues,
      ...analyses.markdown.issues,
    ];

    const limited =
      issues.slice(
        0,
        this.settings.maxIssues,
      );

    const report =
      new ViewLintReport(
        limited,
      ).toJSON();

    const strict =
      options.strict
      ?? this.settings.strict;

    return {
      ...report,
      strict,
      truncated:
        issues.length
        > limited.length,
      totalBeforeLimit:
        issues.length,
      ok:
        strict
          ? limited.every(
              (issue) => (
                ![
                  'error',
                  'critical',
                  'warning',
                ].includes(
                  issue.severity,
                )
              ),
            )
          : limited.every(
              (issue) => (
                ![
                  'error',
                  'critical',
                ].includes(
                  issue.severity,
                )
              ),
            ),
    };
  }

  async render(
    viewName,
    data = {},
    options = {},
  ) {
    if (!this.view) {
      throw new Error(
        'RawNode View runtime is unavailable.',
      );
    }

    const format =
      options.format
      || options.type
      || 'rnv';

    if (
      format === 'markdown'
      && typeof this.view
        .renderMarkdown
        === 'function'
    ) {
      return this.view
        .renderMarkdown(
          viewName,
          data,
          options,
        );
    }

    if (
      format === 'docs'
      && typeof this.view
        .renderDocs
        === 'function'
    ) {
      return this.view
        .renderDocs(
          viewName,
          data,
          options,
        );
    }

    if (
      options.universal === true
      && typeof this.view
        .renderUniversal
        === 'function'
    ) {
      return this.view
        .renderUniversal(
          viewName,
          data,
          options,
        );
    }

    const result =
      await callFirst(
        [this.view],
        [
          'render',
          'make',
          'renderView',
        ],
        viewName,
        data,
        options,
      );

    if (result === undefined) {
      throw new Error(
        'RawNode View runtime does not expose a supported render method.',
      );
    }

    return result;
  }

  async renderDefinition(
    id,
    data = {},
    options = {},
  ) {
    await this.ensureDefinitions();

    const definition =
      this.registry.require(id);

    if (!definition.view) {
      throw new Error(
        `View definition [${id}] has no renderable view.`,
      );
    }

    return this.render(
      definition.view,
      data,
      {
        format:
          definition.format,
        universal:
          definition.kind
          === 'universal-view',
        ...options,
      },
    );
  }

  async story(id) {
    await this.ensureDefinitions();

    const story =
      this.stories.require(id);

    const output = {
      ...story,
    };

    delete output.class;

    return output;
  }

  async runScenario(id) {
    const story =
      await this.story(id);

    return this.scenarios.run({
      id:
        story.id,
      subject:
        story.subject,
      state:
        story.state,
      expected:
        story.expected,
    });
  }

  async snapshotStory(
    id,
    {
      update = false,
    } = {},
  ) {
    const result =
      await this.runScenario(id);

    const snapshot = {
      id:
        result.id,
      subject:
        result.subject,
      view:
        result.view,
      status:
        result.status,
      bytes:
        result.bytes,
      output:
        result.output,
      passed:
        result.passed,
    };

    return update
      ? this.snapshots
          .update(
            id,
            snapshot,
          )
      : this.snapshots
          .compare(
            id,
            snapshot,
          );
  }

  async runtimeSnapshot() {
    const failures = [];

    const probe =
      async (
        area,
        targets,
        methods,
      ) => {
        try {
          const value =
            await callFirst(
              targets,
              methods,
            );

          return redact(
            value ?? null,
            [],
            '[REDACTED]',
            this.settings.diagnostics,
          );
        } catch (error) {
          const failure = {
            area,
            error:
              errorSnapshot(
                error,
                this.settings
                  .diagnostics,
              ),
          };

          failures.push(failure);

          return {
            ok: false,
            ...failure,
          };
        }
      };

    const cache =
      resolveService(
        this.app,
        'view.cache',
      )
      || this.view?.cacheManager
      || this.view?.cache
      || null;

    const profiler =
      resolveService(
        this.app,
        'view.profiler',
      )
      || this.view?.profiler
      || null;

    const health =
      await probe(
        'view',
        [this.view],
        [
          'health',
          'diagnostics',
          'snapshot',
          'status',
        ],
      );

    const cacheSnapshot =
      await probe(
        'cache',
        [cache],
        [
          'snapshot',
          'status',
          'stats',
          'health',
        ],
      );

    const profilerSnapshot =
      await probe(
        'profiler',
        [profiler],
        [
          'snapshot',
          'status',
          'metrics',
        ],
      );

    return {
      ok:
        Boolean(this.view)
        && failures.length === 0,
      available:
        Boolean(this.view),
      health,
      cache:
        cacheSnapshot,
      profiler:
        profilerSnapshot,
      failures,
    };
  }

  async manifestStatus(options = {}) {
    return this.manifest.verify({
      required:
        options.required
        ?? this.settings
          .manifestRequired,
      expected:
        options.compareCurrent
          ? await this.manifest
              .build({
                profile:
                  this.settings.profile,
              })
          : null,
    });
  }

  async doctor(options = {}) {
    const failures = [];

    const run =
      async (
        area,
        callback,
        fallback,
      ) => {
        try {
          return await callback();
        } catch (error) {
          const failure = {
            area,
            error:
              errorSnapshot(
                error,
                this.settings
                  .diagnostics,
              ),
          };

          failures.push(failure);

          return {
            ...fallback,
            ok: false,
            failure,
          };
        }
      };

    const validation =
      await run(
        'validation',
        () => this.validate({
          strict:
            options.strict,
          refresh:
            options.refresh,
        }),
        {
          errors: 1,
          warnings: 0,
          issues: [],
        },
      );

    const manifest =
      await run(
        'manifest',
        () => this.manifestStatus({
          required:
            options.requireManifest,
          compareCurrent:
            options.compareCurrent,
        }),
        {
          missing: true,
          issues: [],
        },
      );

    const runtime =
      await run(
        'runtime',
        () => this.runtimeSnapshot(),
        {
          available:
            Boolean(this.view),
          failures: [],
        },
      );

    const discovered =
      await run(
        'sources',
        () => this.discoverSources(),
        {
          sources: [],
          issues: [],
        },
      );

    const report = {
      ok:
        this.settings.enabled
        && runtime.available
        && runtime.ok !== false
        && validation.ok
        && manifest.ok
        && failures.length === 0,

      enabled:
        this.settings.enabled,

      profile:
        this.settings.profile,

      environment:
        String(
          process.env.APP_ENV
          || process.env.NODE_ENV
          || 'development',
        ),

      root:
        this.root,

      definitions:
        this.registry.all().length,

      sources:
        discovered.sources?.length
        || 0,

      runtime,
      validation,
      manifest,

      registration:
        this.lastRuntimeRegistration,

      failures,

      remediation: {
        runtime:
          runtime.available
            ? null
            : 'Register RawNode View before View Studio.',

        manifest:
          manifest.missing
            ? 'Run: node raw view:manifest:build --write'
            : null,
      },
    };

    return redact(
      report,
      [],
      '[REDACTED]',
      this.settings.diagnostics,
    );
  }

  async cacheStatus() {
    const cache =
      resolveService(
        this.app,
        'view.cache',
      )
      || this.view?.cache;

    return (
      await callFirst(
        [cache],
        [
          'snapshot',
          'status',
          'stats',
        ],
      )
      || {
        available:
          Boolean(cache),
      }
    );
  }

  async cacheForget(key) {
    const cache =
      resolveService(
        this.app,
        'view.cache',
      )
      || this.view?.cache;

    const result =
      await callFirst(
        [cache, this.view],
        [
          'forget',
          'forgetView',
          'invalidate',
        ],
        key,
      );

    return {
      ok:
        result !== undefined,
      key,
      result,
    };
  }

  async profile(viewName, data = {}) {
    const start =
      performance.now();

    const rendered =
      await this.render(
        viewName,
        data,
      );

    const durationMs =
      performance.now()
      - start;

    const output =
      typeof rendered === 'string'
        ? rendered
        : rendered?.html
        || String(rendered ?? '');

    return {
      view:
        viewName,
      durationMs,
      outputBytes:
        Buffer.byteLength(output),
    };
  }

  async release(options = {}) {
    const validation =
      await this.validate({
        strict: true,
      });

    const manifest =
      await this.manifestStatus({
        required:
          options.requireManifest
          ?? true,
        compareCurrent:
          true,
      });

    const runtime =
      await this.runtimeSnapshot();

    const budget =
      this.performanceAnalyzer
        .analyze(runtime);

    const blockers = [];

    if (!validation.ok) {
      blockers.push({
        code:
          'VIEW_RELEASE_VALIDATION',
        message:
          'View Studio validation failed.',
      });
    }

    if (!manifest.ok) {
      blockers.push({
        code:
          'VIEW_RELEASE_MANIFEST',
        message:
          'View Studio manifest verification failed.',
      });
    }

    if (
      budget.issues.some(
        (issue) => (
          issue.severity === 'error'
        ),
      )
    ) {
      blockers.push({
        code:
          'VIEW_RELEASE_BUDGET',
        message:
          'View performance budget failed.',
      });
    }

    return {
      ok:
        blockers.length === 0,
      blockers,
      validation,
      manifest,
      runtime,
      budget,
      evidence: {
        manifest:
          manifest.buildId
          || manifest.manifest
            ?.buildId
          || null,
        definitions:
          this.registry.all().length,
        generatedAt:
          new Date().toISOString(),
      },
    };
  }

  async generate(
    kind,
    name,
    options = {},
  ) {
    return this.generator
      .generate(
        kind,
        name,
        options,
      );
  }

  async startWatch(options = {}) {
    if (!this.watcher) {
      this.watcher =
        new ViewStudioWatcher({
          app:
            this.app,
          root:
            this.root,
          debounceMs:
            options.debounceMs
            || this.settings
              .watchDebounceMs,
          persistent:
            options.persistent
            === true,
          callback:
            async () => {
              this.discovered = false;
              this.runtimeRegistrar
                .clearState();

              await this
                .ensureDefinitions({
                  refresh: true,
                });

              await this
                .registerRuntimeDefinitions();

              const events =
                resolveService(
                  this.app,
                  'events',
                )
                || resolveService(
                  this.app,
                  'event.dispatcher',
                );

              await callFirst(
                [events],
                [
                  'dispatch',
                  'emit',
                  'publish',
                ],
                'view:studio:changed',
                {
                  revision:
                    this.registry
                      .revision,
                },
              );
            },
        });
    }

    return this.watcher.start();
  }

  watchStatus() {
    return this.watcher
      ?.status()
      || {
        active: false,
      };
  }

  async startServer(options = {}) {
    if (!this.server) {
      this.server =
        new ViewStudioServer({
          manager:
            this,
          host:
            options.host
            || this.settings.host,
          port:
            options.port
            ?? this.settings.port,
          token:
            options.token,
        });
    }

    return this.server.start(
      options,
    );
  }

  async close() {
    await this.watcher
      ?.close?.();

    await this.server
      ?.close?.();

    this.watcher = null;
    this.server = null;
  }
}

export default ViewStudioManager;
