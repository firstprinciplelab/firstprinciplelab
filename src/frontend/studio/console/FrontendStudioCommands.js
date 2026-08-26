'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { parseBool, redact, safeResolve } from '../support/index.js';

export const PROVIDER_OWNER = 'provider:frontend';
export const COMMAND_TAG = 'console.command';

const GENERATOR_META = Object.freeze({
  boot: 'none', requires: ['frontend.studio'], optional: ['console.generation'], remoteAllowed: false,
  tags: ['frontend', 'frontend.studio', 'generator'],
});
const READ_META = Object.freeze({
  boot: 'application', requires: ['frontend.studio'], optional: ['logger', 'events', 'view'],
  tags: ['frontend', 'frontend.studio', 'operations'],
});
const RENDER_META = Object.freeze({ ...READ_META, requires: ['frontend.studio'], optional: ['view', 'logger', 'events'], tags: ['frontend', 'frontend.studio', 'rendering'] });
const MUTATION_META = Object.freeze({
  ...READ_META, destructive: true, remoteAllowed: false, lock: Object.freeze({ ttl: '2m', wait: '5s' }), tags: ['frontend', 'frontend.studio', 'mutation'],
});

export class FrontendStudioCommand {
  constructor(studio, definition = {}) {
    if (!studio) throw new TypeError('Frontend Studio command requires a FrontendStudioManager.');
    this.studio = studio;
    Object.assign(this, {
      signature: '', description: '', boot: 'application', requires: ['frontend.studio'], optional: ['logger', 'events', 'view'],
      invocation: 'context', processMode: 'finite', allowTransportStart: false, allowTransportAutoStart: false,
      allowBackgroundStart: false, allowBackgroundAutoStart: false, owner: PROVIDER_OWNER, source: 'rawnode/frontend-studio',
      outputFormats: ['ansi', 'plain', 'json'], remoteAllowed: true, tags: ['frontend', 'frontend.studio'], examples: [],
      sensitiveOptions: [], destructive: false, timeoutMs: 0, ...definition,
    });
  }
  async handle(context) { context.throwIfAborted?.(); const result = await this.execute(context); report(context, result, this.description); return result; }
  async execute() { throw new Error(`${this.constructor.name}.execute() is not implemented.`); }
}
class OperationCommand extends FrontendStudioCommand { constructor(studio, definition, operation) { super(studio, definition); this.operation = operation; } async execute(context) { return this.operation.call(this, context, helpers(context)); } }
function define(studio, definition, operation) { return new OperationCommand(studio, definition, operation); }

export function createFrontendStudioCommands(studio) {
  const commands = [];
  const add = (definition, operation) => commands.push(define(studio, definition, operation));

  // Application and vertical-slice composition.
  add({ ...GENERATOR_META, signature: 'make:frontend-app {name} {--mode=spa} {--preset=blank} {--base-path=} {--state-owner=} {--auth} {--api} {--realtime=none} {--ui-library} {--stories} {--tests} {--all} {--dry-run} {--diff} {--force}', description: 'Generate a complete RawNode frontend application shell.' }, async (_c, h) => studio.generator.makeApplication(h.arg('name'), generation(h, { mode: h.opt('mode', 'spa'), preset: h.opt('preset', 'blank'), basePath: h.opt('base-path'), stateOwner: h.opt('state-owner'), auth: h.flag('auth'), api: h.flag('api'), realtime: h.opt('realtime', 'none'), uiLibrary: h.flag('ui-library') || h.flag('all'), stories: h.flag('stories') || h.flag('all'), tests: h.flag('tests') || h.flag('all'), all: h.flag('all') })));
  add({ ...GENERATOR_META, signature: 'make:frontend-feature {name} {--controller} {--model} {--repository} {--service} {--store} {--route} {--page} {--view} {--components=} {--form} {--policy} {--story} {--test} {--all} {--dry-run} {--diff} {--force}', description: 'Generate a vertical frontend feature slice.' }, async (_c, h) => studio.generator.makeFeature(h.arg('name'), generation(h, pickFlags(h, ['controller','model','repository','service','store','route','page','view','form','policy','story','test','all'], { components: h.opt('components') }))));

  const artifacts = [
    ['make:frontend-controller','controller'], ['make:frontend-model','model'], ['make:frontend-store','store'], ['make:frontend-router','router'],
    ['make:frontend-route','route'], ['make:frontend-page','page'], ['make:frontend-layout','layout'], ['make:frontend-view','view'],
    ['make:frontend-component','component'], ['make:frontend-create-component','create-component'], ['make:frontend-functional-component','functional-component'],
    ['make:frontend-web-component','web-component'], ['make:frontend-island','island'], ['make:frontend-realtime-component','realtime-component'],
    ['make:frontend-companion','companion'], ['make:frontend-repository','repository'], ['make:frontend-service','service'], ['make:frontend-resource','resource'],
    ['make:frontend-policy','policy'], ['make:frontend-middleware','middleware'], ['make:frontend-form','form'], ['make:frontend-transport','transport'],
    ['make:frontend-plugin','plugin'], ['make:frontend-test','test'], ['make:frontend-definition','definition'],
  ];
  for (const [name, kind] of artifacts) {
    add({ ...GENERATOR_META, signature: `${name} {name} {--style=} {--mode=} {--path=} {--tag=} {--realtime=live} {--hydration=visible} {--dry-run} {--diff} {--force}`, description: `Generate a ${kind} frontend artifact.` }, async (_c, h) => studio.generator.makeArtifact(kind, h.arg('name'), generation(h, { style: h.opt('style'), mode: h.opt('mode'), path: h.opt('path'), tag: h.opt('tag'), realtime: h.opt('realtime', 'live'), hydration: h.opt('hydration', 'visible') })));
  }
  add({ ...GENERATOR_META, signature: 'make:reactive {name} {--style=reactive} {--realtime=} {--dry-run} {--diff} {--force}', description: 'Compatibility alias for a RawNode reactive frontend component.' }, async (_c, h) => studio.generator.makeArtifact(h.opt('realtime') ? 'realtime-component' : 'component', h.arg('name'), generation(h, { style: h.opt('style', 'reactive'), realtime: h.opt('realtime') })));
  add({ ...GENERATOR_META, signature: 'make:frontend-ui-library {name} {--primary=} {--tokens} {--themes=} {--primitives} {--stories} {--tests} {--all} {--dry-run} {--diff} {--force}', description: 'Generate a zero-dependency RawNode UI library and design-token foundation.' }, async (_c, h) => studio.generator.makeUiLibrary(h.arg('name'), generation(h, { primary: h.opt('primary'), themes: h.opt('themes'), all: h.flag('all') })));
  add({ ...GENERATOR_META, signature: 'make:frontend-ui-component {name} {--library=raw-ui} {--kind=primitive} {--web-component} {--story} {--test} {--dry-run} {--diff} {--force}', description: 'Generate a UI primitive, component, or pattern.' }, async (_c, h) => studio.generator.makeUiComponent(h.arg('name'), generation(h, { library: h.opt('library', 'raw-ui'), kind: h.opt('kind', 'primitive'), webComponent: h.flag('web-component'), story: h.optBool('story', true), test: h.optBool('test', true) })));
  add({ ...GENERATOR_META, signature: 'make:frontend-theme {name} {--dry-run} {--diff} {--force}', description: 'Generate a semantic frontend theme.' }, async (_c, h) => studio.generator.makeTheme(h.arg('name'), generation(h)));
  add({ ...GENERATOR_META, signature: 'make:frontend-token {name} {--value=} {--dry-run} {--diff} {--force}', description: 'Generate a design token module.' }, async (_c, h) => studio.generator.makeToken(h.arg('name'), generation(h, { value: h.opt('value') })));
  add({ ...GENERATOR_META, signature: 'make:frontend-pattern {name} {--dry-run} {--diff} {--force}', description: 'Generate a reusable UI pattern.' }, async (_c, h) => studio.generator.makePattern(h.arg('name'), generation(h)));
  add({ ...GENERATOR_META, signature: 'make:frontend-icon {name} {--dry-run} {--diff} {--force}', description: 'Generate an accessible zero-dependency SVG icon adapter.' }, async (_c, h) => studio.generator.makeIcon(h.arg('name'), generation(h)));
  add({ ...GENERATOR_META, signature: 'make:frontend-story {subject} {story=default} {--kind=components} {--dry-run} {--diff} {--force}', description: 'Generate a deterministic frontend story.' }, async (_c, h) => studio.generator.makeStory(h.arg('subject'), h.arg('story', 'default'), generation(h, { kind: h.opt('kind', 'components') })));
  add({ ...GENERATOR_META, signature: 'make:frontend-preset {name} {--mode=spa} {--layout=app} {--dry-run} {--diff} {--force}', description: 'Generate an inspectable frontend application preset.' }, async (_c, h) => studio.generator.makePreset(h.arg('name'), generation(h, { mode: h.opt('mode', 'spa'), layout: h.opt('layout', 'app') })));
  add({ ...GENERATOR_META, signature: 'frontend:install {name=Main} {--mode=spa} {--preset=blank} {--base-path=/app} {--ui-library} {--dry-run} {--diff} {--force}', description: 'Install a complete Frontend Studio architecture through one transaction.' }, async (_c, h) => studio.generator.install(generation(h, { name: h.arg('name', 'Main'), mode: h.opt('mode', 'spa'), preset: h.opt('preset', 'blank'), basePath: h.opt('base-path', '/app'), uiLibrary: h.optBool('ui-library', true) })));

  // Catalog and definitions.
  add({ ...READ_META, signature: 'frontend:list {kind?} {--refresh}', description: 'List Frontend Studio applications or one artifact category.' }, async (_c, h) => ({ ok: true, kind: h.arg('kind', 'applications'), items: await studio.list(h.arg('kind', 'applications'), { refresh: h.flag('refresh') }) }));
  add({ ...READ_META, signature: 'frontend:applications {--refresh}', description: 'List discovered frontend application definitions.' }, async (_c, h) => ({ ok: true, applications: await studio.applications({ refresh: h.flag('refresh') }) }));
  add({ ...READ_META, signature: 'frontend:application:show {name}', description: 'Show one normalized frontend application definition.' }, async (_c, h) => ({ ok: true, application: await studio.application(h.arg('name')) }));
  for (const [command, kind] of [['frontend:features','features'],['frontend:components','components'],['frontend:pages','pages'],['frontend:layouts','layouts'],['frontend:routes','routes'],['frontend:islands','islands'],['frontend:web-components','webComponents'],['frontend:ui','ui']]) {
    add({ ...READ_META, signature: `${command} {--refresh}`, description: `List compiled frontend ${kind}.` }, async (_c, h) => ({ ok: true, [kind]: await studio.list(kind, { refresh: h.flag('refresh') }) }));
  }
  for (const [command, kind] of [['frontend:component:show','components'],['frontend:page:show','pages'],['frontend:layout:show','layouts'],['frontend:route:show','routes'],['frontend:ui:show','ui']]) {
    add({ ...READ_META, signature: `${command} {name}`, description: `Inspect one compiled frontend ${kind.slice(0,-1)}.` }, async (_c, h) => ({ ok: true, [kind.slice(0,-1)]: await studio.show(kind, h.arg('name')) }));
  }
  add({ ...READ_META, signature: 'frontend:stories {subject?} {--refresh}', description: 'List deterministic frontend stories.' }, async (_c, h) => ({ ok: true, stories: await studio.stories.list(h.arg('subject'), { refresh: h.flag('refresh') }) }));
  add({ ...READ_META, signature: 'frontend:story:show {subject} {story=default}', description: 'Show one normalized frontend story.' }, async (_c, h) => ({ ok: true, story: await studio.story(h.arg('subject'), h.arg('story', 'default')) }));
  add({ ...READ_META, signature: 'frontend:presets', description: 'List built-in and application frontend presets.' }, async () => ({ ok: true, presets: studio.presets.list() }));
  add({ ...READ_META, signature: 'frontend:preset:show {name}', description: 'Inspect one frontend preset.' }, async (_c, h) => ({ ok: true, preset: studio.presets.require(h.arg('name')) }));

  // Manifest, import map, graph, hydration, security, rendering, and snapshots.
  add({ ...READ_META, signature: 'frontend:manifest {--write} {--refresh}', description: 'Compile the authoritative Frontend Studio manifest.' }, async (_c, h) => studio.buildManifest({ write: h.flag('write'), refresh: h.flag('refresh') }));
  add({ ...READ_META, signature: 'frontend:manifest:verify {--required}', description: 'Verify the stored frontend manifest against current sources.' }, async (_c, h) => studio.verifyManifest({ required: h.flag('required') }));
  add({ ...READ_META, signature: 'frontend:manifest:diff', description: 'Diff the stored frontend manifest against current sources.' }, async () => studio.manifestDiff());
  add({ ...READ_META, signature: 'frontend:manifest:fingerprint', description: 'Print the current deterministic frontend fingerprint.' }, async () => { const manifest = await studio.compiler.compile(); return { ok: true, fingerprint: manifest.buildId, schemaVersion: manifest.schemaVersion }; });
  add({ ...READ_META, signature: 'frontend:importmap', description: 'Inspect the normalized browser import map.' }, async () => studio.importMapInspector.inspect());
  add({ ...READ_META, signature: 'frontend:importmap:verify', description: 'Validate required aliases, prefixes, origins, and target paths.' }, async () => studio.importMapInspector.inspect({ required: ['#reactive', '#mvc', '#frontend/', '#frontend-studio', '#ui/'] }));
  add({ ...READ_META, signature: 'frontend:assets:graph', description: 'Inspect frontend module dependencies, unresolved imports, and cycles.' }, async () => { const manifest = await studio.compiler.compile(); return { ok: manifest.assetGraph.unresolved.length === 0, assetGraph: manifest.assetGraph }; });
  add({ ...READ_META, signature: 'frontend:hydrate:plan', description: 'Inspect component and island hydration strategies and lifecycle issues.' }, async () => { const manifest = await studio.compiler.compile(); return { ok: manifest.hydration.issues?.every?.((item) => item.level !== 'error') !== false, hydration: manifest.hydration }; });
  add({ ...RENDER_META, signature: 'frontend:ssr:render {subject} {--view=} {--story=default} {--data=} {--data-file=} {--hydrate}', description: 'Render a bounded frontend SSR projection without starting a listener.', sensitiveOptions: ['data'] }, async (_c, h) => studio.render(h.arg('subject'), { view: h.opt('view'), data: await h.data(), hydrate: h.flag('hydrate') }));
  add({ ...READ_META, signature: 'frontend:sdspa:doctor', description: 'Validate SDSPA configuration, page lifecycle exports, and managed assets.' }, async () => { const manifest = await studio.compiler.compile(); const pages = manifest.pages.filter((page) => page.file.includes('sdspa') || page.mount); const issues = pages.filter((page) => !page.unmount).map((page) => ({ level: 'warning', code: 'sdspa-unmount-missing', file: page.file })); return { ok: !issues.some((item) => item.level === 'error'), pages, issues }; });
  add({ ...READ_META, signature: 'frontend:lint {--refresh}', description: 'Run import-map, asset-graph, hydration, manifest, and security linting.' }, async (_c, h) => studio.lint({ refresh: h.flag('refresh') }));
  add({ ...READ_META, signature: 'frontend:test {--refresh}', description: 'Run deterministic static Frontend Studio contract validation.' }, async (_c, h) => { const [doctor, lint] = await Promise.all([studio.doctor(), studio.lint({ refresh: h.flag('refresh') })]); return { ok: doctor.ok && lint.ok, doctor, lint }; });
  add({ ...RENDER_META, signature: 'frontend:preview {subject} {--story=default} {--view=} {--data=} {--data-file=} {--hydrate}', description: 'Create bounded HTML, story, integrity, and report preview artifacts.', sensitiveOptions: ['data'] }, async (_c, h) => studio.previewStory(h.arg('subject'), { story: h.opt('story', 'default'), view: h.opt('view'), data: await h.data(), hydrate: h.flag('hydrate') }));
  add({ ...RENDER_META, signature: 'frontend:snapshots {subject?} {story?} {--update}', description: 'Compare or update deterministic frontend snapshots.' }, async (_c, h) => snapshotAcross(studio, h));

  // Diagnostics and lifecycle.
  add({ ...READ_META, signature: 'frontend:doctor {--require-manifest}', description: 'Diagnose Frontend Studio sources, aliases, manifest, security, and lifecycle contracts.' }, async (_c, h) => studio.doctor({ requireManifest: h.flag('require-manifest') }));
  add({ ...READ_META, signature: 'frontend:health', description: 'Inspect Frontend Studio readiness without listener startup.' }, async () => studio.health());
  add({ ...READ_META, signature: 'frontend:config', description: 'Print the redacted normalized Frontend Studio configuration.' }, async () => ({ ok: true, config: redact(studio.config) }));
  add({ ...READ_META, signature: 'frontend:cache', description: 'Inspect View and Frontend Studio cache state.' }, async () => ({ ok: true, frontend: studio.snapshot(), view: safeResolve(studio.app, 'view.cache')?.snapshot?.() || null }));
  add({ ...MUTATION_META, signature: 'frontend:clear {--apply}', description: 'Clear Frontend Studio previews, snapshots, and discovery caches.', lock: Object.freeze({ ttl: '1m', wait: '3s' }) }, async (_c, h) => { requireApply(h, 'frontend:clear'); return studio.clear(); });
  add({ ...READ_META, signature: 'frontend:optimize', description: 'Compile and persist the production frontend manifest.' }, async () => studio.optimize());
  add({ ...READ_META, signature: 'frontend:studio {--host=127.0.0.1} {--port=0} {--token=}', description: 'Start the explicit token-protected local Frontend Studio.', processMode: 'long-running', allowTransportStart: true, allowTransportAutoStart: false, allowBackgroundStart: true, allowBackgroundAutoStart: false, remoteAllowed: false, sensitiveOptions: ['token'] }, async (context, h) => { const result = await studio.server.start({ host: h.opt('host', studio.config.localServer.host), port: h.integer('port', studio.config.localServer.port, 0, 65535), token: h.opt('token') || undefined }); if (!context.io?.isMachine?.()) context.io?.info?.(`Frontend Studio: ${result.url}`); await waitForAbort(context.signal); await studio.server.close(); return { ok: true, closed: true }; });

  // Low-level reactive runtime diagnostics remain a distinct namespace.
  for (const kind of ['runtime','security','directives','components','metrics','manifest']) add({ ...READ_META, signature: `reactive:${kind}`, description: `Inspect rawnode-reactive ${kind} contracts through Frontend Studio.` }, async () => studio.reactiveDiagnostics(kind));
  add({ ...READ_META, signature: 'reactive:doctor', description: 'Diagnose the rawnode-reactive runtime, import map, lifecycle, and security contracts.' }, async () => { const [doctor, runtime] = await Promise.all([studio.doctor(), studio.reactiveDiagnostics('runtime')]); return { ok: doctor.ok, doctor, runtime }; });

  return Object.freeze(commands);
}

export function registerFrontendStudioCommands(app, studio, options = {}) {
  const commands = options.commands || createFrontendStudioCommands(studio);
  const bindings = [];
  for (const command of commands) {
    const name = String(command.signature || '').trim().split(/\s+/)[0];
    if (!name) continue;
    const key = `command.${name.replace(/:/g, '.')}`;
    if (bindInstance(app, key, command, options.collisionPolicy || 'preserve')) {
      tag(app, key, COMMAND_TAG, 'frontend.command', 'frontend.studio.command');
      bindings.push(key);
    }
  }
  return Object.freeze({ commands, bindings });
}

function helpers(context) {
  const input = context.input;
  const cwd = path.resolve(context.workingDirectory || process.cwd());
  const h = {
    arg: (name, fallback = undefined) => input?.argument?.(name, fallback) ?? fallback,
    opt: (name, fallback = undefined) => input?.option?.(name, fallback) ?? fallback,
    flag: (name) => { const value = input?.option?.(name, false); return parseBool(value, value === true); },
    optBool: (name, fallback) => parseBool(input?.option?.(name, fallback), fallback),
    integer: (name, fallback, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) => { const value = Number(input?.option?.(name, fallback)); return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback; },
  };
  h.data = async () => { let value = {}; const file = h.opt('data-file'); if (file) value = JSON.parse(await readFile(path.resolve(cwd, file), 'utf8')); const inline = h.opt('data'); if (inline) value = { ...value, ...(typeof inline === 'object' ? inline : JSON.parse(String(inline))) }; return value; };
  return h;
}
function generation(h, extra = {}) { return { dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force'), ...extra }; }
function pickFlags(h, names, extra = {}) { const output = { ...extra }; for (const name of names) output[name] = h.flag(name); return output; }
async function snapshotAcross(studio, h) { const subjects = h.arg('subject') ? [h.arg('subject')] : (await studio.stories.list()).map((entry) => entry.subject); const unique = [...new Set(subjects)]; const results = []; for (const subject of unique) { const stories = h.arg('story') ? [h.arg('story')] : (await studio.stories.list(subject)).map((entry) => entry.name); for (const story of (stories.length ? stories : ['default'])) { try { results.push(await studio.snapshotStory(subject, story, { update: h.flag('update') })); } catch (error) { results.push({ ok: false, subject, story, error: { code: error.code, message: error.message } }); } } } return { ok: results.every((item) => item.ok), count: results.length, results }; }
function requireApply(h, name) { if (!h.flag('apply')) throw Object.assign(new Error(`${name} requires explicit --apply authorization.`), { code: 'FRONTEND_APPLY_FLAG_REQUIRED' }); }
function report(context, result, fallback) { if (context.io?.isMachine?.()) return; if (result?.ok === false) context.io?.warning?.(result.message || `${fallback} completed with issues.`); else context.io?.success?.(result?.message || fallback || 'Frontend Studio command completed.'); }
function bindInstance(app, key, value, policy = 'preserve') { if (isBound(app, key)) { if (policy === 'preserve') return false; if (policy !== 'replace') throw new Error(`Application binding [${key}] already exists.`); try { app?.container?.forget?.(key); } catch {} } if (typeof app?.instance === 'function') app.instance(key, value); else if (typeof app?.container?.instance === 'function') app.container.instance(key, value); else if (typeof app?.singleton === 'function') app.singleton(key, () => value); else if (typeof app?.bind === 'function') app.bind(key, () => value, { singleton: true }); else throw new TypeError(`Application cannot bind Frontend Studio command [${key}].`); return true; }
function isBound(app, key) { try { return typeof app?.bound === 'function' ? app.bound(key) : !!app?.container?.has?.(key); } catch { return false; } }
function tag(app, key, ...values) { try { if (typeof app?.tag === 'function') return app.tag(key, ...values); if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...values); } catch {} }
async function waitForAbort(signal) { if (!signal) return new Promise(() => {}); if (signal.aborted) return; await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); }
export default createFrontendStudioCommands;
