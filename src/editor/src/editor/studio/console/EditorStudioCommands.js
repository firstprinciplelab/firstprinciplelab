'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { parseBool, readJsonFile, safeError } from '../support/index.js';
import { EditorMutationDeniedError, EditorStudioConfigurationError } from '../errors/EditorStudioError.js';

export const PROVIDER_OWNER = 'provider:editor';
export const COMMAND_TAG = 'console.command';

const GENERATOR_META = Object.freeze({
  boot: 'none', requires: [], optional: ['console.generation'], remoteAllowed: false,
  tags: ['editor', 'editor.studio', 'generator'],
});
const READ_META = Object.freeze({
  boot: 'application', requires: ['editor.studio'], optional: ['logger', 'events', 'view'],
  tags: ['editor', 'editor.studio', 'operations'],
});
const ENGINE_READ_META = Object.freeze({ ...READ_META, requires: ['editor.studio', 'editor'] });
const RENDER_META = Object.freeze({ ...READ_META, optional: ['logger', 'events', 'view', 'editor'] , tags: ['editor', 'editor.studio', 'rendering'] });
const STUDIO_MUTATION_META = Object.freeze({
  boot: 'application', requires: ['editor.studio'], optional: ['logger', 'events', 'view'],
  destructive: true, remoteAllowed: false, lock: Object.freeze({ ttl: '2m', wait: '5s' }),
  tags: ['editor', 'editor.studio', 'mutation'],
});
const MUTATION_META = Object.freeze({
  boot: 'application', requires: ['editor.studio', 'editor'], optional: ['logger', 'events', 'editor.audit'],
  destructive: true, remoteAllowed: false, lock: Object.freeze({ ttl: '2m', wait: '5s' }),
  sensitiveOptions: ['data', 'data-file', 'variables', 'variables-file', 'reason', 'actor'],
  tags: ['editor', 'editor.studio', 'mutation'],
});

export class EditorStudioCommand {
  constructor(studio, definition = {}) {
    if (!studio) throw new TypeError('Editor Studio command requires an EditorStudioManager.');
    this.studio = studio;
    Object.assign(this, {
      signature: '', description: '', boot: 'application', requires: ['editor.studio'], optional: ['logger', 'events', 'view'],
      invocation: 'context', processMode: 'finite', allowTransportStart: false, allowTransportAutoStart: false,
      allowBackgroundStart: false, allowBackgroundAutoStart: false, owner: PROVIDER_OWNER,
      source: 'rawnode-editor/studio', outputFormats: ['ansi', 'plain', 'json'], remoteAllowed: true,
      tags: ['editor', 'editor.studio'], examples: [], sensitiveOptions: [], destructive: false, timeoutMs: 0,
      ...definition,
    });
  }
  async handle(context) {
    context.throwIfAborted?.();
    const result = await this.execute(context);
    report(context, result, this.description);
    return result;
  }
  async execute() { throw new Error(`${this.constructor.name}.execute() is not implemented.`); }
}
class OperationCommand extends EditorStudioCommand {
  constructor(studio, definition, operation) { super(studio, definition); this.operation = operation; }
  async execute(context) { return this.operation.call(this, context, helpers(context)); }
}
function define(studio, definition, operation) { return new OperationCommand(studio, definition, operation); }

export function createEditorStudioCommands(studio) {
  const commands = [];
  const add = (definition, operation) => commands.push(define(studio, definition, operation));

  // Transaction-safe generators. Existing make:editor-block/mark/policy commands remain untouched.
  add({ ...GENERATOR_META, signature: 'make:editor {name} {--mode=block} {--workflow=editorial} {--comments} {--realtime} {--presence} {--offline} {--publish} {--view} {--client} {--story} {--test} {--all} {--dry-run} {--diff} {--force}', description: 'Generate an Editor Definition and optional enterprise editing feature.' },
    async (_context, h) => studio.generator.makeEditor(h.arg('name'), generationOptions(h, { mode: h.opt('mode', 'block'), workflow: h.opt('workflow'), comments: h.flag('comments'), realtime: h.flag('realtime'), presence: h.flag('presence'), offline: h.optBool('offline', true), publish: h.flag('publish'), view: h.flag('view'), client: h.flag('client'), story: h.flag('story'), test: h.flag('test'), all: h.flag('all') })));
  add({ ...GENERATOR_META, signature: 'editor:generate:block {name} {--dry-run} {--diff} {--force}', description: 'Generate server and browser block definitions through the Studio generator.' }, async (_context, h) => studio.generator.makeBlock(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'editor:generate:mark {name} {--dry-run} {--diff} {--force}', description: 'Generate server and browser mark definitions through the Studio generator.' }, async (_context, h) => studio.generator.makeMark(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:editor-view {name} {--type=studio} {--dry-run} {--diff} {--force}', description: 'Generate a Studio, preview, or published RNV view.' }, async (_context, h) => studio.generator.makeView(h.arg('name'), generationOptions(h, { type: h.opt('type', 'studio') })));
  add({ ...GENERATOR_META, signature: 'make:editor-client {name} {--mode=block} {--dry-run} {--diff} {--force}', description: 'Generate an Editor Definition browser manifest.' }, async (_context, h) => studio.generator.makeClient(h.arg('name'), generationOptions(h, { mode: h.opt('mode', 'block') })));
  add({ ...GENERATOR_META, signature: 'make:editor-workflow {name} {--dry-run} {--diff} {--force}', description: 'Generate an Editor workflow contract.' }, async (_context, h) => studio.generator.makeWorkflow(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'editor:generate:policy {name} {--dry-run} {--diff} {--force}', description: 'Generate an Editor Studio authorization policy.' }, async (_context, h) => studio.generator.makePolicy(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:editor-publisher {name} {--dry-run} {--diff} {--force}', description: 'Generate an immutable-publication contract.' }, async (_context, h) => studio.generator.makePublisher(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:editor-story {definition} {story=default} {--mode=block} {--dry-run} {--diff} {--force}', description: 'Generate a deterministic Editor Studio story.' }, async (_context, h) => studio.generator.makeStory(h.arg('definition'), h.arg('story', 'default'), generationOptions(h, { mode: h.opt('mode', 'block') })));
  add({ ...GENERATOR_META, signature: 'make:editor-plugin {name} {--dry-run} {--diff} {--force}', description: 'Generate a browser Editor Studio plugin.' }, async (_context, h) => studio.generator.makePlugin(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:editor-listener {name} {--event=editor:document:updated} {--dry-run} {--diff} {--force}', description: 'Generate an editor-domain event listener.' }, async (_context, h) => studio.generator.makeListener(h.arg('name'), generationOptions(h, { event: h.opt('event', 'editor:document:updated') })));

  // Definition, schema, manifest, stories, rendering, and snapshots.
  add({ ...READ_META, signature: 'editor:types {--refresh}', description: 'List discovered reusable Editor Definitions.' }, async (_context, h) => ({ ok: true, definitions: await studio.list({ refresh: h.flag('refresh') }) }));
  add({ ...READ_META, signature: 'editor:type:show {definition}', description: 'Show one normalized Editor Definition contract.' }, async (_context, h) => ({ ok: true, definition: await studio.describe(h.arg('definition')) }));
  add({ ...READ_META, signature: 'editor:variables {definition}', description: 'Inspect one Editor Definition variable contract.' }, async (_context, h) => { const definition = await studio.describe(h.arg('definition')); return { ok: true, definition: definition.id, variables: definition.variables?.toJSON?.() || definition.variables }; });
  add({ ...READ_META, signature: 'editor:blocks {definition?}', description: 'List allowed blocks for one definition or the server schema.' }, async (_context, h) => { const name = h.arg('definition'); return name ? { ok: true, definition: name, blocks: (await studio.describe(name)).blocks } : { ok: true, schema: studio.schema()?.snapshot?.() || null }; });
  add({ ...READ_META, signature: 'editor:marks {definition?}', description: 'List allowed marks for one definition or the server schema.' }, async (_context, h) => { const name = h.arg('definition'); return name ? { ok: true, definition: name, marks: (await studio.describe(name)).marks } : { ok: true, schema: studio.schema()?.snapshot?.() || null }; });
  add({ ...READ_META, signature: 'editor:schema:compile {definition?} {--all} {--write}', description: 'Compile server/client schema-parity manifests.' }, async (_context, h) => h.arg('definition') && !h.flag('all') ? studio.compile(h.arg('definition')) : studio.manifest.build({ write: h.flag('write'), strictClient: studio.config.manifest.strictClient }));
  add({ ...READ_META, signature: 'editor:schema:validate {definition?} {--all} {--strict}', description: 'Validate Editor Definitions and server/client schema parity.' }, async (_context, h) => across(studio, h, async (name) => studio.validate(name, { throw: false, strict: h.flag('strict') })));
  add({ ...READ_META, signature: 'editor:schema:diff {definition}', description: 'Show server/client/publisher parity differences for a definition.' }, async (_context, h) => { const manifest = await studio.compile(h.arg('definition'), { throw: false }); return { ok: manifest.parity?.ok !== false, definition: manifest.id, parity: manifest.parity }; });
  add({ ...READ_META, signature: 'editor:schema:fingerprint {definition}', description: 'Show the immutable fingerprint for one compiled definition.' }, async (_context, h) => { const manifest = await studio.compile(h.arg('definition')); return { ok: true, definition: manifest.id, fingerprint: manifest.fingerprint, version: manifest.version, schemaVersion: manifest.documentSchemaVersion }; });
  add({ ...READ_META, signature: 'editor:manifest {--refresh} {--no-stories}', description: 'Build the content-addressed Editor Studio manifest.' }, async (_context, h) => studio.manifest.build({ write: true, refresh: h.flag('refresh'), includeStories: !h.flag('no-stories'), strictClient: studio.config.manifest.strictClient }));
  add({ ...READ_META, signature: 'editor:manifest:verify {--required} {--refresh}', description: 'Verify Editor Definition sources and manifest integrity.' }, async (_context, h) => studio.manifest.verify({ required: h.flag('required'), refresh: h.flag('refresh') }));
  add({ ...STUDIO_MUTATION_META, signature: 'editor:optimize {--refresh} {--reason=} {--apply}', description: 'Validate all definitions and rebuild the production manifest only with --apply.' }, async (_context, h) => { requireApply(h, 'editor:optimize'); studio.guard.assert('optimize', { ...h.guardOptions(), apply: true }); const validation = await across(studio, { ...h, arg: () => null, flag: (name) => name === 'all' }, async (name) => studio.validate(name, { throw: false })); const manifest = await studio.manifest.build({ write: true, refresh: h.flag('refresh'), includeStories: studio.config.manifest.includeStories, strictClient: studio.config.manifest.strictClient }); return { ok: validation.ok, validation, manifest }; });
  add({ ...READ_META, signature: 'editor:stories {definition?}', description: 'List deterministic Editor Studio stories.' }, async (_context, h) => ({ ok: true, stories: await studio.stories.list(h.arg('definition')) }));
  add({ ...RENDER_META, signature: 'editor:scenario {definition} {story=default} {--operations}', description: 'Run a deterministic Editor scenario without persistence.' }, async (_context, h) => studio.scenario(h.arg('definition'), h.arg('story', 'default'), { executeOperations: h.flag('operations') }));
  add({ ...RENDER_META, signature: 'editor:render {definition} {--story=default} {--document=} {--document-file=} {--variables=} {--variables-file=} {--format=*}', description: 'Render an Editor Definition without persistence or publication.' }, async (_context, h) => (await studio.render(h.arg('definition'), await h.renderOptions())).toJSON());
  add({ ...RENDER_META, signature: 'editor:preview {definition} {--story=default} {--document=} {--document-file=} {--variables=} {--variables-file=} {--no-write}', description: 'Render and optionally write bounded Editor preview artifacts.' }, async (_context, h) => studio.createPreview(h.arg('definition'), { ...(await h.renderOptions()), write: !h.flag('no-write') }));
  add({ ...RENDER_META, signature: 'editor:lint {definition?} {--all} {--story=default} {--strict}', description: 'Lint one or all Editor Definitions, variables, documents, and renderers.' }, async (_context, h) => across(studio, h, async (name) => { const validation = await studio.validate(name, { throw: false }); const rendered = await studio.render(name, { ...(await h.renderOptions()), throw: false }); return { ok: validation.ok && rendered.ok, validation, render: rendered.report }; }));
  add({ ...RENDER_META, signature: 'editor:snapshots {definition?} {--story=default} {--all} {--update}', description: 'Compare or update deterministic Editor Studio snapshots.' }, async (_context, h) => snapshotAcross(studio, h));
  add({ ...READ_META, signature: 'editor:cache', description: 'Inspect Studio registry, story cache, manifest, and engine cache state.' }, async () => ({ ok: true, studio: studio.snapshot(), manifest: await studio.manifest.load({ required: false }), engineCache: safeResolveStudio(studio, 'editor.cache')?.snapshot?.() || null }));
  add({ ...STUDIO_MUTATION_META, signature: 'editor:clear {--reason=} {--apply}', description: 'Clear Studio discovery/story caches only with --apply.' }, async (_context, h) => { requireApply(h, 'editor:clear'); studio.guard.assert('clear', { ...h.guardOptions(), apply: true }); const storyEntries = studio.stories.clear(); studio.registry.discovered = false; return { ok: true, storyEntries, registryRefreshRequired: true }; });

  // Documents and history. Existing editor:inspect/history/export/import/etc remain compatible.
  add({ ...ENGINE_READ_META, signature: 'editor:documents {--tenant=} {--workspace=} {--status=} {--limit=100}', description: 'List bounded redacted editor document summaries.' }, async (context, h) => listDocuments(studio, h, context));
  add({ ...MUTATION_META, signature: 'editor:document:create {definition} {--id=} {--title=} {--variables=} {--variables-file=} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Create a document from an Editor Definition only with --apply.' }, async (context, h) => { requireApply(h, 'editor:document:create'); const definition = await studio.definition(h.arg('definition')); const manifest = await studio.compile(h.arg('definition')); studio.guard.assert('document:create', { ...h.guardOptions(), definition: manifest.id, apply: true }); const initial = definition.initialDocument(); const engineContext = h.editorContext(context); return studio.engine().create({ ...initial, id: h.opt('id') || undefined, title: h.opt('title') || initial.title, meta: { ...(initial.meta || {}), definition: manifest.id, definitionVersion: manifest.version } }, engineContext); });
  add({ ...ENGINE_READ_META, signature: 'editor:document:show {id} {--actor=} {--tenant=} {--workspace=} {--full}', description: 'Show a redacted document summary or the complete authorized document.' }, async (context, h) => { const document = await studio.engine().get(h.arg('id'), { ...h.editorContext(context), create: false }); return { ok: !!document, document: h.flag('full') ? document : documentSummary(document) }; });
  add({ ...ENGINE_READ_META, signature: 'editor:document:validate {id} {--definition=} {--actor=} {--tenant=} {--workspace=}', description: 'Validate a persisted document against its Editor Definition and server schema.' }, async (context, h) => { const document = await studio.engine().get(h.arg('id'), { ...h.editorContext(context), create: false, bypassCache: true }); if (!document) return { ok: false, missing: true }; const definition = await studio.describe(h.opt('definition') || document.meta?.definition); return studio.documentValidator.validate(document, { definition: definition.id, mode: definition.mode, throw: false }); });
  add({ ...MUTATION_META, signature: 'editor:document:clone {id} {newId} {--title=} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Clone an authorized document into a new identity only with --apply.' }, async (context, h) => { requireApply(h, 'editor:document:clone'); studio.guard.assert('document:clone', { ...h.guardOptions(), apply: true }); const ctx = h.editorContext(context); const source = await studio.engine().get(h.arg('id'), { ...ctx, create: false, bypassCache: true }); if (!source) return { ok: false, missing: true }; const { version, createdAt, updatedAt, ...copy } = source; return studio.engine().create({ ...copy, id: h.arg('newId'), title: h.opt('title') || `${source.title} Copy`, meta: { ...(source.meta || {}), clonedFrom: source.id } }, ctx); });
  add({ ...MUTATION_META, signature: 'editor:document:repair {id} {--unknown=preserve} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Plan or explicitly apply schema-safe document repair.' }, async (context, h) => studio.repairDocument(h.arg('id'), { unknown: h.opt('unknown', 'preserve'), ...h.guardOptions(), apply: h.flag('apply'), context: h.editorContext(context) }));
  add({ ...MUTATION_META, signature: 'editor:document:archive {id} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Transition a document to archived state only with --apply.' }, async (context, h) => { requireApply(h, 'editor:document:archive'); return studio.transition(h.arg('id'), 'archived', { ...h.guardOptions(), apply: true, context: h.editorContext(context) }); });
  add({ ...ENGINE_READ_META, signature: 'editor:document:compare {id} {left} {right} {--actor=} {--tenant=} {--workspace=}', description: 'Compare two persisted editor revisions.' }, async (context, h) => studio.engine().compareRevisions(h.arg('id'), Number(h.arg('left')), Number(h.arg('right')), h.editorContext(context)));
  add({ ...ENGINE_READ_META, signature: 'editor:document:operations {id} {--after=0} {--limit=100} {--actor=} {--tenant=} {--workspace=}', description: 'List bounded operations after a document version.' }, async (context, h) => ({ ok: true, operations: await studio.engine().operationsSince(h.arg('id'), h.integer('after', 0, 0), { ...h.editorContext(context), limit: h.integer('limit', 100, 1, 10_000) }) }));
  add({ ...ENGINE_READ_META, signature: 'editor:document:revisions {id} {--limit=100} {--actor=} {--tenant=} {--workspace=}', description: 'List bounded document revision history.' }, async (context, h) => ({ ok: true, revisions: await studio.engine().revisions(h.arg('id'), { ...h.editorContext(context), limit: h.integer('limit', 100, 1, 10_000) }) }));

  // Immutable publications.
  add({ ...MUTATION_META, signature: 'editor:publish {id} {--definition=} {--variables=} {--variables-file=} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Create an immutable workflow-gated publication snapshot.' }, async (context, h) => { requireApply(h, 'editor:publish'); return (await studio.publish(h.arg('id'), { ...h.guardOptions(), apply: true, definition: h.opt('definition'), variables: await h.variables(), context: h.editorContext(context) })).toJSON?.() || {}; });
  add({ ...MUTATION_META, signature: 'editor:unpublish {publicationId} {--reason=} {--actor=} {--tenant=} {--apply}', description: 'Mark a publication unpublished only with --apply.' }, async (_context, h) => { requireApply(h, 'editor:unpublish'); return (await studio.unpublish(h.arg('publicationId'), { ...h.guardOptions(), apply: true, tenantId: h.opt('tenant') })).toJSON?.() || {}; });
  add({ ...READ_META, signature: 'editor:publications {documentId?} {--definition=} {--status=} {--tenant=} {--limit=100}', description: 'List immutable publication snapshots.' }, async (_context, h) => ({ ok: true, publications: (await studio.publicationsList({ documentId: h.arg('documentId'), definitionId: h.opt('definition'), status: h.opt('status'), tenantId: h.opt('tenant'), limit: h.integer('limit', 100, 1, 10_000) })).map((item) => item.toJSON?.() || item) }));
  add({ ...READ_META, signature: 'editor:publication:show {id} {--tenant=}', description: 'Show one immutable publication snapshot.' }, async (_context, h) => { const value = await studio.publication(h.arg('id'), { tenantId: h.opt('tenant') }); return { ok: !!value, publication: value?.toJSON?.() || value }; });
  add({ ...READ_META, signature: 'editor:publication:verify {id} {--tenant=}', description: 'Verify publication snapshot integrity.' }, async (_context, h) => studio.verifyPublication(h.arg('id'), { tenantId: h.opt('tenant') }));
  add({ ...MUTATION_META, signature: 'editor:publication:rollback {id} {--reason=} {--actor=} {--tenant=} {--apply}', description: 'Restore a prior publication as active only with --apply.' }, async (_context, h) => { requireApply(h, 'editor:publication:rollback'); return (await studio.rollbackPublication(h.arg('id'), { ...h.guardOptions(), apply: true, tenantId: h.opt('tenant') })).toJSON?.() || {}; });
  add({ ...READ_META, signature: 'editor:publication:render {id} {--format=html} {--tenant=}', description: 'Return one safe publication output format.' }, async (_context, h) => { const value = await studio.publication(h.arg('id'), { tenantId: h.opt('tenant') }); const format = h.opt('format', 'html'); return { ok: !!value, id: h.arg('id'), format, content: value?.formats?.[format] ?? null }; });
  add({ ...READ_META, signature: 'editor:publication:integrity {--limit=1000}', description: 'Scan publication integrity without mutation.' }, async (_context, h) => studio.integrity.scanPublications({ limit: h.integer('limit', 1000, 1, 10000) }));

  // Persistent comments and review.
  add({ ...READ_META, signature: 'editor:comments {documentId} {--state=} {--tenant=} {--limit=100}', description: 'List persistent editor comment threads.' }, async (_context, h) => ({ ok: true, comments: (await studio.comments.list(h.arg('documentId'), { state: h.opt('state'), tenantId: h.opt('tenant'), limit: h.integer('limit', 100, 1, 10_000) })).map((item) => item.toJSON?.() || item) }));
  add({ ...READ_META, signature: 'editor:comment:show {id} {--tenant=}', description: 'Show one persistent comment thread.' }, async (_context, h) => { const value = await studio.comments.find(h.arg('id'), { tenantId: h.opt('tenant') }); return { ok: !!value, comment: value?.toJSON?.() || value }; });
  add({ ...MUTATION_META, signature: 'editor:comment:create {documentId} {body} {--block=} {--from=} {--to=} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Create a persistent anchored comment thread only with --apply.' }, async (context, h) => { requireApply(h, 'editor:comment:create'); studio.guard.assert('comment:create', { ...h.guardOptions(), apply: true }); const ctx = h.editorContext(context); return (await studio.createComment({ documentId: h.arg('documentId'), body: h.arg('body'), anchor: { type: h.opt('block') ? (h.opt('from') != null ? 'range' : 'block') : 'document', blockId: h.opt('block') || null, from: h.opt('from') == null ? null : Number(h.opt('from')), to: h.opt('to') == null ? null : Number(h.opt('to')) } }, { ...ctx, apply: true })).toJSON?.() || {}; });
  add({ ...MUTATION_META, signature: 'editor:comment:reply {id} {body} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Reply to a persistent comment thread only with --apply.' }, async (context, h) => { requireApply(h, 'editor:comment:reply'); studio.guard.assert('comment:reply', { ...h.guardOptions(), apply: true }); return (await studio.replyComment(h.arg('id'), h.arg('body'), { ...h.editorContext(context), apply: true })).toJSON?.() || {}; });
  add({ ...MUTATION_META, signature: 'editor:comment:resolve {id} {--actor=} {--tenant=} {--reason=} {--apply}', description: 'Resolve a comment thread only with --apply.' }, async (context, h) => { requireApply(h, 'editor:comment:resolve'); return (await studio.resolveComment(h.arg('id'), { ...h.editorContext(context), ...h.guardOptions(), apply: true })).toJSON?.() || {}; });
  add({ ...MUTATION_META, signature: 'editor:comment:reopen {id} {--actor=} {--tenant=} {--reason=} {--apply}', description: 'Reopen a comment thread only with --apply.' }, async (context, h) => { requireApply(h, 'editor:comment:reopen'); return (await studio.reopenComment(h.arg('id'), { ...h.editorContext(context), ...h.guardOptions(), apply: true })).toJSON?.() || {}; });
  add({ ...READ_META, signature: 'editor:mentions {documentId} {--tenant=}', description: 'List mention identities referenced by document comments.' }, async (_context, h) => { const comments = await studio.comments.list(h.arg('documentId'), { tenantId: h.opt('tenant'), limit: 10_000 }); const mentions = new Set(); for (const thread of comments) for (const message of thread.messages || []) for (const mention of message.mentions || []) mentions.add(mention); return { ok: true, documentId: h.arg('documentId'), mentions: [...mentions].sort() }; });

  // Workflow and collaboration.
  add({ ...ENGINE_READ_META, signature: 'editor:workflow:show {id} {--definition=} {--actor=} {--tenant=} {--workspace=}', description: 'Show the current workflow state and allowed transitions.' }, async (context, h) => studio.workflow(h.arg('id'), { definition: h.opt('definition'), context: h.editorContext(context) }));
  add({ ...MUTATION_META, signature: 'editor:workflow:transition {id} {state} {--definition=} {--actor=} {--tenant=} {--workspace=} {--reason=} {--apply}', description: 'Perform an authorized versioned workflow transition only with --apply.' }, async (context, h) => { requireApply(h, 'editor:workflow:transition'); return studio.transition(h.arg('id'), h.arg('state'), { ...h.guardOptions(), apply: true, definition: h.opt('definition'), context: h.editorContext(context) }); });
  add({ ...ENGINE_READ_META, signature: 'editor:workflow:history {id} {--limit=100} {--actor=} {--tenant=} {--workspace=}', description: 'Inspect workflow-related document operations and revisions.' }, async (context, h) => { const ctx = h.editorContext(context); const [operations, revisions] = await Promise.all([studio.engine().history(h.arg('id'), { ...ctx, limit: h.integer('limit', 100, 1, 10000) }), studio.engine().revisions(h.arg('id'), { ...ctx, limit: h.integer('limit', 100, 1, 10000) })]); return { ok: true, documentId: h.arg('id'), operations, revisions }; });
  add({ ...READ_META, signature: 'editor:realtime:doctor', description: 'Inspect Editor realtime attachment, limits, and room policy.' }, async () => ({ ok: true, realtime: studio.sessions.inspect() }));
  add({ ...READ_META, signature: 'editor:realtime:rooms', description: 'List bounded Editor realtime room state.' }, async () => ({ ok: true, rooms: studio.presence.snapshot() }));
  add({ ...READ_META, signature: 'editor:realtime:connections', description: 'Inspect Editor realtime connection registry state.' }, async () => ({ ok: true, realtime: studio.sessions.inspect() }));
  add({ ...READ_META, signature: 'editor:presence {documentId} {--tenant=} {--workspace=}', description: 'Inspect scoped document collaborator presence.' }, async (_context, h) => ({ ok: true, presence: studio.presence.snapshot(h.arg('documentId'), { tenantId: h.opt('tenant'), workspaceId: h.opt('workspace') }) }));
  add({ ...READ_META, signature: 'editor:collaboration:inspect {documentId} {--tenant=} {--workspace=}', description: 'Inspect one document collaboration room and protocol policy.' }, async (_context, h) => ({ ok: true, collaboration: studio.sessions.inspect(h.arg('documentId'), { context: { tenantId: h.opt('tenant'), workspaceId: h.opt('workspace') } }) }));
  add({ ...ENGINE_READ_META, signature: 'editor:collaboration:replay {documentId} {--from-version=0} {--limit=100} {--actor=} {--tenant=} {--workspace=}', description: 'Plan bounded operation replay after a known version.' }, async (context, h) => studio.replay.plan(h.arg('documentId'), h.integer('from-version', 0, 0), { limit: h.integer('limit', 100, 1, 10000), context: h.editorContext(context) }));
  add({ ...ENGINE_READ_META, signature: 'editor:conflicts {documentId} {--operation=} {--operation-file=} {--actor=} {--tenant=} {--workspace=}', description: 'Classify a potential operation conflict without applying it.' }, async (context, h) => { const document = await studio.engine().get(h.arg('documentId'), { ...h.editorContext(context), create: false, bypassCache: true }); return { ok: true, conflict: studio.conflicts.analyze({ document, operation: await h.operation() }) }; });
  add({ ...READ_META, signature: 'editor:offline:inspect {documentId} {--tenant=} {--workspace=}', description: 'Inspect server state relevant to an offline client reconnect.' }, async (_context, h) => ({ ok: true, documentId: h.arg('documentId'), definitionManifest: await definitionManifestForDocument(studio, h.arg('documentId'), { tenantId: h.opt('tenant'), workspaceId: h.opt('workspace') }), collaboration: studio.sessions.inspect(h.arg('documentId'), { context: { tenantId: h.opt('tenant'), workspaceId: h.opt('workspace') } }) }));

  // Integrity, outbox, diagnostics, and sole listener owner.
  add({ ...READ_META, signature: 'editor:integrity:publications {--limit=1000}', description: 'Verify immutable publication integrity.' }, async (_context, h) => studio.integrity.scanPublications({ limit: h.integer('limit', 1000, 1, 10000) }));
  add({ ...ENGINE_READ_META, signature: 'editor:integrity:history {documentId} {--limit=1000}', description: 'Verify the editor revision integrity chain.' }, async (_context, h) => studio.integrity.scanHistory(h.arg('documentId'), { limit: h.integer('limit', 1000, 1, 10000) }));
  add({ ...ENGINE_READ_META, signature: 'editor:repair:plan {documentId} {--unknown=preserve} {--actor=} {--tenant=} {--workspace=}', description: 'Build a non-mutating document repair plan.' }, async (context, h) => studio.repairDocument(h.arg('documentId'), { unknown: h.opt('unknown', 'preserve'), apply: false, context: h.editorContext(context) }));
  add({ ...READ_META, signature: 'editor:outbox:stats', description: 'Inspect Editor outbox and worker state without starting it.' }, async () => outboxStats(studio));
  add({ ...MUTATION_META, signature: 'editor:outbox:flush {--limit=100} {--reason=} {--apply}', description: 'Run one bounded Editor outbox worker slice only with --apply.', processMode: 'finite', allowBackgroundStart: true, allowBackgroundAutoStart: false }, async (context, h) => { requireApply(h, 'editor:outbox:flush'); studio.guard.assert('outbox:flush', { ...h.guardOptions(), apply: true }); return runOutboxSlice(studio, { limit: h.integer('limit', 100, 1, 10000), signal: context.signal }); });
  add({ ...READ_META, signature: 'editor:outbox:work', description: 'Run the dedicated Editor outbox worker until signaled.', processMode: 'long-running', allowBackgroundStart: true, allowBackgroundAutoStart: true, remoteAllowed: false }, async (context) => runOutboxWorker(studio, context.signal));
  add({ ...READ_META, signature: 'editor:studio:doctor {--verify-manifest}', description: 'Diagnose Editor Studio definitions, stores, manifest, schema parity, and collaboration.' }, async (_context, h) => { const initialized = await studio.initialize({ verifyManifest: h.flag('verify-manifest') }); const health = await studio.health(); return { ok: initialized.ok !== false && health.ok !== false, initialized, health, snapshot: studio.snapshot() }; });
  add({ ...READ_META, signature: 'editor:studio:health', description: 'Show Editor Studio readiness without mutation or listener startup.' }, async () => studio.health());
  add({ ...READ_META, signature: 'editor:studio:metrics', description: 'Show Editor Studio and Editor engine metrics.' }, async () => ({ ok: true, metrics: studio.metrics() }));
  add({ ...READ_META, signature: 'editor:studio {--host=127.0.0.1} {--port=0} {--token=}', description: 'Start the explicit token-protected loopback Editor Studio server.', processMode: 'long-running', allowTransportStart: true, allowTransportAutoStart: false, allowBackgroundStart: true, allowBackgroundAutoStart: false, remoteAllowed: false, sensitiveOptions: ['token'] }, async (context, h) => { const result = await studio.server.start({ host: h.opt('host', studio.config.localServer.host), port: h.integer('port', studio.config.localServer.port, 0, 65535), token: h.opt('token') || undefined }); if (!context.io?.isMachine?.()) context.io?.info?.(`Editor Studio: ${result.url}`); await waitForAbort(context.signal); await studio.server.close(); return { ok: true, closed: true }; });

  return Object.freeze(commands);
}

export function registerEditorStudioCommands(app, studio, options = {}) {
  const commands = options.commands || createEditorStudioCommands(studio);
  const bindings = [];
  for (const command of commands) {
    const name = String(command.signature || '').trim().split(/\s+/)[0];
    if (!name) continue;
    const key = `command.${name.replace(/:/g, '.')}`;
    if (bindInstance(app, key, command, options.collisionPolicy || 'preserve')) {
      tag(app, key, COMMAND_TAG, 'editor.command', 'editor.studio.command');
      bindings.push(key);
    }
  }
  return Object.freeze({ commands, bindings });
}

function helpers(context) {
  const input = context.input;
  const cwd = path.resolve(context.workingDirectory || process.cwd());
  const h = {
    context, cwd,
    arg: (name, fallback = undefined) => input?.argument?.(name, fallback) ?? fallback,
    opt: (name, fallback = undefined) => input?.option?.(name, fallback) ?? fallback,
    flag: (name) => { const value = input?.option?.(name, false); return parseBool(value, value === true); },
    optBool: (name, fallback) => parseBool(input?.option?.(name, fallback), fallback),
    integer: (name, fallback, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) => { const value = Number(input?.option?.(name, fallback)); return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback; },
  };
  h.jsonOption = async (name, fallback = {}) => {
    const value = h.opt(name);
    if (value == null || value === '') return fallback;
    if (typeof value === 'object') return value;
    try { return JSON.parse(String(value)); }
    catch (cause) { throw new EditorStudioConfigurationError(`--${name} must contain valid JSON.`, { code: 'EDITOR_CLI_JSON_INVALID', cause }); }
  };
  h.jsonInput = async (inlineName, fileName, fallback = {}) => {
    let output = fallback;
    const file = h.opt(fileName);
    if (file) output = await readJsonFile(path.resolve(cwd, file), fallback);
    const inline = h.opt(inlineName);
    if (inline) output = { ...(output || {}), ...await h.jsonOption(inlineName, {}) };
    return output;
  };
  h.variables = () => h.jsonInput('variables', 'variables-file', {});
  h.document = () => h.jsonInput('document', 'document-file', {});
  h.operation = () => h.jsonInput('operation', 'operation-file', {});
  h.renderOptions = async () => ({
    story: h.opt('story') || undefined,
    document: await h.document(),
    variables: await h.variables(),
    context: h.editorContext(context),
    formats: input?.optionArray?.('format') || (h.opt('format') ? [h.opt('format')] : undefined),
  });
  h.editorContext = (ctx) => ({
    actorId: h.opt('actor') || ctx.actor?.id || ctx.actorId || process.env.EDITOR_CLI_ACTOR_ID || null,
    tenantId: h.opt('tenant') || ctx.tenant || null,
    workspaceId: h.opt('workspace') || null,
    correlationId: ctx.correlationId || null,
    requestId: ctx.runId || null,
    roles: h.opt('roles') ? String(h.opt('roles')).split(',').map((value) => value.trim()).filter(Boolean) : [],
    signal: ctx.signal,
    transport: 'console',
  });
  h.guardOptions = () => ({ reason: h.opt('reason'), definition: h.opt('definition'), live: h.flag('live'), apply: h.flag('apply') });
  return h;
}

function generationOptions(h, extra = {}) { return { dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force'), ...extra }; }
async function across(studio, h, callback) { const requested = h.arg('definition'); if (requested && !h.flag('all')) return callback(requested); const results = []; for (const entry of await studio.list()) { try { results.push({ definition: entry.id, result: await callback(entry.id) }); } catch (error) { results.push({ definition: entry.id, result: { ok: false, error: safeError(error) } }); } } return { ok: results.every((entry) => entry.result?.ok !== false), count: results.length, results }; }
async function snapshotAcross(studio, h) { const requested = h.arg('definition'); const names = requested && !h.flag('all') ? [requested] : (await studio.list()).map((entry) => entry.id); const stories = h.arg('story') ? [h.arg('story')] : null; const results = []; for (const name of names) { const available = stories || (await studio.stories.list(name)).map((entry) => entry.name); for (const story of (available.length ? available : ['default'])) { try { results.push(await studio.snapshotStory(name, story, { update: h.flag('update') })); } catch (error) { results.push({ ok: false, definition: name, story, error: safeError(error) }); } } } return { ok: results.every((item) => item.ok), count: results.length, results }; }
function requireApply(h, command) { if (h.flag('apply')) return; throw new EditorMutationDeniedError(`${command} requires explicit --apply authorization.`, { code: 'EDITOR_APPLY_FLAG_REQUIRED' }); }
function report(context, result, fallback) { if (context.io?.isMachine?.()) return; if (result?.ok === false) context.io?.warning?.(result.message || `${fallback} completed with issues.`); else context.io?.success?.(result?.message || fallback || 'Editor Studio command completed.'); }
function bindInstance(app, key, value, policy = 'preserve') { if (isBound(app, key)) { if (policy === 'preserve') return false; if (policy !== 'replace') throw new EditorStudioConfigurationError(`Application binding [${key}] already exists.`, { code: 'EDITOR_STUDIO_COMMAND_COLLISION' }); try { app?.container?.forget?.(key); } catch {} } if (typeof app?.instance === 'function') app.instance(key, value); else if (typeof app?.container?.instance === 'function') app.container.instance(key, value); else if (typeof app?.singleton === 'function') app.singleton(key, () => value); else if (typeof app?.bind === 'function') app.bind(key, () => value, { singleton: true }); else throw new TypeError(`Application cannot bind Editor Studio command [${key}].`); return true; }
function isBound(app, key) { try { return typeof app?.bound === 'function' ? app.bound(key) : !!app?.container?.has?.(key); } catch { return false; } }
function tag(app, key, ...values) { try { if (typeof app?.tag === 'function') return app.tag(key, ...values); if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...values); } catch {} }
function safeResolveStudio(studio, key) { try { return studio.app?.resolve?.(key) || studio.app?.container?.resolve?.(key) || null; } catch { return null; } }
function documentSummary(document) { if (!document) return null; return { id: document.id, title: document.title, status: document.status, version: document.version, schemaVersion: document.schemaVersion, definition: document.meta?.definition || null, tenantId: document.tenantId || null, workspaceId: document.workspaceId || null, blocks: document.blocks?.length || 0, updatedAt: document.updatedAt }; }
async function listDocuments(studio, h, context) { const repository = safeResolveStudio(studio, 'editor.repository') || studio.engine()?.repository; const records = await repository?.list?.({ tenantId: h.opt('tenant'), workspaceId: h.opt('workspace'), status: h.opt('status'), limit: h.integer('limit', 100, 1, 10000), context: h.editorContext(context) }) || []; return { ok: true, count: records.length, documents: records.map(documentSummary) }; }
async function definitionManifestForDocument(studio, id, scope) { try { const document = await studio.engine().repository.find(id, scope); return document?.meta?.definition ? studio.compile(document.meta.definition, { throw: false }) : null; } catch { return null; } }
function outboxStats(studio) { const outbox = safeResolveStudio(studio, 'editor.outbox'); const worker = safeResolveStudio(studio, 'editor.outbox.worker'); return { ok: true, outbox: outbox?.snapshot?.() || outbox?.health?.() || null, worker: worker?.snapshot?.() || { running: !!worker?.running } }; }
async function runOutboxSlice(studio, options = {}) { const worker = safeResolveStudio(studio, 'editor.outbox.worker'); if (!worker) throw new EditorStudioConfigurationError('Editor outbox worker is unavailable.', { code: 'EDITOR_OUTBOX_WORKER_UNAVAILABLE' }); if (typeof worker.runOnce === 'function') return worker.runOnce(options); if (typeof worker.flush === 'function') return worker.flush(options); await worker.start?.(); await new Promise((resolve) => setTimeout(resolve, 50)); await worker.close?.(); return { ok: true, processed: null }; }
async function runOutboxWorker(studio, signal) { const worker = safeResolveStudio(studio, 'editor.outbox.worker'); if (!worker) throw new EditorStudioConfigurationError('Editor outbox worker is unavailable.', { code: 'EDITOR_OUTBOX_WORKER_UNAVAILABLE' }); await worker.start?.(); await waitForAbort(signal); await worker.close?.(); return { ok: true, closed: true }; }
async function waitForAbort(signal) { if (!signal) return new Promise(() => {}); if (signal.aborted) return; await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); }

export default createEditorStudioCommands;
