'use strict';
import { bool, kebab, redact, resolveService } from '../support/index.js';

function inputOf(value) { if (!value) return { _: [], options: {}, raw: null }; if (typeof value.payload === 'function') value = value.payload(); if (typeof value.toJSON === 'function' && !Array.isArray(value)) { try { value = { ...value.toJSON(), ...value }; } catch {} } const positional = Array.isArray(value._) ? value._ : Array.isArray(value.arguments) ? value.arguments : []; return { _: positional, options: { ...value }, raw: value }; }
function option(input, ...names) { for (const name of names) { if (Object.prototype.hasOwnProperty.call(input.options, name)) return input.options[name]; const camel = name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()); if (Object.prototype.hasOwnProperty.call(input.options, camel)) return input.options[camel]; } return undefined; }
function output(io, value) { if (typeof io?.json === 'function') { io.json(value); return value; } if (typeof io?.writeJson === 'function') { io.writeJson(value); return value; } if (typeof io?.line === 'function') io.line(typeof value === 'string' ? value : JSON.stringify(value, null, 2)); else if (typeof io?.info === 'function') io.info(typeof value === 'string' ? value : JSON.stringify(value, null, 2)); return value; }
function metadata(name, overrides = {}) { const generator = name.startsWith('make:'); const studio = name === 'sdspa:studio'; const destructive = ['sdspa:clear'].includes(name); return { name, namespace: name.split(':')[0], invocation: 'object-io', boot: generator ? 'none' : 'application', requires: generator ? [] : ['sdspa'], optional: ['view', 'events', 'logger'], processMode: studio ? 'long-running' : 'finite', allowTransportStart: studio, allowTransportAutoStart: false, allowBackgroundStart: studio, allowBackgroundAutoStart: false, destructive, remoteAllowed: !destructive && !studio, lock: destructive ? { enabled: true, key: name, ttlMs: 30_000 } : null, sensitiveOptions: ['token', 'data'], outputFormats: ['text', 'json'], ...overrides }; }

export class SdspaStudioCommand {
  constructor({ name, signature = name, description = '', manager, handler, metadata: overrides = {} }) { this.name = name; this.signature = signature; this.description = description; this.manager = manager; this.handler = handler; const meta = metadata(name, overrides); Object.assign(this, meta); this.meta = meta; }
  async handle(payload = {}, io = null) { const input = inputOf(payload); const result = await this.handler({ input, io, manager: this.manager, command: this }); return output(io, result); }
  async run(payload = {}, io = null) { return this.handle(payload, io); }
}

const GENERATORS = [
  ['make:sdspa', 'make:sdspa {name} {--namespace=} {--flat} {--preset=blank} {--base-path=} {--all} {--dry-run} {--diff} {--force}', 'Generate a complete SDSPA application with recursive namespace support.', 'application'],
  ['make:sdspa-app', 'make:sdspa-app {name} {--namespace=} {--flat} {--preset=blank} {--base-path=} {--format=} {--markdown} {--docs} {--live} {--reactive} {--editor} {--all} {--dry-run} {--diff} {--force}', 'Generate a complete SDSPA application with recursive namespace support.', 'application'],
  ['make:sdspa-page', 'make:sdspa-page {name} {--namespace=} {--flat} {--id=} {--path=} {--view=} {--title=} {--layout=} {--target=} {--layout-target=} {--format=} {--markdown} {--docs} {--without-module} {--module-specifier=} {--story} {--test} {--all} {--dry-run} {--diff} {--force}', 'Generate an immediately runnable, namespace-aware SDSPA page, view, optional browser module, route, story, and test.', 'page'],
  ['make:sdspa-layout', 'make:sdspa-layout {name} {--namespace=} {--flat} {--dry-run} {--diff} {--force}', 'Generate a recursive persistent SDSPA layout.', 'layout'],
  ['make:sdspa-region', 'make:sdspa-region {name} {--namespace=} {--flat} {--selector=} {--mode=morph} {--required} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA region contract.', 'region'],
  ['make:sdspa-module', 'make:sdspa-module {name} {--namespace=} {--flat} {--module-specifier=} {--dry-run} {--diff} {--force}', 'Generate a recursive browser page lifecycle module.', 'module'],
  ['make:sdspa-asset', 'make:sdspa-asset {name} {--namespace=} {--flat} {--url=} {--asset-type=style} {--scope=page} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA asset definition.', 'asset'],
  ['make:sdspa-form', 'make:sdspa-form {name} {--namespace=} {--flat} {--method=POST} {--action=} {--page=} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA form/navigation flow.', 'form'],
  ['make:sdspa-integration', 'make:sdspa-integration {name} {--namespace=} {--flat} {--runtime=} {--module=} {--dry-run} {--diff} {--force}', 'Generate a recursive Live, Reactive, Editor, or custom runtime integration.', 'integration'],
  ['make:sdspa-view', 'make:sdspa-view {name} {--namespace=} {--flat} {--format=} {--markdown} {--docs} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA RNV or Markdown view.', 'view'],
  ['make:sdspa-markdown', 'make:sdspa-markdown {name} {--namespace=} {--flat} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA Markdown page source.', 'view'],
  ['make:sdspa-policy', 'make:sdspa-policy {name} {--namespace=} {--flat} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA policy.', 'policy'],
  ['make:sdspa-middleware', 'make:sdspa-middleware {name} {--namespace=} {--flat} {--dry-run} {--diff} {--force}', 'Generate recursive SDSPA middleware.', 'middleware'],
  ['make:sdspa-listener', 'make:sdspa-listener {name} {--namespace=} {--flat} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA lifecycle listener.', 'listener'],
  ['make:sdspa-story', 'make:sdspa-story {subject} {story=default} {--namespace=} {--flat} {--dry-run} {--diff} {--force}', 'Generate a recursive deterministic SDSPA story.', 'story'],
  ['make:sdspa-test', 'make:sdspa-test {name} {--namespace=} {--flat} {--dry-run} {--diff} {--force}', 'Generate a recursive SDSPA definition test.', 'test'],
];
function generatorHandler(kind, forcedFormat = null) {
  return async ({ input, manager }) => {
    const name = input._[0] || option(input, 'name');
    if (!name) throw new TypeError('An SDSPA artifact name is required.');

    const integrations = [];
    if (bool(option(input, 'live'))) integrations.push('LiveSdspaIntegration');
    if (bool(option(input, 'reactive'))) integrations.push('ReactiveSdspaIntegration');
    if (bool(option(input, 'editor'))) integrations.push('EditorSdspaIntegration');

    const requestedFormat = forcedFormat
      || (bool(option(input, 'docs'))
        ? 'docs'
        : bool(option(input, 'markdown'))
          ? 'markdown'
          : option(input, 'format'));

    return manager.generate(kind, name, {
      namespace: option(input, 'namespace'),
      flat: bool(option(input, 'flat')),
      preset: option(input, 'preset') || 'blank',
      basePath: option(input, 'base-path', 'basePath'),
      id: option(input, 'id'),
      path: option(input, 'path'),
      view: option(input, 'view'),
      title: option(input, 'title'),
      layout: option(input, 'layout'),
      target: option(input, 'target'),
      layoutTarget: option(input, 'layout-target', 'layoutTarget'),
      moduleSpecifier: option(input, 'module-specifier', 'moduleSpecifier'),
      withoutModule: bool(option(input, 'without-module', 'no-module')),
      withModule: !bool(option(input, 'without-module', 'no-module')),
      format: requestedFormat,
      selector: option(input, 'selector'),
      mode: option(input, 'mode'),
      required: bool(option(input, 'required')),
      url: option(input, 'url'),
      assetType: option(input, 'asset-type', 'assetType'),
      scope: option(input, 'scope'),
      method: option(input, 'method'),
      action: option(input, 'action'),
      page: option(input, 'page'),
      runtime: option(input, 'runtime'),
      module: option(input, 'module'),
      markdown: requestedFormat === 'markdown',
      docs: requestedFormat === 'docs',
      story: kind === 'story'
        ? (input._[1] || 'default')
        : bool(option(input, 'story')),
      test: bool(option(input, 'test')),
      all: bool(option(input, 'all')),
      integrations,
      dryRun: bool(option(input, 'dry-run', 'dryRun')),
      diff: option(input, 'diff') !== false,
      force: bool(option(input, 'force')),
    });
  };
}

export function createSdspaStudioCommands({ manager } = {}) {
  const commands = GENERATORS.map(([name, signature, description, kind]) => new SdspaStudioCommand({ name, signature, description, manager, handler: generatorHandler(kind, name === 'make:sdspa-markdown' ? 'markdown' : null) }));
  const add = (name, signature, description, handler, meta = {}) => commands.push(new SdspaStudioCommand({ name, signature, description, manager, handler, metadata: meta }));
  add('sdspa:studio:doctor', 'sdspa:studio:doctor {--require-manifest} {--refresh}', 'Diagnose SDSPA Studio definitions, runtime contracts, manifests, integrations, and lifecycle.', async ({ input, manager }) => manager.doctor({ requireManifest: bool(option(input, 'require-manifest')), refresh: bool(option(input, 'refresh')) }));
  add('sdspa:studio:health', 'sdspa:studio:health', 'Inspect SDSPA Studio readiness.', async ({ manager }) => manager.health());
  add('sdspa:studio:metrics', 'sdspa:studio:metrics', 'Inspect bounded SDSPA Studio metrics.', async ({ manager }) => ({ ok: true, metrics: manager.metrics() }));
  add(
    'sdspa:scaffold:explain',
    'sdspa:scaffold:explain {name} {--kind=page} {--namespace=} {--flat}',
    'Explain recursive SDSPA artifact identity and every generated target without writing files.',
    async ({ input, manager }) => manager.generator.describe(
      option(input, 'kind') || 'page',
      input._[0],
      {
        namespace: option(input, 'namespace'),
        flat: bool(option(input, 'flat')),
      },
    ),
  );
  add('sdspa:validate', 'sdspa:validate {name?} {--all} {--strict} {--refresh}', 'Validate one or all SDSPA definitions.', async ({ input, manager }) => manager.validate(input._[0], { all: bool(option(input, 'all')), strict: bool(option(input, 'strict'), true), refresh: bool(option(input, 'refresh')) }));
  add('sdspa:lint', 'sdspa:lint {--refresh}', 'Run manifest, lifecycle, ownership, asset, module, region, and security linting.', async ({ input, manager }) => manager.lint({ refresh: bool(option(input, 'refresh')) }));
  for (const [kind, plural] of [['application','applications'],['page','pages'],['layout','layouts'],['region','regions'],['module','modules'],['asset','assets'],['form','forms'],['integration','integrations']]) {
    add(`sdspa:${plural}`, `sdspa:${plural} {--refresh}`, `List compiled SDSPA ${plural}.`, async ({ input, manager }) => ({ ok: true, [plural]: await manager.list(kind, { refresh: bool(option(input, 'refresh')) }) }));
    add(`sdspa:${kind}:show`, `sdspa:${kind}:show {name}`, `Show one compiled SDSPA ${kind}.`, async ({ input, manager }) => ({ ok: true, [kind]: await manager.show(kind, input._[0]) }));
  }
  add('sdspa:variables', 'sdspa:variables {page}', 'Inspect an SDSPA page variable contract.', async ({ input, manager }) => ({ ok: true, page: input._[0], variables: manager.registry.require(input._[0], 'page').definition.variables.describe() }));
  add('sdspa:routes', 'sdspa:routes', 'List compiled SDSPA routes.', async ({ manager }) => ({ ok: true, routes: (await manager.catalog()).pages.flatMap((page) => page.methods.map((method) => ({ method, path: page.path, name: page.id, layout: page.layout }))) }));
  add('sdspa:stories', 'sdspa:stories {subject?}', 'List deterministic SDSPA stories.', async ({ input, manager }) => ({ ok: true, stories: await manager.stories.list(input._[0]) }));
  add('sdspa:story:show', 'sdspa:story:show {subject} {story=default}', 'Show one SDSPA story.', async ({ input, manager }) => ({ ok: true, story: (await manager.stories.get(input._[0], input._[1] || 'default')).toJSON() }));
  add('sdspa:preview', 'sdspa:preview {page} {--story=default} {--write}', 'Render a finite listener-free SDSPA preview.', async ({ input, manager }) => bool(option(input, 'write')) ? manager.preview.write(input._[0], option(input, 'story') || input._[1] || 'default') : manager.previewPage(input._[0], option(input, 'story') || input._[1] || 'default'));
  add('sdspa:scenario', 'sdspa:scenario {page} {story=default}', 'Run a deterministic SDSPA scenario.', async ({ input, manager }) => manager.scenarios.run(input._[0], input._[1] || 'default'));
  add('sdspa:snapshots', 'sdspa:snapshots {page} {story=default} {--update}', 'Compare or update an SDSPA snapshot.', async ({ input, manager }) => manager.snapshotPage(input._[0], input._[1] || 'default', { update: bool(option(input, 'update')) }));
  add('sdspa:manifest:build', 'sdspa:manifest:build {--write} {--refresh}', 'Compile the SDSPA Studio production manifest.', async ({ input, manager }) => bool(option(input, 'write')) ? manager.manifest.write({ refresh: true }) : manager.buildManifest({ refresh: bool(option(input, 'refresh')) }));
  add('sdspa:manifest:verify', 'sdspa:manifest:verify {--required}', 'Verify the stored SDSPA Studio manifest.', async ({ input, manager }) => manager.manifest.verify({ required: bool(option(input, 'required')) }));
  add('sdspa:manifest:diff', 'sdspa:manifest:diff', 'Compare source definitions with the stored manifest.', async ({ manager }) => manager.manifest.diff());
  add('sdspa:manifest:fingerprint', 'sdspa:manifest:fingerprint', 'Print the deterministic SDSPA Studio build fingerprint.', async ({ manager }) => { const manifest = await manager.buildManifest({ refresh: true }); return { ok: true, fingerprint: manifest.buildId }; });
  add('sdspa:optimize', 'sdspa:optimize', 'Compile and persist optimized SDSPA Studio metadata.', async ({ manager }) => manager.optimize());
  add('sdspa:protocol:doctor', 'sdspa:protocol:doctor', 'Diagnose SDSPA protocol negotiation and runtime availability.', async ({ manager }) => manager.diagnostics.protocol.inspect());
  add('sdspa:lifecycle:doctor', 'sdspa:lifecycle:doctor', 'Diagnose page-module and integration lifecycle contracts.', async ({ manager }) => manager.diagnostics.lifecycle.inspect());
  add('sdspa:layout:doctor', 'sdspa:layout:doctor', 'Diagnose layout targets, compatibility identities, regions, and shell contracts.', async ({ manager }) => { const catalog = await manager.catalog({ refresh: true }); const issues = []; for (const layout of catalog.layouts) { if (!layout.target || !layout.pageTarget) issues.push({ level: 'error', code: 'SDSPA_LAYOUT_TARGET_MISSING', layout: layout.id }); if (layout.target === layout.pageTarget) issues.push({ level: 'error', code: 'SDSPA_LAYOUT_TARGET_COLLISION', layout: layout.id, target: layout.target }); } return { ok: !issues.some((entry) => entry.level === 'error'), layouts: catalog.layouts, issues }; });
  add('sdspa:forms:doctor', 'sdspa:forms:doctor', 'Diagnose form interception, methods, multipart exclusions, and destination contracts.', async ({ manager }) => { const forms = await manager.list('form', { refresh: true }); const issues = []; for (const form of forms) { const validation = manager.validators.form.validate(form); issues.push(...validation.issues); } return { ok: !issues.some((entry) => entry.level === 'error'), forms, issues }; });
  add('sdspa:build:doctor', 'sdspa:build:doctor', 'Diagnose stored manifest, runtime build, and import-map compatibility identities.', async ({ manager }) => { const manifest = await manager.buildManifest({ refresh: true }); const runtime = resolveService(manager.app, ['sdspa.manager'], null)?.snapshot?.() || null; return { ok: true, studioBuildId: manifest.buildId, importMapBuildId: manifest.importMapBuildId, importMapHash: manifest.importMapHash, runtime: redact(runtime) }; });
  add('sdspa:importmap:doctor', 'sdspa:importmap:doctor', 'Validate SDSPA page modules and integrations against the RawNode import map.', async ({ manager }) => manager.importMap.inspect({ refresh: true }));
  add('sdspa:assets:doctor', 'sdspa:assets:doctor', 'Diagnose the SDSPA asset registry and graph.', async ({ manager }) => manager.diagnostics.assets.inspect());
  add('sdspa:head:doctor', 'sdspa:head:doctor', 'Diagnose SDSPA head-management readiness.', async ({ manager }) => manager.diagnostics.head.inspect());
  add('sdspa:regions:doctor', 'sdspa:regions:doctor', 'Diagnose persistent and transactional region contracts.', async ({ manager }) => manager.diagnostics.regions.inspect());
  add('sdspa:integrations:doctor', 'sdspa:integrations:doctor', 'Diagnose Live, Reactive, Editor, and custom integration ownership.', async ({ manager }) => manager.diagnostics.integrations.inspect());
  add('sdspa:navigation:doctor', 'sdspa:navigation:doctor', 'Diagnose SDSPA navigation manager state.', async ({ manager }) => manager.diagnostics.navigation.inspect());
  add('sdspa:security:doctor', 'sdspa:security:doctor', 'Inspect SDSPA security findings.', async ({ manager }) => ({ ok: (await manager.lint()).security.ok, security: (await manager.lint()).security }));
  add('sdspa:cache:status', 'sdspa:cache:status', 'Inspect server and browser cache policy.', async ({ manager }) => ({ ok: true, server: redact(resolveService(manager.app, ['view.cache'], null)?.snapshot?.() || null), client: redact(resolveService(manager.app, ['sdspa.config'], null)?.value?.cache || null) }));
  add('sdspa:prefetch:status', 'sdspa:prefetch:status', 'Inspect SDSPA prefetch policy.', async ({ manager }) => ({ ok: true, prefetch: redact(resolveService(manager.app, ['sdspa.config'], null)?.value?.prefetch || null) }));
  add('sdspa:clear', 'sdspa:clear {--apply}', 'Clear SDSPA Studio preview and snapshot caches.', async ({ input, manager }) => { if (!bool(option(input, 'apply'))) return { ok: true, mutation: false, plan: ['previews', 'snapshots'] }; return manager.clear(); }, { destructive: true, remoteAllowed: false, lock: { enabled: true, key: 'sdspa:clear', ttlMs: 30_000 } });
  add('sdspa:studio', 'sdspa:studio {--host=127.0.0.1} {--port=0} {--token=}', 'Start the explicit token-protected local SDSPA Studio.', async ({ input, manager }) => { const server = manager.studio({ host: option(input, 'host') || undefined, port: option(input, 'port') == null ? undefined : Number(option(input, 'port')), token: option(input, 'token') || undefined }); const signal = input.raw?.signal || input.raw?.abortSignal || null; const address = await server.start({ signal }); if (signal) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); return address; }, { processMode: 'long-running', allowTransportStart: true, allowBackgroundStart: true, remoteAllowed: false });
  return Object.freeze(commands);
}
export default createSdspaStudioCommands;

