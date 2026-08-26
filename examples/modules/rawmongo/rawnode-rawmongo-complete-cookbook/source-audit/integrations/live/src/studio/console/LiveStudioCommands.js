'use strict';

import { readFile } from 'node:fs/promises';
import { LiveStudioNotFoundError } from '../errors/LiveStudioError.js';
import { bool, kebab, parseDuration, redact, resolveService, stableJson } from '../support/index.js';

function inputOf(value) {
  if (!value) return { _: [], options: {} };
  if (typeof value.payload === 'function') value = value.payload();
  if (typeof value.toJSON === 'function' && !Array.isArray(value)) {
    try { value = { ...value.toJSON(), ...value }; } catch {}
  }
  const positional = Array.isArray(value._) ? value._ : Array.isArray(value.arguments) ? value.arguments : [];
  return { _: positional, options: { ...value }, raw: value };
}

function option(input, ...names) {
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(input.options, name)) return input.options[name];
    const camel = name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    if (Object.prototype.hasOwnProperty.call(input.options, camel)) return input.options[camel];
  }
  return undefined;
}

function output(io, value) {
  if (io?.json) { io.json(value); return value; }
  if (io?.writeJson) { io.writeJson(value); return value; }
  return value;
}

function meta(name, overrides = {}) {
  const generator = name.startsWith('make:');
  const studio = name === 'live:studio';
  const destructive = ['live:flush', 'live:state:flush', 'live:manifest:clear'].includes(name);
  return Object.freeze({
    name,
    namespace: name.split(':')[0],
    boot: generator ? 'none' : 'application',
    profile: generator ? 'none' : 'application',
    requires: generator ? [] : ['live'],
    processMode: studio ? 'long-running' : 'finite',
    allowTransportStart: studio,
    allowTransportAutoStart: false,
    allowBackgroundStart: studio,
    allowBackgroundAutoStart: false,
    destructive,
    remoteAllowed: !destructive && !studio,
    lock: destructive ? { enabled: true, key: name, ttlMs: 30000 } : null,
    sensitiveOptions: ['token', 'secret', 'signature', 'snapshot'],
    outputFormats: ['text', 'json'],
    ...overrides,
  });
}

class LiveStudioCommand {
  constructor({ name, signature = name, description, manager, handler, metadata = {} }) {
    this.name = name; this.signature = signature; this.description = description;
    this.manager = manager; this.meta = meta(name, metadata); this.handler = handler;
  }
  async handle(payload = {}, io = null) {
    const input = inputOf(payload);
    const result = await this.handler({ input, io, manager: this.manager, command: this });
    return output(io, result);
  }
  async run(payload = {}, io = null) { return this.handle(payload, io); }
}

const GENERATORS = [
  ['make:live', 'make:live {name} {--type=component} {--view=rnv} {--state=ephemeral} {--state-owner=server} {--companion} {--presence} {--broadcast} {--story} {--test} {--all} {--dry-run} {--diff} {--force}', 'Generate a Live component or application artifact.', null],
  ['make:live-form', 'make:live-form {name} {--all} {--dry-run} {--diff} {--force}', 'Generate an enterprise Live form.', 'form'],
  ['make:live-page', 'make:live-page {name} {--layout=} {--sdspa} {--all} {--dry-run} {--diff} {--force}', 'Generate a full Live page.', 'page'],
  ['make:live-layout', 'make:live-layout {name} {--mode=live} {--all} {--dry-run} {--diff} {--force}', 'Generate a Live or Live SDSPA layout.', 'layout'],
  ['make:live-child', 'make:live-child {name} {--parent=} {--all} {--dry-run} {--diff} {--force}', 'Generate a keyed nested Live child component.', 'nested'],
  ['make:live-upload', 'make:live-upload {name} {--all} {--dry-run} {--diff} {--force}', 'Generate a Live upload component.', 'upload'],
  ['make:live-stream', 'make:live-stream {name} {--all} {--dry-run} {--diff} {--force}', 'Generate a Live stream component.', 'stream'],
  ['make:live-collaboration', 'make:live-collaboration {name} {--presence} {--persistent} {--clustered} {--all} {--dry-run} {--diff} {--force}', 'Generate a shared Live collaboration component.', 'collaboration'],
  ['make:live-wizard', 'make:live-wizard {name} {--all} {--dry-run} {--diff} {--force}', 'Generate a multi-step Live wizard.', 'wizard'],
  ['make:live-story', 'make:live-story {component} {story=default} {--dry-run} {--diff} {--force}', 'Generate a deterministic Live story.', 'story'],
  ['make:live-test', 'make:live-test {component} {--dry-run} {--diff} {--force}', 'Generate a Live test.', 'test'],
  ['make:live-policy', 'make:live-policy {name} {--dry-run} {--diff} {--force}', 'Generate a Live policy.', 'policy'],
  ['make:live-middleware', 'make:live-middleware {name} {--dry-run} {--diff} {--force}', 'Generate Live action middleware.', 'middleware'],
  ['make:live-listener', 'make:live-listener {name} {--dry-run} {--diff} {--force}', 'Generate a Live lifecycle listener.', 'listener'],
];

function generatorHandler(forcedType) {
  return async ({ input, manager }) => {
    const name = input._[0] || option(input, 'name');
    if (!name) throw new TypeError('A Live artifact name is required.');
    const type = forcedType || option(input, 'type') || 'component';
    if (type === 'story') {
      return manager.generator.execute(name, { type: 'component', story: true, dryRun: bool(option(input, 'dry-run', 'dryRun')), force: bool(option(input, 'force')) });
    }
    if (type === 'test') return manager.generator.execute(name, { type: 'component', test: true, dryRun: bool(option(input, 'dry-run', 'dryRun')), force: bool(option(input, 'force')) });
    if (type === 'policy') return manager.generator.execute(name, { type: 'component', policy: true, dryRun: bool(option(input, 'dry-run', 'dryRun')), force: bool(option(input, 'force')) });
    if (type === 'middleware') return manager.generator.execute(name, { type: 'component', middleware: name, dryRun: bool(option(input, 'dry-run', 'dryRun')), force: bool(option(input, 'force')) });
    if (type === 'listener') return manager.generator.execute(name, { type: 'component', listener: name, dryRun: bool(option(input, 'dry-run', 'dryRun')), force: bool(option(input, 'force')) });
    return manager.generator.execute(name, {
      type,
      viewFormat: option(input, 'view') === 'markdown' ? 'markdown' : 'rnv',
      state: option(input, 'state') || (bool(option(input, 'clustered')) ? 'clustered' : bool(option(input, 'persistent')) ? 'persistent' : undefined),
      stateOwner: option(input, 'state-owner', 'stateOwner') || 'server',
      companion: bool(option(input, 'companion')),
      presence: bool(option(input, 'presence')),
      broadcast: bool(option(input, 'broadcast')),
      sdspa: bool(option(input, 'sdspa')),
      mode: option(input, 'mode'),
      story: bool(option(input, 'story')),
      test: bool(option(input, 'test')),
      all: bool(option(input, 'all')),
      dryRun: bool(option(input, 'dry-run', 'dryRun')),
      force: bool(option(input, 'force')),
    });
  };
}

function identity(input) { return input._[0] || option(input, 'component', 'name', 'id'); }

export function createLiveStudioCommands({ manager } = {}) {
  const commands = [];
  for (const [name, signature, description, type] of GENERATORS) {
    commands.push(new LiveStudioCommand({ name, signature, description, manager, handler: generatorHandler(type) }));
  }

  const add = (name, signature, description, handler, metadata = {}) => commands.push(new LiveStudioCommand({ name, signature, description, manager, handler, metadata }));

  add('live:list', 'live:list {--type=} {--json}', 'List registered Live definitions.', async ({ input, manager }) => ({ ok: true, components: (await manager.registry.discover()).filter((item) => !option(input, 'type') || item.type === option(input, 'type')).map((item) => item.toJSON()) }));
  add('live:show', 'live:show {component}', 'Show a compiled Live definition.', async ({ input, manager }) => ({ ok: true, component: manager.registry.get(identity(input)).toJSON() }));
  add('live:actions', 'live:actions {component}', 'Inspect exposed Live actions.', async ({ input, manager }) => ({ ok: true, component: identity(input), actions: manager.registry.get(identity(input)).actions }));
  add('live:props', 'live:props {component}', 'Inspect typed Live props.', async ({ input, manager }) => ({ ok: true, component: identity(input), props: manager.registry.get(identity(input)).props }));
  add('live:listeners', 'live:listeners {component}', 'Inspect Live listeners.', async ({ input, manager }) => ({ ok: true, component: identity(input), listeners: manager.registry.get(identity(input)).listeners }));
  add('live:forms', 'live:forms', 'List Live forms and wizards.', async ({ manager }) => ({ ok: true, forms: (await manager.registry.discover()).filter((item) => ['form', 'wizard'].includes(item.type)).map((item) => item.toJSON()) }));
  add('live:pages', 'live:pages', 'List Live pages and layouts.', async ({ manager }) => ({ ok: true, pages: (await manager.registry.discover()).filter((item) => ['page', 'layout'].includes(item.type)).map((item) => item.toJSON()) }));
  add('live:views', 'live:views', 'List Live view contracts.', async ({ manager }) => ({ ok: true, views: (await manager.registry.discover()).map((item) => ({ component: item.id, view: item.view, format: item.viewFormat })) }));
  add('live:tree', 'live:tree {component?}', 'Inspect the Live component tree.', async ({ input, manager }) => {
    const target = identity(input); const items = target ? [manager.registry.get(target)] : await manager.registry.discover();
    return { ok: true, trees: items.map((item) => ({ component: item.id, children: item.children })) };
  });
  add('live:tree:validate', 'live:tree:validate {component}', 'Validate nested component identities and keys.', async ({ input, manager }) => manager.validate(identity(input), { strict: true }));
  add('live:variables', 'live:variables {component}', 'Inspect the Live view-variable contract.', async ({ input, manager }) => ({ ok: true, component: identity(input), variables: manager.registry.get(identity(input)).variables.describe() }));
  add('live:validate', 'live:validate {component?} {--all} {--strict}', 'Validate Live definitions, views, props, actions, trees, and ownership.', async ({ input, manager }) => manager.validate(identity(input) || null, { strict: bool(option(input, 'strict')) }));
  add('live:lint', 'live:lint {component?} {--strict}', 'Lint Live definitions and production contracts.', async ({ input, manager }) => manager.validate(identity(input) || null, { strict: bool(option(input, 'strict')) }));

  add('live:stories', 'live:stories {component?}', 'List deterministic Live stories.', async ({ input, manager }) => ({ ok: true, stories: (await manager.stories.list(identity(input) || null)).map((item) => item.toJSON()) }));
  add('live:story:show', 'live:story:show {component} {story=default}', 'Show a Live story.', async ({ input, manager }) => ({ ok: true, story: (await manager.stories.get(input._[0], input._[1] || 'default')).toJSON() }));
  add('live:preview', 'live:preview {component} {--story=default} {--write}', 'Render a finite, listener-free Live preview.', async ({ input, manager }) => bool(option(input, 'write')) ? manager.preview.write(identity(input), option(input, 'story') || input._[1] || 'default') : manager.preview.render(identity(input), option(input, 'story') || input._[1] || 'default'));
  add('live:scenario', 'live:scenario {component} {story=default}', 'Run a deterministic Live scenario.', async ({ input, manager }) => manager.scenarios.run(input._[0], input._[1] || option(input, 'story') || 'default'));
  add('live:snapshots', 'live:snapshots {component} {story=default} {--update}', 'Compare or update a Live snapshot.', async ({ input, manager }) => {
    const component = input._[0]; const story = input._[1] || option(input, 'story') || 'default';
    const value = await manager.preview.render(component, story);
    return manager.snapshots.compare(kebab(component), kebab(story), value, { update: bool(option(input, 'update')) });
  });

  add('live:manifest:build', 'live:manifest:build {--write}', 'Compile the Live Studio production manifest.', async ({ input, manager }) => bool(option(input, 'write')) ? manager.manifest.write({ refresh: true }) : manager.manifest.build({ refresh: true }));
  add('live:manifest:verify', 'live:manifest:verify {--required}', 'Verify the current Live Studio manifest.', async ({ input, manager }) => manager.manifest.verify({ required: bool(option(input, 'required')), refresh: true }));
  add('live:manifest:diff', 'live:manifest:diff', 'Compare source definitions with the stored Live manifest.', async ({ manager }) => manager.manifest.diff());
  add('live:manifest:fingerprint', 'live:manifest:fingerprint', 'Print the deterministic Live manifest fingerprint.', async ({ manager }) => { const manifest = await manager.manifest.build({ refresh: true }); return { ok: true, fingerprint: manifest.buildId }; });
  add('live:optimize', 'live:optimize', 'Compile and write optimized Live Studio metadata.', async ({ manager }) => manager.manifest.write({ refresh: true }));

  add('live:studio:doctor', 'live:studio:doctor {--require-manifest}', 'Diagnose Live Studio definitions, services, manifests, and runtime integrations.', async ({ input, manager }) => {
    const health = await manager.health();
    if (bool(option(input, 'require-manifest'))) health.requiredManifest = await manager.manifest.verify({ required: true, refresh: true });
    return health;
  });
  add('live:studio:health', 'live:studio:health', 'Inspect Live Studio readiness.', async ({ manager }) => manager.health());
  add('live:studio:metrics', 'live:studio:metrics', 'Inspect redacted Live metrics.', async ({ manager }) => {
    const metrics = resolveService(manager.app, ['live.metrics', 'metrics.live'], null);
    return { ok: true, metrics: redact(typeof metrics?.snapshot === 'function' ? await metrics.snapshot() : typeof metrics?.toJSON === 'function' ? metrics.toJSON() : metrics) };
  });
  add('live:cluster:doctor', 'live:cluster:doctor', 'Diagnose Live cluster state and Redis bridge readiness.', async ({ manager }) => manager.diagnostics.cluster.inspect());
  add('live:delivery:doctor', 'live:delivery:doctor', 'Diagnose operation-ledger and delivery semantics.', async ({ manager }) => manager.diagnostics.delivery.inspect());
  add('live:scheduler:doctor', 'live:scheduler:doctor', 'Diagnose keyed action scheduler state.', async ({ manager }) => manager.diagnostics.scheduler.inspect());
  add('live:resume:doctor', 'live:resume:doctor', 'Diagnose Live resume-token and session state.', async ({ manager }) => manager.diagnostics.resume.inspect());
  add('live:state:doctor', 'live:state:doctor', 'Diagnose Live state-store readiness.', async ({ manager }) => manager.diagnostics.state.inspect());

  add('live:form:show', 'live:form:show {form}', 'Inspect a Live form definition.', async ({ input, manager }) => ({ ok: true, form: manager.registry.get(identity(input)).toJSON() }));
  add('live:form:contract', 'live:form:contract {form}', 'Inspect a Live form variable and action contract.', async ({ input, manager }) => { const value = manager.registry.get(identity(input)); return { ok: true, form: value.id, variables: value.variables.describe(), actions: value.actions }; });
  add('live:form:validate', 'live:form:validate {form} {--story=default}', 'Validate a Live form against a deterministic story.', async ({ input, manager }) => { const form = manager.registry.get(identity(input)); const story = await manager.stories.get(form.id, option(input, 'story') || 'default'); return form.variables.validate(story.props || {}); });
  add('live:page:show', 'live:page:show {page}', 'Inspect a Live page definition.', async ({ input, manager }) => ({ ok: true, page: manager.registry.get(identity(input)).toJSON() }));
  add('live:page:render', 'live:page:render {page} {--story=default}', 'Render a finite Live page preview.', async ({ input, manager }) => manager.preview.render(identity(input), option(input, 'story') || 'default'));
  add('live:sdspa:doctor', 'live:sdspa:doctor', 'Diagnose Live and SDSPA integration.', async ({ manager }) => ({ ok: true, live: Boolean(resolveService(manager.app, ['live'], null)), sdspa: Boolean(resolveService(manager.app, ['sdspa', 'sdspa.manager'], null)), manifest: await manager.manifest.verify({ required: false }) }));
  add('live:sdspa:manifest', 'live:sdspa:manifest', 'Inspect Live page and layout SDSPA contracts.', async ({ manager }) => { const manifest = await manager.manifest.build(); return { ok: true, pages: manifest.components.filter((item) => item.page?.enabled), layouts: manifest.components.filter((item) => item.type === 'layout') }; });

  add('live:collaboration:inspect', 'live:collaboration:inspect {component}', 'Inspect collaboration ownership, rooms, state, and operations.', async ({ input, manager }) => { const definition = manager.registry.get(identity(input)); return { ok: true, component: definition.id, room: definition.room, state: definition.state, ownership: definition.stateOwner, actions: definition.actions }; });
  add('live:presence', 'live:presence {room}', 'Inspect scoped Live presence.', async ({ input, manager }) => { const presence = resolveService(manager.app, ['live.presence'], null); return { ok: true, room: input._[0], presence: redact(typeof presence?.members === 'function' ? await presence.members(input._[0]) : null) }; });
  add('live:operations', 'live:operations {component?}', 'Inspect bounded Live operation-ledger state.', async ({ manager }) => manager.diagnostics.delivery.inspect());
  add('live:operation:show', 'live:operation:show {operationId}', 'Inspect one Live operation.', async ({ input, manager }) => { const ledger = resolveService(manager.app, ['live.operation.ledger'], null); const id = input._[0]; return { ok: true, operation: redact(typeof ledger?.get === 'function' ? await ledger.get(id) : null), id }; });
  add('live:conflicts', 'live:conflicts {component}', 'Inspect conflict-related Live diagnostics.', async ({ input, manager }) => ({ ok: true, component: identity(input), scheduler: await manager.diagnostics.scheduler.inspect(), delivery: await manager.diagnostics.delivery.inspect() }));
  add('live:tabs:doctor', 'live:tabs:doctor', 'Describe browser cross-tab coordination requirements.', async () => ({ ok: true, browserOwned: true, transports: ['BroadcastChannel', 'storage-event fallback'], note: 'Run browser diagnostics through Live Studio for active peers.' }));

  add('live:state:list', 'live:state:list {--prefix=}', 'List bounded Live state keys when supported.', async ({ input, manager }) => { const store = resolveService(manager.app, ['live.state', 'live.state.store'], null); return { ok: true, keys: redact(typeof store?.list === 'function' ? await store.list({ prefix: option(input, 'prefix') || '' }) : []) }; });
  add('live:state:history', 'live:state:history {key}', 'Inspect bounded Live state history.', async ({ input, manager }) => { const store = resolveService(manager.app, ['live.state', 'live.state.store'], null); return { ok: true, key: input._[0], history: redact(typeof store?.history === 'function' ? await store.history(input._[0]) : []) }; });
  add('live:state:flush', 'live:state:flush {key} {--apply}', 'Delete one Live state key after explicit confirmation.', async ({ input, manager }) => {
    if (!bool(option(input, 'apply'))) return { ok: true, mutation: false, key: input._[0], plan: 'delete' };
    const store = resolveService(manager.app, ['live.state', 'live.state.store'], null);
    if (typeof store?.delete !== 'function' && typeof store?.remove !== 'function') throw new Error('Live state store does not expose deletion.');
    await (store.delete?.(input._[0]) ?? store.remove?.(input._[0])); return { ok: true, mutation: true, key: input._[0] };
  }, { destructive: true, remoteAllowed: false, lock: { enabled: true, key: 'live:state:flush', ttlMs: 30000 } });

  add('live:studio', 'live:studio {--host=127.0.0.1} {--port=0} {--token=}', 'Start the explicit loopback-only Live Studio interface.', async ({ input, manager }) => {
    const server = manager.studio({ host: option(input, 'host') || undefined, port: option(input, 'port') == null ? undefined : Number(option(input, 'port')), token: option(input, 'token') || undefined });
    const signal = input.raw?.signal || input.raw?.abortSignal || null;
    const address = await server.start({ signal });
    if (signal) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    return address;
  }, { processMode: 'long-running', allowTransportStart: true, allowBackgroundStart: true, remoteAllowed: false });

  return commands;
}

export { LiveStudioCommand };
export default createLiveStudioCommands;
