'use strict';

import {
  callFirst,
  commandArgument,
  commandOption,
  parseBoolean,
  parseInteger,
  parseJson,
  redact,
  resolveService,
  toArray,
} from '../support/index.js';

function signalOf(context) {
  return (
    context?.signal
    || context?.abortSignal
    || context?.bootContext?.signal
    || null
  );
}

async function waitForAbort(signal) {
  if (!signal) {
    return new Promise(() => {});
  }

  if (signal.aborted) {
    return;
  }

  await new Promise(
    (resolve) => {
      signal.addEventListener(
        'abort',
        resolve,
        {
          once: true,
        },
      );
    },
  );
}

function sourceValue(value) {
  if (value === undefined) {
    return '';
  }

  return String(value);
}

class ViewStudioCommand {
  constructor(
    manager,
    definition,
  ) {
    this.manager =
      manager;

    Object.assign(
      this,
      {
        aliases: [],
        examples: [],
        outputFormats: [
          'text',
          'json',
        ],
        processMode:
          'finite',
        boot:
          'application',
        bootProfile:
          'application',
        requiredServices: [],
        destructive:
          false,
        remoteAllowed:
          true,
        allowTransportStart:
          false,
        allowTransportAutoStart:
          false,
        allowBackgroundStart:
          false,
        allowBackgroundAutoStart:
          false,
        ...definition,
      },
    );

    this.name =
      String(this.signature)
        .trim()
        .split(/\s+/)[0];
  }

  async handle(
    input = {},
    context = {},
  ) {
    return this.run(
      input,
      context,
    );
  }

  async execute(
    input = {},
    context = {},
  ) {
    return this.run(
      input,
      context,
    );
  }
}

function command(
  manager,
  definition,
) {
  return new ViewStudioCommand(
    manager,
    definition,
  );
}

function generator(
  manager,
  name,
  kind,
  description,
) {
  return command(
    manager,
    {
      signature:
        `${name} {name} `
        + `{--view=} `
        + `{--format=} `
        + `{--state=} `
        + `{--tag-name=} `
        + `{--universal} `
        + `{--dry-run} `
        + `{--diff} `
        + `{--force} `
        + `{--json}`,

      description,

      boot:
        'none',

      bootProfile:
        'none',

      async run(input) {
        return manager.generate(
          kind,
          commandArgument(
            input,
            'name',
          ),
          {
            view:
              commandOption(
                input,
                'view',
              ),

            format:
              commandOption(
                input,
                'format',
              ),

            state:
              commandOption(
                input,
                'state',
              ),

            tagName:
              commandOption(
                input,
                'tag-name',
              ),

            universal:
              parseBoolean(
                commandOption(
                  input,
                  'universal',
                ),
                false,
              ),

            dryRun:
              parseBoolean(
                commandOption(
                  input,
                  'dry-run',
                ),
                false,
              ),

            diff:
              parseBoolean(
                commandOption(
                  input,
                  'diff',
                ),
                false,
              ),

            force:
              parseBoolean(
                commandOption(
                  input,
                  'force',
                ),
                false,
              ),
          },
        );
      },
    },
  );
}

function catalogCommand(
  manager,
  signature,
  description,
  kind,
) {
  return command(
    manager,
    {
      signature,
      description,

      async run() {
        return {
          definitions:
            await manager.catalog(kind),
        };
      },
    },
  );
}

function showCommand(
  manager,
  signature,
  description,
  kind = null,
) {
  return command(
    manager,
    {
      signature,
      description,

      async run(input) {
        return manager.show(
          commandArgument(
            input,
            'id',
          ),
          kind,
        );
      },
    },
  );
}

export function createViewStudioCommands(
  manager,
) {
  const commands = [
    generator(
      manager,
      'make:view-definition',
      'view',
      'Generate an application-owned View definition.',
    ),

    generator(
      manager,
      'make:view-layout',
      'layout',
      'Generate a View layout definition.',
    ),

    generator(
      manager,
      'make:view-component',
      'component',
      'Generate a View component definition.',
    ),

    generator(
      manager,
      'make:view-partial',
      'partial',
      'Generate a View partial definition.',
    ),

    generator(
      manager,
      'make:view-macro',
      'macro',
      'Generate a View macro library definition.',
    ),

    generator(
      manager,
      'make:view-helper',
      'helper',
      'Generate a View helper definition.',
    ),

    generator(
      manager,
      'make:view-filter',
      'filter',
      'Generate a View filter/helper definition.',
    ),

    generator(
      manager,
      'make:view-directive',
      'directive',
      'Generate a View directive definition.',
    ),

    generator(
      manager,
      'make:view-global',
      'global',
      'Generate a View global definition.',
    ),

    generator(
      manager,
      'make:view-composer',
      'composer',
      'Generate a View composer definition.',
    ),

    generator(
      manager,
      'make:view-creator',
      'creator',
      'Generate a View creator definition.',
    ),

    generator(
      manager,
      'make:view-namespace',
      'namespace',
      'Generate a View namespace definition.',
    ),

    generator(
      manager,
      'make:view-theme',
      'theme',
      'Generate a View theme definition.',
    ),

    generator(
      manager,
      'make:view-tenant',
      'tenant',
      'Generate a tenant View definition.',
    ),

    generator(
      manager,
      'make:view-markdown-extension',
      'markdown-extension',
      'Generate a Markdown extension definition.',
    ),

    generator(
      manager,
      'make:view-markdown-transform',
      'markdown-transform',
      'Generate a Markdown transform definition.',
    ),

    generator(
      manager,
      'make:view-universal',
      'universal',
      'Generate a Universal View definition.',
    ),

    generator(
      manager,
      'make:view-island',
      'island',
      'Generate a Universal View island definition.',
    ),

    generator(
      manager,
      'make:view-companion',
      'companion',
      'Generate a Universal View companion definition.',
    ),

    generator(
      manager,
      'make:view-story',
      'story',
      'Generate a deterministic View story.',
    ),

    generator(
      manager,
      'make:view-integration',
      'integration',
      'Generate a View module integration definition.',
    ),

    generator(
      manager,
      'make:view-test',
      'test',
      'Generate a View Studio test.',
    ),

    generator(
      manager,
      'make:view-feature',
      'feature',
      'Generate a complete View feature transaction.',
    ),

    command(
      manager,
      {
        signature:
          'view:studio:doctor '
          + '{--strict} '
          + '{--refresh} '
          + '{--require-manifest} '
          + '{--compare-current}',

        description:
          'Diagnose View Studio definitions, sources, runtime registration, manifest, and integrations.',

        async run(input) {
          return manager.doctor({
            strict:
              parseBoolean(
                commandOption(
                  input,
                  'strict',
                ),
                undefined,
              ),

            refresh:
              parseBoolean(
                commandOption(
                  input,
                  'refresh',
                ),
                false,
              ),

            requireManifest:
              parseBoolean(
                commandOption(
                  input,
                  'require-manifest',
                ),
                undefined,
              ),

            compareCurrent:
              parseBoolean(
                commandOption(
                  input,
                  'compare-current',
                ),
                false,
              ),
          });
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:studio:refresh',

        description:
          'Rediscover and register application-owned View Studio definitions.',

        destructive:
          true,

        remoteAllowed:
          false,

        async run() {
          await manager.ensureDefinitions({
            refresh: true,
          });

          return manager
            .registerRuntimeDefinitions();
        },
      },
    ),

    catalogCommand(
      manager,
      'view:catalog',
      'List every View Studio definition.',
      null,
    ),

    showCommand(
      manager,
      'view:show {id}',
      'Inspect one View Studio definition.',
      null,
    ),

    catalogCommand(
      manager,
      'view:layouts',
      'List View layout definitions.',
      'layout',
    ),

    catalogCommand(
      manager,
      'view:components',
      'List View component definitions.',
      'component',
    ),

    catalogCommand(
      manager,
      'view:partials',
      'List View partial definitions.',
      'partial',
    ),

    catalogCommand(
      manager,
      'view:macros',
      'List View macro definitions.',
      'macro',
    ),

    catalogCommand(
      manager,
      'view:helpers',
      'List View helper definitions.',
      'helper',
    ),

    catalogCommand(
      manager,
      'view:filters',
      'List View filter definitions.',
      'filter',
    ),

    catalogCommand(
      manager,
      'view:directives',
      'List View directive definitions.',
      'directive',
    ),

    catalogCommand(
      manager,
      'view:globals',
      'List View global definitions.',
      'global',
    ),

    catalogCommand(
      manager,
      'view:composers',
      'List View composer definitions.',
      'composer',
    ),

    catalogCommand(
      manager,
      'view:creators',
      'List View creator definitions.',
      'creator',
    ),

    catalogCommand(
      manager,
      'view:namespaces',
      'List View namespace definitions.',
      'namespace',
    ),

    catalogCommand(
      manager,
      'view:themes',
      'List View theme definitions.',
      'theme',
    ),

    catalogCommand(
      manager,
      'view:tenants',
      'List tenant View definitions.',
      'tenant',
    ),

    catalogCommand(
      manager,
      'view:universal:catalog',
      'List Universal View definitions.',
      'universal-view',
    ),

    catalogCommand(
      manager,
      'view:islands',
      'List Universal View island definitions.',
      'island',
    ),

    catalogCommand(
      manager,
      'view:companions',
      'List Universal View companion definitions.',
      'companion',
    ),

    catalogCommand(
      manager,
      'view:integrations',
      'List View integration definitions.',
      'integration',
    ),

    command(
      manager,
      {
        signature:
          'view:stories {subject?}',

        description:
          'List deterministic View stories.',

        async run(input) {
          await manager.ensureDefinitions();

          const subject =
            commandArgument(
              input,
              'subject',
              null,
            );

          return {
            stories:
              manager.stories.all(
                subject,
              ),
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:story:show {id}',

        description:
          'Show one deterministic View story.',

        async run(input) {
          return manager.story(
            commandArgument(
              input,
              'id',
            ),
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:scenario {id}',

        description:
          'Execute a deterministic View story scenario.',

        async run(input) {
          return manager.runScenario(
            commandArgument(
              input,
              'id',
            ),
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:snapshots {id} {--update}',

        description:
          'Compare or update a View story snapshot.',

        destructive:
          true,

        remoteAllowed:
          false,

        async run(input) {
          return manager.snapshotStory(
            commandArgument(
              input,
              'id',
            ),
            {
              update:
                parseBoolean(
                  commandOption(
                    input,
                    'update',
                  ),
                  false,
                ),
            },
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:graph',

        description:
          'Build the View source dependency graph.',

        async run() {
          const analyses =
            await manager.analyses();

          return {
            graph:
              analyses.source.graph,
            cycles:
              analyses.dependencies
                .cycles,
            issues: [
              ...analyses.source.issues,
              ...analyses
                .dependencies
                .issues,
            ],
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:references {view?}',

        description:
          'Inspect View include, component, layout, and render references.',

        async run(input) {
          const analyses =
            await manager.analyses();

          const view =
            commandArgument(
              input,
              'view',
              null,
            );

          return view
            ? {
                view,
                references:
                  analyses.source
                    .graph[view]
                  || [],
              }
            : {
                graph:
                  analyses.source
                    .graph,
              };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:dependencies {view?}',

        description:
          'Inspect View dependency validity and cycles.',

        async run(input) {
          const analyses =
            await manager.analyses();

          const view =
            commandArgument(
              input,
              'view',
              null,
            );

          return {
            view,
            dependencies:
              view
                ? analyses.source
                    .graph[view]
                  || []
                : analyses.source
                    .graph,
            cycles:
              analyses.dependencies
                .cycles,
            issues:
              analyses.dependencies
                .issues,
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:variables {id}',

        description:
          'Inspect the variable contract for a View definition.',

        async run(input) {
          const definition =
            await manager.show(
              commandArgument(
                input,
                'id',
              ),
            );

          return {
            id:
              definition.id,
            variables:
              definition.variables
              || definition.props
              || {},
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:sources',

        description:
          'List discovered View source files and checksums.',

        async run() {
          return manager
            .discoverSources();
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:source {view}',

        description:
          'Inspect metadata for one View source.',

        async run(input) {
          const sources =
            await manager
              .discoverSources();

          const name =
            commandArgument(
              input,
              'view',
            );

          return sources.sources
            .find(
              (entry) => (
                entry.name === name
              ),
            ) || null;
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:validate '
          + '{--strict} '
          + '{--refresh}',

        description:
          'Validate View definitions, sources, security, accessibility, Markdown, and dependencies.',

        async run(input) {
          return manager.validate({
            strict:
              parseBoolean(
                commandOption(
                  input,
                  'strict',
                ),
                false,
              ),

            refresh:
              parseBoolean(
                commandOption(
                  input,
                  'refresh',
                ),
                false,
              ),
          });
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:lint',

        description:
          'Run strict View Studio linting.',

        async run() {
          return manager.validate({
            strict: true,
          });
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:security',

        description:
          'Scan View sources for unsafe raw output, executable scripts, handlers, and URLs.',

        async run() {
          const analyses =
            await manager.analyses();

          return analyses.security;
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:accessibility',

        description:
          'Run bounded static accessibility analysis over View sources.',

        async run() {
          const analyses =
            await manager.analyses();

          return analyses
            .accessibility;
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:diff',

        description:
          'Compare stored and current View Studio manifests.',

        async run() {
          return manager.manifest.diff(
            await manager.manifest
              .build({
                profile:
                  manager.settings
                    .profile,
              }),
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:render '
          + '{view} '
          + '{--data=} '
          + '{--format=} '
          + '{--universal}',

        description:
          'Render one View through the authoritative RawView runtime.',

        async run(input) {
          const result =
            await manager.render(
              commandArgument(
                input,
                'view',
              ),
              parseJson(
                commandOption(
                  input,
                  'data',
                ),
                {},
              ),
              {
                format:
                  commandOption(
                    input,
                    'format',
                  ),
                universal:
                  parseBoolean(
                    commandOption(
                      input,
                      'universal',
                    ),
                    false,
                  ),
              },
            );

          return {
            view:
              commandArgument(
                input,
                'view',
              ),
            result,
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:preview '
          + '{id} '
          + '{--data=}',

        description:
          'Render a View Studio definition with supplied data.',

        async run(input) {
          return manager
            .renderDefinition(
              commandArgument(
                input,
                'id',
              ),
              parseJson(
                commandOption(
                  input,
                  'data',
                ),
                {},
              ),
            );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:component:validate {id}',

        description:
          'Validate one View component definition.',

        async run(input) {
          const definition =
            await manager.show(
              commandArgument(
                input,
                'id',
              ),
              'component',
            );

          const validation =
            await manager.validate({
              strict: true,
            });

          return {
            definition,
            issues:
              validation.issues
                .filter(
                  (issue) => (
                    issue.definition
                    === definition.id
                    || issue.view
                    === definition.view
                  ),
                ),
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:component:render '
          + '{id} '
          + '{--props=}',

        description:
          'Render one View component definition.',

        async run(input) {
          return manager
            .renderDefinition(
              commandArgument(
                input,
                'id',
              ),
              parseJson(
                commandOption(
                  input,
                  'props',
                ),
                {},
              ),
            );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:component:story {id}',

        description:
          'List stories associated with a View component.',

        async run(input) {
          await manager
            .ensureDefinitions();

          const id =
            commandArgument(
              input,
              'id',
            );

          return {
            component:
              await manager.show(
                id,
                'component',
              ),
            stories:
              manager.stories
                .all(id),
          };
        },
      },
    ),

    showCommand(
      manager,
      'view:layout:validate {id}',
      'Inspect one layout contract before whole-project validation.',
      'layout',
    ),

    showCommand(
      manager,
      'view:directive:validate {id}',
      'Inspect one directive contract.',
      'directive',
    ),

    command(
      manager,
      {
        signature:
          'view:helper:test '
          + '{id} '
          + '{--args=}',

        description:
          'Invoke a pure View helper definition with test arguments.',

        async run(input) {
          await manager
            .ensureDefinitions();

          const definition =
            manager.registry.require(
              commandArgument(
                input,
                'id',
              ),
              'helper',
            );

          if (
            definition.pure
            !== true
          ) {
            throw new Error(
              `View helper [${definition.id}] is not declared pure.`,
            );
          }

          const args =
            parseJson(
              commandOption(
                input,
                'args',
              ),
              [],
            );

          return {
            id:
              definition.id,
            result:
              await definition.class
                .handle(
                  ...(
                    Array.isArray(args)
                      ? args
                      : [args]
                  ),
                ),
          };
        },
      },
    ),

    showCommand(
      manager,
      'view:macro:validate {id}',
      'Inspect one macro library contract.',
      'macro',
    ),

    command(
      manager,
      {
        signature:
          'view:markdown:doctor',

        description:
          'Diagnose Markdown views and extensions.',

        async run() {
          const analyses =
            await manager.analyses();

          return {
            markdown:
              analyses.markdown,
            extensions:
              await manager.catalog(
                'markdown-extension',
              ),
            transforms:
              await manager.catalog(
                'markdown-transform',
              ),
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:markdown:scan {view?}',

        description:
          'Scan Markdown View structure, headings, and code fences.',

        async run(input) {
          const analyses =
            await manager.analyses();

          const view =
            commandArgument(
              input,
              'view',
              null,
            );

          return view
            ? analyses.markdown
                .documents
                .find(
                  (entry) => (
                    entry.view === view
                  ),
                )
              || null
            : analyses.markdown;
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:markdown:compile '
          + '{view} '
          + '{--data=}',

        description:
          'Render a Markdown View through RawView.',

        async run(input) {
          return manager.render(
            commandArgument(
              input,
              'view',
            ),
            parseJson(
              commandOption(
                input,
                'data',
              ),
              {},
            ),
            {
              format:
                'markdown',
            },
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:markdown:components',

        description:
          'List Markdown-oriented View components and extensions.',

        async run() {
          return {
            components:
              (
                await manager.catalog(
                  'component',
                )
              )
                .filter(
                  (entry) => (
                    entry.metadata
                      ?.markdown
                    === true
                    || /markdown|docs|code/i
                      .test(entry.id)
                  ),
                ),
            extensions:
              await manager.catalog(
                'markdown-extension',
              ),
            transforms:
              await manager.catalog(
                'markdown-transform',
              ),
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:manifest:build '
          + '{--write}',

        description:
          'Build the deterministic source-free View Studio manifest.',

        async run(input) {
          const manifest =
            await manager.manifest
              .build({
                profile:
                  manager.settings
                    .profile,
              });

          return parseBoolean(
            commandOption(
              input,
              'write',
            ),
            false,
          )
            ? manager.manifest
                .write(manifest)
            : manifest;
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:manifest:diff',

        description:
          'Compare stored and current View Studio manifests.',

        async run() {
          return manager.manifest.diff(
            await manager.manifest
              .build({
                profile:
                  manager.settings
                    .profile,
              }),
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:manifest:fingerprint',

        description:
          'Print the current View Studio build fingerprint.',

        async run() {
          const manifest =
            await manager.manifest
              .build({
                profile:
                  manager.settings
                    .profile,
              });

          return {
            buildId:
              manifest.buildId,
            bytes:
              manifest.bytes,
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:manifest:inspect',

        description:
          'Inspect the stored View Studio manifest.',

        async run() {
          return manager.manifest.load();
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:release:plan',

        description:
          'Build a non-mutating View release plan.',

        async run() {
          return manager.release({
            requireManifest: false,
          });
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:release:gate',

        description:
          'Evaluate the production View release gate.',

        async run() {
          return manager.release({
            requireManifest: true,
          });
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:release:report',

        description:
          'Build a consolidated View release report.',

        async run() {
          const release =
            await manager.release({
              requireManifest: false,
            });

          return {
            title:
              'RawNode View Studio Release Report',
            ...release,
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:release:evidence',

        description:
          'Build redacted View release evidence.',

        async run() {
          const release =
            await manager.release({
              requireManifest: false,
            });

          return {
            ok:
              release.ok,
            evidence:
              release.evidence,
            blockers:
              release.blockers,
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:health',

        description:
          'Inspect RawView and View Studio health.',

        async run() {
          return manager.runtimeSnapshot();
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:metrics',

        description:
          'Inspect bounded View metrics.',

        async run() {
          const metrics =
            resolveService(
              manager.app,
              'view.metrics',
            )
            || manager.view
              ?.metrics;

          return (
            await callFirst(
              [metrics, manager.view],
              [
                'snapshot',
                'metrics',
                'status',
              ],
            )
            || {
              available:
                Boolean(metrics),
            }
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:prometheus',

        description:
          'Render View metrics in Prometheus-compatible form when available.',

        async run() {
          const metrics =
            resolveService(
              manager.app,
              'view.metrics',
            )
            || manager.view
              ?.metrics;

          return (
            await callFirst(
              [metrics],
              [
                'prometheus',
                'renderPrometheus',
                'render',
              ],
            )
            || {
              available:
                Boolean(metrics),
            }
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:profile '
          + '{view} '
          + '{--data=}',

        description:
          'Profile one View render.',

        async run(input) {
          return manager.profile(
            commandArgument(
              input,
              'view',
            ),
            parseJson(
              commandOption(
                input,
                'data',
              ),
              {},
            ),
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:profile:compare '
          + '{left} '
          + '{right} '
          + '{--data=}',

        description:
          'Compare two View render profiles.',

        async run(input) {
          const data =
            parseJson(
              commandOption(
                input,
                'data',
              ),
              {},
            );

          const left =
            await manager.profile(
              commandArgument(
                input,
                'left',
              ),
              data,
            );

          const right =
            await manager.profile(
              commandArgument(
                input,
                'right',
              ),
              data,
            );

          return {
            left,
            right,
            durationDeltaMs:
              right.durationMs
              - left.durationMs,
            outputDeltaBytes:
              right.outputBytes
              - left.outputBytes,
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:cache:status',

        description:
          'Inspect the authoritative View cache.',

        async run() {
          return manager
            .cacheStatus();
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:cache:forget {key}',

        description:
          'Forget one View cache key.',

        destructive:
          true,

        remoteAllowed:
          false,

        async run(input) {
          return manager
            .cacheForget(
              commandArgument(
                input,
                'key',
              ),
            );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:cache:graph',

        description:
          'Inspect View cache and dependency topology.',

        async run() {
          const analyses =
            await manager.analyses();

          return {
            cache:
              await manager
                .cacheStatus(),
            dependencies:
              analyses.source
                .graph,
          };
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:slow',

        description:
          'Inspect slow View render records when the profiler supports them.',

        async run() {
          const profiler =
            resolveService(
              manager.app,
              'view.profiler',
            )
            || manager.view
              ?.profiler;

          return (
            await callFirst(
              [profiler],
              [
                'slow',
                'slowest',
                'history',
                'snapshot',
              ],
            )
            || {
              available:
                Boolean(profiler),
            }
          );
        },
      },
    ),

    command(
      manager,
      {
        signature:
          'view:watch '
          + '{--debounce=} '
          + '{--persistent} '
          + '{--no-block}',

        description:
          'Explicitly watch View definitions and sources.',

        processMode:
          'long-running',

        allowBackgroundStart:
          true,

        remoteAllowed:
          false,

        async run(input, context) {
          const status =
            await manager.startWatch({
              debounceMs:
                parseInteger(
                  commandOption(
                    input,
                    'debounce',
                  ),
                  manager.settings
                    .watchDebounceMs,
                  {
                    min: 10,
                  },
                ),

              persistent:
                parseBoolean(
                  commandOption(
                    input,
                    'persistent',
                  ),
                  false,
                ),
            });

          if (
            parseBoolean(
              commandOption(
                input,
                'no-block',
              ),
              false,
            )
          ) {
            return status;
          }

          await waitForAbort(
            signalOf(context),
          );

          await manager.close();

          return {
            ...status,
            stopped: true,
          };
        },
      },
    ),
  ];

  for (
    const [
      name,
      label,
    ]
    of [
      ['sdspa', 'SDSPA'],
      ['live', 'Live'],
      ['reactive', 'Reactive'],
      ['editor', 'Editor'],
      ['highlighter', 'Code Highlighter'],
      ['cache', 'Cache'],
      ['events', 'Events'],
      ['security', 'Security'],
      ['fs', 'Filesystem'],
      ['importmap', 'Import Map'],
    ]
  ) {
    commands.push(
      command(
        manager,
        {
          signature:
            `view:${name}:doctor`,

          description:
            `Diagnose ${label} integration with RawNode View.`,

          async run() {
            return await manager
              .integrationAnalyzer
              .probe(name);
          },
        },
      ),
    );
  }

  commands.push(
    command(
      manager,
      {
        signature:
          'view:universal:parity '
          + '{view} '
          + '{--data=}',

        description:
          'Compare ordinary and Universal View output contracts.',

        async run(input) {
          const view =
            commandArgument(
              input,
              'view',
            );

          const data =
            parseJson(
              commandOption(
                input,
                'data',
              ),
              {},
            );

          const ordinary =
            await manager.render(
              view,
              data,
            );

          const universal =
            await manager.render(
              view,
              data,
              {
                universal: true,
              },
            );

          return {
            view,
            ordinary:
              redact(ordinary),
            universal:
              redact(universal),
          };
        },
      },
    ),
  );

  commands.push(
    command(
      manager,
      {
        signature:
          'view:universal:security',

        description:
          'Inspect Universal View public-state and module security contracts.',

        async run() {
          const universal =
            await manager.catalog(
              'universal-view',
            );

          const validation =
            await manager.validate({
              strict: true,
            });

          return {
            universal,
            issues:
              validation.issues
                .filter(
                  (issue) => (
                    /UNIVERSAL|MODULE|STATE/
                      .test(issue.code)
                  ),
                ),
          };
        },
      },
    ),
  );

  commands.push(
    command(
      manager,
      {
        signature:
          'view:studio:snapshot',

        description:
          'Return a redacted View Studio runtime snapshot.',

        async run() {
          return {
            doctor:
              await manager.doctor(),
            catalog:
              await manager.catalog(),
            integrations:
              await manager
                .integrationAnalyzer
                .all(),
          };
        },
      },
    ),
  );

  commands.push(
    command(
      manager,
      {
        signature:
          'view:studio:serve '
          + '{--host=} '
          + '{--port=} '
          + '{--token=} '
          + '{--allow-remote} '
          + '{--no-block}',

        description:
          'Start the read-only loopback View Studio control plane.',

        processMode:
          'long-running',

        allowTransportStart:
          true,

        allowBackgroundStart:
          true,

        remoteAllowed:
          false,

        async run(input, context) {
          const signal =
            signalOf(context);

          const guard =
            resolveService(
              manager.app,
              'console.transport-guard',
            )
            || resolveService(
              manager.app,
              'console.transport.guard',
            );

          const address =
            await manager.startServer({
              host:
                commandOption(
                  input,
                  'host',
                )
                || manager.settings.host,

              port:
                parseInteger(
                  commandOption(
                    input,
                    'port',
                  ),
                  manager.settings.port,
                  {
                    min: 0,
                    max: 65_535,
                  },
                ),

              token:
                commandOption(
                  input,
                  'token',
                ),

              allowRemote:
                parseBoolean(
                  commandOption(
                    input,
                    'allow-remote',
                  ),
                  false,
                ),

              signal,

              assertTransportStartAllowed:
                () => {
                  guard
                    ?.assertAllowed
                    ?.(
                      'view:studio:serve',
                    );

                  guard
                    ?.assertTransportStartAllowed
                    ?.(
                      'view:studio:serve',
                    );
                },
            });

          if (
            parseBoolean(
              commandOption(
                input,
                'no-block',
              ),
              false,
            )
          ) {
            return address;
          }

          await waitForAbort(signal);

          await manager.close();

          return {
            ...address,
            stopped: true,
          };
        },
      },
    ),
  );

  return commands;
}

export default createViewStudioCommands;
