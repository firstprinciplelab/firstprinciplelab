'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { StorageMutationDeniedError, StorageStudioConfigurationError, StorageStudioUnsupportedError } from '../errors/StorageStudioError.js';
import { parseBool, parseDuration, readJsonFile, safeError, streamToBuffer } from '../support/index.js';

export const PROVIDER_OWNER = 'provider:rnfs';
export const COMMAND_TAG = 'console.command';

const GENERATOR_META = Object.freeze({ boot: 'none', requires: [], optional: ['console.generation'], remoteAllowed: false, tags: ['storage', 'storage.studio', 'generator'] });
const READ_META = Object.freeze({ boot: 'application', requires: ['storage.studio'], optional: ['logger', 'events', 'view'], tags: ['storage', 'storage.studio', 'read'] });
const RENDER_META = Object.freeze({ ...READ_META, requires: ['storage.studio', 'view'], tags: ['storage', 'storage.studio', 'rendering'] });
const RNFS_READ_META = Object.freeze({ ...READ_META, requires: ['storage.studio', 'storage.manager'], tags: ['storage', 'rnfs', 'read'] });
const MUTATION_META = Object.freeze({ boot: 'application', requires: ['storage.studio', 'storage.manager'], optional: ['logger', 'events', 'audit', 'cache'], destructive: true, remoteAllowed: false, lock: Object.freeze({ ttl: '2m', wait: '5s' }), sensitiveOptions: ['metadata', 'data', 'data-file', 'reason'], tags: ['storage', 'storage.studio', 'mutation'] });
const BACKGROUND_META = Object.freeze({ ...READ_META, processMode: 'long-running', allowBackgroundStart: true, allowBackgroundAutoStart: false, remoteAllowed: false, tags: ['storage', 'storage.studio', 'worker'] });

export class StorageStudioCommand {
  constructor(studio, definition = {}) {
    if (!studio) throw new TypeError('Storage Studio command requires a StorageStudioManager.');
    this.studio = studio;
    Object.assign(this, {
      signature: '', description: '', boot: 'application', requires: ['storage.studio'], optional: ['logger', 'events', 'view'], invocation: 'context', processMode: 'finite', allowTransportStart: false, allowTransportAutoStart: false, allowBackgroundStart: false, allowBackgroundAutoStart: false, owner: PROVIDER_OWNER, source: 'rawnode-fs/studio', outputFormats: ['ansi', 'plain', 'json'], remoteAllowed: true, tags: ['storage', 'storage.studio'], examples: [], sensitiveOptions: [], destructive: false, timeoutMs: 0, ...definition,
    });
  }
  async handle(context) { context.throwIfAborted?.(); const result = await this.execute(context); report(context, result, this.description); return result; }
  async execute() { throw new Error(`${this.constructor.name}.execute() is not implemented.`); }
}
export class OperationCommand extends StorageStudioCommand { constructor(studio, definition, operation) { super(studio, definition); this.operation = operation; } async execute(context) { return this.operation.call(this, context, helpers(context)); } }
function define(studio, definition, operation) { return new OperationCommand(studio, definition, operation); }

export function createStorageStudioCommands(studio) {
  const commands = [];
  const add = (definition, operation) => commands.push(define(studio, definition, operation));

  // Transactional generators.
  add({ ...GENERATOR_META, signature: 'make:storage-asset {name} {--type=file} {--disk=} {--visibility=} {--policy} {--pipeline} {--listener} {--view} {--story} {--test} {--all} {--dry-run} {--diff} {--force}', description: 'Generate a Storage Studio asset definition and optional complete feature.' }, async (_c, h) => studio.generator.makeAsset(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:storage-collection {name} {--assets=} {--disk=} {--visibility=} {--dry-run} {--diff} {--force}', description: 'Generate a named storage asset collection.' }, async (_c, h) => studio.generator.makeCollection(h.arg('name'), { ...generationOptions(h), assets: h.opt('assets') }));
  add({ ...GENERATOR_META, signature: 'make:storage-driver {name} {--capabilities=read,write,stat,list} {--dry-run} {--diff} {--force}', description: 'Generate a custom RNFS driver contract and safe stub.' }, async (_c, h) => studio.generator.makeDriver(h.arg('name'), { ...generationOptions(h), capabilities: h.opt('capabilities') }));
  add({ ...GENERATOR_META, signature: 'make:storage-policy {name} {--type=file} {--disk=} {--visibility=} {--dry-run} {--diff} {--force}', description: 'Generate an application storage policy.' }, async (_c, h) => studio.generator.makePolicy(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:storage-pipeline {name} {--type=file} {--dry-run} {--diff} {--force}', description: 'Generate a storage admission or processing pipeline.' }, async (_c, h) => studio.generator.makePipeline(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:storage-view {name} {--format=asset} {--dry-run} {--diff} {--force}', description: 'Generate an RNV or Markdown Storage Studio view.' }, async (_c, h) => studio.generator.makeView(h.arg('name'), { ...generationOptions(h), format: h.opt('format', 'asset') }));
  add({ ...GENERATOR_META, signature: 'make:storage-layout {name=asset} {--dry-run} {--diff} {--force}', description: 'Generate a reusable Storage Studio RNV layout.' }, async (_c, h) => studio.generator.makeLayout(h.arg('name', 'asset'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:storage-component {name} {--dry-run} {--diff} {--force}', description: 'Generate a reusable Storage Studio RNV component.' }, async (_c, h) => studio.generator.makeComponent(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:storage-story {definition} {story=default} {--type=file} {--dry-run} {--diff} {--force}', description: 'Generate a deterministic Storage Studio story.' }, async (_c, h) => studio.generator.makeStory(h.arg('definition'), h.arg('story', 'default'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:storage-controller {name} {--dry-run} {--diff} {--force}', description: 'Generate an application storage controller.' }, async (_c, h) => studio.generator.makeController(h.arg('name'), generationOptions(h)));
  add({ ...GENERATOR_META, signature: 'make:storage-listener {name} {--event=storage:asset:admitted} {--dry-run} {--diff} {--force}', description: 'Generate a storage-domain event listener.' }, async (_c, h) => studio.generator.makeListener(h.arg('name'), { ...generationOptions(h), event: h.opt('event', 'storage:asset:admitted') }));

  // Registry, contracts, rendering, previews, manifests, and stories.
  add({ ...READ_META, signature: 'storage:assets {--refresh}', description: 'List discovered application storage asset definitions.' }, async (_c, h) => ({ ok: true, assets: await studio.listAssets({ refresh: h.flag('refresh') }) }));
  add({ ...READ_META, signature: 'storage:asset:show {definition} {--data=} {--data-file=}', description: 'Inspect one resolved storage asset definition.' }, async (_c, h) => { const asset = await studio.resolve(h.arg('definition'), await h.data()); return { ok: true, asset: asset.describe?.() || asset }; });
  add({ ...READ_META, signature: 'storage:variables {definition}', description: 'Inspect an asset variable contract.' }, async (_c, h) => studio.variables(h.arg('definition'), { data: await h.data() }));
  add({ ...READ_META, signature: 'storage:collections {--refresh}', description: 'List Storage Studio collection definitions.' }, async (_c, h) => ({ ok: true, collections: await studio.listCollections({ refresh: h.flag('refresh') }) }));
  add({ ...READ_META, signature: 'storage:stories {definition?}', description: 'List deterministic Storage Studio stories.' }, async (_c, h) => ({ ok: true, stories: await studio.listStories(h.arg('definition')) }));
  add({ ...READ_META, signature: 'storage:validate {definition?} {--all} {--data=} {--data-file=} {--strict}', description: 'Validate one or all storage asset definitions and contracts.' }, async (_c, h) => h.flag('all') || !h.arg('definition') ? studio.validateAll({ throw: false, strict: h.flag('strict') }) : studio.validate(h.arg('definition'), { data: await h.data(), throw: false, strict: h.flag('strict') }));
  add({ ...READ_META, signature: 'storage:manifest {--refresh} {--no-stories}', description: 'Build the content-addressed Storage Studio manifest.' }, async (_c, h) => studio.buildManifest({ refresh: h.flag('refresh'), includeStories: !h.flag('no-stories') }));
  add({ ...READ_META, signature: 'storage:manifest:verify {--required}', description: 'Verify Storage Studio sources against the content-addressed manifest.' }, async (_c, h) => studio.verifyManifest({ required: h.flag('required') }));
  add({ ...READ_META, signature: 'storage:optimize {--refresh} {--no-validate}', description: 'Build the Storage Studio manifest and validate all definitions.' }, async (_c, h) => studio.optimize({ refresh: h.flag('refresh'), validate: !h.flag('no-validate') }));
  add({ ...RENDER_META, signature: 'storage:render {definition} {--view=} {--story=} {--data=} {--data-file=}', description: 'Render a storage asset view without mutating storage.' }, async (_c, h) => { const options = await h.renderOptions(); const asset = await studio.resolve(h.arg('definition'), options.data); const described = asset.describe?.() || asset; return (await studio.renderer.render(h.opt('view') || described.view || 'storage::assets.show', { ...described, metadata: described.metadata }, { data: options.data })).toJSON(); });
  add({ ...RENDER_META, signature: 'storage:report {view=reports.storage-usage} {--data=} {--data-file=}', description: 'Render a Storage Studio Markdown report.' }, async (_c, h) => (await studio.renderer.markdown(h.arg('view', 'reports.storage-usage'), await h.data())).toJSON());
  add({ ...RENDER_META, signature: 'storage:preview {definition} {--story=default} {--filename=} {--content-type=} {--data=} {--data-file=} {--no-write}', description: 'Create a bounded, provider-free Storage Studio preview.' }, async (_c, h) => studio.previewAsset(h.arg('definition'), await h.data(), { story: h.opt('story', 'default'), filename: h.opt('filename'), contentType: h.opt('content-type'), write: !h.flag('no-write') }));
  add({ ...READ_META, signature: 'storage:scenario {definition} {story=default}', description: 'Run a deterministic Storage Studio scenario.' }, async (_c, h) => studio.scenario(h.arg('definition'), h.arg('story', 'default')));
  add({ ...READ_META, signature: 'storage:snapshots {definition?} {--update}', description: 'Compare or update deterministic Storage Studio snapshots.' }, async (_c, h) => snapshotDefinitions(studio, h.arg('definition'), h.flag('update')));

  // RNFS runtime and read-only object operations.
  add({ ...RNFS_READ_META, signature: 'storage:studio:doctor {--probe}', description: 'Inspect Storage Studio and optionally deep-probe RNFS.' }, async (_c, h) => studio.doctor({ probe: h.flag('probe') }));
  add({ ...RNFS_READ_META, signature: 'storage:health {--deep}', description: 'Show RNFS and Storage Studio health.' }, async (_c, h) => ({ ok: true, studio: await studio.health(), rnfs: await studio.operations.health({ deep: h.flag('deep') }) }));
  add({ ...RNFS_READ_META, signature: 'storage:metrics {--prometheus}', description: 'Show RNFS and Storage Studio metrics.' }, async (_c, h) => ({ ok: true, studio: studio.metrics(), rnfs: await studio.operations.metrics({ prometheus: h.flag('prometheus') }) }));
  add({ ...RNFS_READ_META, signature: 'storage:mounts', description: 'List configured RNFS mounts and capability summaries.' }, async () => ({ ok: true, mounts: studio.operations.mounts() }));
  add({ ...RNFS_READ_META, signature: 'storage:drivers', description: 'List active storage drivers and capabilities.' }, async () => ({ ok: true, drivers: studio.operations.drivers() }));
  add({ ...RNFS_READ_META, signature: 'storage:capabilities {mount?}', description: 'Inspect the RNFS capability contract for one or all mounts.' }, async (_c, h) => ({ ok: true, capabilities: studio.operations.capabilities(h.arg('mount')) }));
  add({ ...RNFS_READ_META, signature: 'storage:config', description: 'Show redacted RNFS and Storage Studio configuration.' }, async () => ({ ok: true, filesystem: studio.operations.config(), studio: studio.snapshot().config }));
  add({ ...RNFS_READ_META, signature: 'storage:list {uri?} {--disk=} {--limit=100} {--cursor=} {--recursive}', description: 'List objects on an RNFS mount with bounded pagination.' }, async (_c, h) => studio.operations.list(h.arg('uri', ''), { disk: h.opt('disk'), limit: h.integer('limit', 100, 1, 10_000), cursor: h.opt('cursor'), recursive: h.flag('recursive') }));
  add({ ...RNFS_READ_META, signature: 'storage:tree {uri?} {--disk=} {--depth=5} {--limit=2000}', description: 'Render a bounded recursive RNFS object tree.' }, async (_c, h) => studio.operations.tree(h.arg('uri', ''), { disk: h.opt('disk'), depth: h.integer('depth', 5, 0, 32), limit: h.integer('limit', 2000, 1, 20_000) }));
  add({ ...RNFS_READ_META, signature: 'storage:stat {uri} {--disk=}', description: 'Inspect one RNFS object.' }, async (_c, h) => studio.operations.stat(h.arg('uri'), { disk: h.opt('disk') }));
  add({ ...RNFS_READ_META, signature: 'storage:cat {uri} {--disk=} {--max-bytes=4MiB} {--binary}', description: 'Read a bounded text/base64 object payload.' }, async (_c, h) => studio.operations.cat(h.arg('uri'), { disk: h.opt('disk'), maxBytes: h.opt('max-bytes', '4MiB'), binary: h.flag('binary') }));
  add({ ...RNFS_READ_META, signature: 'storage:verify {uri} {--disk=} {--sha256=}', description: 'Verify RNFS object integrity.' }, async (_c, h) => studio.operations.verify(h.arg('uri'), { disk: h.opt('disk'), sha256: h.opt('sha256') }));
  add({ ...RNFS_READ_META, signature: 'storage:url {uri} {--disk=} {--ttl=15m} {--method=GET}', description: 'Create a bounded temporary URL when supported by the driver.' }, async (_c, h) => studio.operations.url(h.arg('uri'), { disk: h.opt('disk'), ttl: h.duration('ttl', 15 * 60_000), method: h.opt('method', 'GET') }));
  add({ ...RNFS_READ_META, signature: 'storage:metadata:show {uri} {--disk=}', description: 'Inspect safe object metadata.' }, async (_c, h) => studio.operations.metadata(h.arg('uri'), { disk: h.opt('disk') }));
  add({ ...RNFS_READ_META, signature: 'storage:metadata:search {--filter=} {--limit=100} {--cursor=}', description: 'Search RNFS metadata with bounded paging.' }, async (_c, h) => studio.operations.search(await h.jsonOption('filter', {}), { limit: h.integer('limit', 100, 1, 10_000), cursor: h.opt('cursor') }));
  add({ ...RNFS_READ_META, signature: 'storage:acl:show {uri} {--disk=}', description: 'Inspect object permissions without exposing credentials.' }, async (_c, h) => studio.operations.permissions(h.arg('uri'), { disk: h.opt('disk') }));

  // Explicit mutations.
  add({ ...MUTATION_META, signature: 'storage:put {source} {destination} {--disk=} {--content-type=} {--reason=} {--overwrite} {--apply}', description: 'Stream a local application file into RNFS only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:put'); return studio.operations.put(h.arg('source'), h.arg('destination'), mutationOptions(h)); });
  add({ ...MUTATION_META, signature: 'storage:copy {source} {destination} {--reason=} {--overwrite} {--apply}', description: 'Copy an RNFS object only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:copy'); return studio.operations.copy(h.arg('source'), h.arg('destination'), mutationOptions(h)); });
  add({ ...MUTATION_META, signature: 'storage:move {source} {destination} {--reason=} {--overwrite} {--apply}', description: 'Move an RNFS object only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:move'); return studio.operations.move(h.arg('source'), h.arg('destination'), mutationOptions(h)); });
  add({ ...MUTATION_META, signature: 'storage:remove {uri} {--disk=} {--reason=} {--apply}', description: 'Permanently remove an RNFS object only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:remove'); return studio.operations.remove(h.arg('uri'), mutationOptions(h)); });
  add({ ...MUTATION_META, signature: 'storage:soft-delete {uri} {--reason=} {--apply}', description: 'Move an object into the configured soft-delete namespace.' }, async (_c, h) => { requireApply(h, 'storage:soft-delete'); studio.guard.assert('soft-delete', mutationOptions(h)); return studio.softDelete.remove(h.arg('uri')); });
  add({ ...MUTATION_META, signature: 'storage:metadata:set {uri} {--data=} {--data-file=} {--revision=} {--reason=} {--apply}', description: 'Revision-aware metadata update only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:metadata:set'); return studio.operations.setMetadata(h.arg('uri'), await h.data(), { ...mutationOptions(h), metadataRevision: h.opt('revision') }); });
  add({ ...MUTATION_META, signature: 'storage:tags:add {uri} {tag+} {--reason=} {--apply}', description: 'Add metadata tags only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:tags:add'); const current = await studio.operations.metadata(h.arg('uri')); const tags = [...new Set([...(current?.tags || current?.customMeta?.tags || []), ...h.argList('tag')])]; return studio.operations.setMetadata(h.arg('uri'), { tags }, mutationOptions(h)); });
  add({ ...MUTATION_META, signature: 'storage:tags:remove {uri} {tag+} {--reason=} {--apply}', description: 'Remove metadata tags only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:tags:remove'); const current = await studio.operations.metadata(h.arg('uri')); const remove = new Set(h.argList('tag')); const tags = (current?.tags || current?.customMeta?.tags || []).filter((tag) => !remove.has(tag)); return studio.operations.setMetadata(h.arg('uri'), { tags }, mutationOptions(h)); });
  add({ ...MUTATION_META, signature: 'storage:acl:set {uri} {--data=} {--data-file=} {--reason=} {--apply}', description: 'Update object ACLs only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:acl:set'); return studio.operations.setPermissions(h.arg('uri'), await h.data(), mutationOptions(h)); });

  // Upload sessions and multipart/direct uploads.
  add({ ...RNFS_READ_META, signature: 'storage:upload:create {definition} {--filename=} {--bytes=} {--content-type=} {--sha256=} {--disk=} {--tenant=}', description: 'Create a bounded Storage Studio upload session.' }, async (_c, h) => { const definition = await studio.resolve(h.arg('definition'), { filename: h.opt('filename') }); const descriptor = definition.describe?.() || definition; return studio.sessions.create({ asset: descriptor.name, filename: h.opt('filename') || descriptor.path, expectedBytes: h.integer('bytes', 0, 0), declaredContentType: h.opt('content-type'), expectedSha256: h.opt('sha256'), disk: h.opt('disk', descriptor.disk), tenantId: h.opt('tenant') }); });
  add({ ...RNFS_READ_META, signature: 'storage:upload:show {session}', description: 'Inspect a storage upload session.' }, async (_c, h) => (await studio.sessions.get(h.arg('session'))).toJSON());
  add({ ...RNFS_READ_META, signature: 'storage:uploads {--status=} {--limit=100}', description: 'List bounded storage upload sessions.' }, async (_c, h) => ({ ok: true, sessions: (await studio.sessions.list({ status: h.opt('status'), limit: h.integer('limit', 100, 1, 10_000) })).map((item) => item.toJSON()) }));
  add({ ...RNFS_READ_META, signature: 'storage:upload:expired {--limit=1000}', description: 'List expired storage upload sessions.' }, async (_c, h) => ({ ok: true, sessions: (await studio.sessions.expired({ limit: h.integer('limit', 1000, 1, 10_000) })).map((item) => item.toJSON()) }));
  add({ ...MUTATION_META, signature: 'storage:upload:abort {session} {--reason=} {--apply}', description: 'Abort a storage upload session only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:upload:abort'); studio.guard.assert('upload:abort', mutationOptions(h)); return (await studio.sessions.abort(h.arg('session'), { reason: h.opt('reason') })).toJSON(); });
  add({ ...MUTATION_META, signature: 'storage:upload:prune {--older-than=24h} {--limit=10000} {--reason=} {--apply}', description: 'Prune terminal upload sessions only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:upload:prune'); studio.guard.assert('upload:prune', mutationOptions(h)); return studio.sessions.prune({ olderThan: h.opt('older-than', '24h'), limit: h.integer('limit', 10_000, 1, 100_000), apply: true }); });
  add({ ...RNFS_READ_META, signature: 'storage:upload:direct {definition} {--filename=} {--bytes=} {--content-type=} {--disk=} {--ttl=15m}', description: 'Create a presigned direct-upload session when supported.' }, async (_c, h) => studio.directUploads.create({ definition: h.arg('definition'), filename: h.opt('filename'), contentLength: h.integer('bytes', 0, 0), contentType: h.opt('content-type'), disk: h.opt('disk'), expiresIn: h.duration('ttl', 15 * 60_000), signal: h.context.signal }));
  add({ ...MUTATION_META, signature: 'storage:upload:direct:complete {session} {--reason=} {--apply}', description: 'Verify and admit a direct upload only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:upload:direct:complete'); studio.guard.assert('upload:complete', mutationOptions(h)); return studio.directUploads.complete(h.arg('session'), { signal: h.context.signal }); });
  add({ ...RNFS_READ_META, signature: 'storage:multipart:create {definition} {--filename=} {--bytes=} {--content-type=} {--disk=}', description: 'Create a provider-native multipart upload session.' }, async (_c, h) => studio.multipart.create({ definition: h.arg('definition'), filename: h.opt('filename'), contentLength: h.integer('bytes', 0, 0), contentType: h.opt('content-type'), disk: h.opt('disk'), signal: h.context.signal }));
  add({ ...MUTATION_META, signature: 'storage:multipart:complete {session} {--parts=} {--reason=} {--apply}', description: 'Complete and verify a multipart upload only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:multipart:complete'); studio.guard.assert('multipart:complete', mutationOptions(h)); return studio.multipart.complete(h.arg('session'), { parts: await h.jsonOption('parts', []), signal: h.context.signal }); });

  // Media, integrity, lifecycle, and reconciliation.
  add({ ...RNFS_READ_META, signature: 'storage:media:inspect {uri} {--max-bytes=256KiB}', description: 'Inspect bounded media headers without decoding or transcoding.' }, async (_c, h) => { const stream = await studio.operations.engine().read(studio.operations.uri(h.arg('uri')), {}, {}); const buffer = await streamToBuffer(stream, { maxBytes: h.opt('max-bytes', '256KiB') }); return { ok: true, uri: h.arg('uri'), media: studio.media.inspectBuffer(buffer, { filename: h.arg('uri') }) }; });
  add({ ...READ_META, signature: 'storage:variant:plan {definition} {--uri=} {--existing=}', description: 'Plan missing media variants without processing them.' }, async (_c, h) => { const asset = await studio.resolve(h.arg('definition'), await h.data()); return studio.variants.plan(asset.describe?.() || asset, { uri: h.opt('uri') }, (h.opt('existing') || '').split(',').filter(Boolean)); });
  add({ ...MUTATION_META, signature: 'storage:variant:request {definition} {--uri=} {--variant=} {--processor=} {--reason=} {--apply}', description: 'Queue a media variant request through a registered processor.' }, async (_c, h) => { requireApply(h, 'storage:variant:request'); studio.guard.assert('variant:request', mutationOptions(h)); return studio.mediaQueue.submit({ definition: h.arg('definition'), sourceUri: h.opt('uri'), variant: h.opt('variant'), processor: h.opt('processor') || h.opt('variant') }); });
  add({ ...READ_META, signature: 'storage:variant:failed {--limit=100}', description: 'List failed media variant jobs.' }, async (_c, h) => ({ ok: true, jobs: studio.mediaQueue.failures({ limit: h.integer('limit', 100, 1, 10_000) }) }));
  add({ ...RNFS_READ_META, signature: 'storage:integrity:verify {uri} {--sha256=}', description: 'Verify one object against metadata or an explicit digest.' }, async (_c, h) => studio.operations.verify(h.arg('uri'), { sha256: h.opt('sha256') }));
  add({ ...RNFS_READ_META, signature: 'storage:integrity:scan {--filter=} {--limit=1000}', description: 'Run a bounded integrity scan across metadata-selected objects.' }, async (_c, h) => studio.integrityScanner.scan({ filter: await h.jsonOption('filter', {}), limit: h.integer('limit', 1000, 1, 100_000) }));
  add({ ...RNFS_READ_META, signature: 'storage:duplicates {--filter=} {--limit=10000}', description: 'Detect duplicate content using recorded integrity hashes.' }, async (_c, h) => studio.duplicates.find({ filter: await h.jsonOption('filter', {}), limit: h.integer('limit', 10_000, 1, 100_000) }));
  add({ ...RNFS_READ_META, signature: 'storage:orphans {--mount=} {--uri=} {--limit=5000}', description: 'Find storage objects with no matching metadata record.' }, async (_c, h) => studio.orphans.scan({ mount: h.opt('mount'), uri: h.opt('uri'), maxResults: h.integer('limit', 5000, 1, 100_000) }));
  add({ ...RNFS_READ_META, signature: 'storage:retention:plan {--filter=} {--limit=1000}', description: 'Plan retention removals without deleting objects.' }, async (_c, h) => studio.retention.plan(await h.jsonOption('filter', {}), { limit: h.integer('limit', 1000, 1, 100_000) }));
  add({ ...MUTATION_META, signature: 'storage:retention:apply {--filter=} {--limit=1000} {--reason=} {--apply}', description: 'Apply a reviewed storage-retention plan only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:retention:apply'); studio.guard.assert('retention:apply', mutationOptions(h)); const plan = await studio.retention.plan(await h.jsonOption('filter', {}), { limit: h.integer('limit', 1000, 1, 100_000) }); return studio.retention.apply(plan); });
  add({ ...RNFS_READ_META, signature: 'storage:reconcile:status {--limit=1000}', description: 'Inspect RNFS partial-commit reconciliation entries.' }, async (_c, h) => ({ ok: true, entries: await studio.reconciler.status({ limit: h.integer('limit', 1000, 1, 100_000) }) }));
  add({ ...RNFS_READ_META, signature: 'storage:reconcile:plan {--limit=1000}', description: 'Build a non-mutating storage reconciliation plan.' }, async (_c, h) => studio.reconciler.plan({ limit: h.integer('limit', 1000, 1, 100_000) }));
  add({ ...MUTATION_META, signature: 'storage:reconcile:apply {--limit=1000} {--reason=} {--apply}', description: 'Resolve reviewed reconciliation records only with --apply.' }, async (_c, h) => { requireApply(h, 'storage:reconcile:apply'); studio.guard.assert('reconcile:apply', mutationOptions(h)); return studio.reconciler.apply(await studio.reconciler.plan({ limit: h.integer('limit', 1000, 1, 100_000) }), { resolution: h.opt('reason') }); });

  // Public storage links. Existing storage:link/links/unlink remain untouched.
  add({ ...READ_META, signature: 'storage:link:status {link=storage}', description: 'Inspect one configured public storage link.' }, async (_c, h) => studio.links.inspect(h.arg('link', 'storage')));
  add({ ...READ_META, signature: 'storage:link:verify {link=storage}', description: 'Verify one configured public storage link.' }, async (_c, h) => studio.links.inspect(h.arg('link', 'storage')));
  add({ ...MUTATION_META, signature: 'storage:link:remove {link=storage} {--reason=} {--apply}', description: 'Remove a configured public storage link without deleting its source.' }, async (_c, h) => { requireApply(h, 'storage:link:remove'); studio.guard.assert('link:remove', mutationOptions(h)); return studio.links.remove(h.arg('link', 'storage')); });

  // Explicit background owners.
  add({ ...BACKGROUND_META, signature: 'storage:variant:work {--poll=1000}', description: 'Run the explicit Storage Studio media-variant worker.' }, async (context, h) => studio.mediaQueue.work({ signal: context.signal, pollMs: h.integer('poll', 1000, 25, 60_000) }));
  add({ ...BACKGROUND_META, signature: 'storage:reconcile:work {--tick=30000}', description: 'Run an explicit storage reconciliation observer loop.' }, async (context, h) => workerLoop(context.signal, h.integer('tick', 30_000, 1000, 3_600_000), async () => studio.reconciler.plan({ limit: 1000 })));
  add({ ...BACKGROUND_META, signature: 'storage:watch {--tick=5000}', description: 'Watch manifests and storage health without starting a network listener.' }, async (context, h) => workerLoop(context.signal, h.integer('tick', 5000, 250, 60_000), async () => ({ manifest: await studio.verifyManifest({ required: false }), health: await studio.health() })));

  // Sole listener-owning command.
  add({ ...READ_META, signature: 'storage:studio {--host=127.0.0.1} {--port=0} {--token=}', description: 'Start the explicit token-protected local Storage Studio.', processMode: 'long-running', allowTransportStart: true, allowTransportAutoStart: false, allowBackgroundStart: true, allowBackgroundAutoStart: false, remoteAllowed: false, sensitiveOptions: ['token'] }, async (context, h) => { const result = await studio.startServer({ host: h.opt('host', '127.0.0.1'), port: h.integer('port', 0, 0, 65_535), token: h.opt('token') || undefined }); if (!context.io?.isMachine?.()) context.io?.info?.(`Storage Studio: ${result.url}`); await waitForAbort(context.signal); await studio.closeServer(); return { ok: true, closed: true }; });

  return Object.freeze(commands);
}

export function registerStorageStudioCommands(app, studio, options = {}) {
  const commands = options.commands || createStorageStudioCommands(studio);
  const bindings = [];
  for (const command of commands) {
    const name = String(command.signature || '').trim().split(/\s+/)[0];
    if (!name) continue;
    const key = `command.${name.replace(/:/g, '.')}`;
    if (bindInstance(app, key, command, options.collisionPolicy || 'preserve')) { tag(app, key, COMMAND_TAG, 'storage.command', 'storage.studio.command'); bindings.push(key); }
  }
  return Object.freeze({ commands, bindings });
}

function helpers(context) {
  const input = context.input;
  const cwd = path.resolve(context.workingDirectory || process.cwd());
  const h = {
    context, cwd,
    arg: (name, fallback = undefined) => input?.argument?.(name, fallback) ?? fallback,
    argList: (name) => { const value = input?.argument?.(name, []); return Array.isArray(value) ? value : value == null ? [] : [value]; },
    opt: (name, fallback = undefined) => input?.option?.(name, fallback) ?? fallback,
    flag: (name) => { const value = input?.option?.(name, false); return parseBool(value, value === true); },
    optBool: (name, fallback) => parseBool(input?.option?.(name, fallback), fallback),
    integer: (name, fallback, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) => { const value = Number(input?.option?.(name, fallback)); return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback; },
    duration: (name, fallback) => parseDuration(input?.option?.(name), fallback),
  };
  h.jsonOption = async (name, fallback = {}) => { const value = h.opt(name); if (value == null || value === '') return fallback; if (typeof value === 'object') return value; try { return JSON.parse(String(value)); } catch (cause) { throw new StorageStudioConfigurationError(`--${name} must contain valid JSON.`, { code: 'STORAGE_CLI_JSON_INVALID', cause }); } };
  h.data = async () => { let output = {}; const file = h.opt('data-file'); if (file) output = await readJsonFile(path.resolve(cwd, file), {}); const inline = h.opt('data'); if (inline) output = { ...output, ...await h.jsonOption('data', {}) }; return output; };
  h.renderOptions = async () => ({ story: h.opt('story'), data: await h.data(), tenantId: h.opt('tenant') || context.tenant || null, correlationId: context.correlationId || null, context: { signal: context.signal } });
  return h;
}
function generationOptions(h) { return { type: h.opt('type', 'file'), disk: h.opt('disk'), visibility: h.opt('visibility'), policy: h.flag('policy'), pipeline: h.flag('pipeline'), listener: h.flag('listener'), view: h.flag('view'), story: h.flag('story'), test: h.flag('test'), all: h.flag('all'), dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }; }
function mutationOptions(h) { return { apply: true, live: h.flag('live'), disk: h.opt('disk'), sourceDisk: h.opt('source-disk'), destinationDisk: h.opt('destination-disk'), contentType: h.opt('content-type'), reason: h.opt('reason'), overwrite: h.flag('overwrite'), signal: h.context.signal, context: { correlationId: h.context.correlationId, tenantId: h.context.tenant || null } }; }
function requireApply(h, command) { if (h.flag('apply')) return; throw new StorageMutationDeniedError(`${command} requires explicit --apply authorization.`, { code: 'STORAGE_APPLY_FLAG_REQUIRED' }); }
async function snapshotDefinitions(studio, requested, update) { const entries = requested ? [{ name: requested }] : await studio.listAssets(); const results = []; for (const entry of entries) { try { const preview = await studio.previewAsset(entry.name, {}, { story: 'default', write: false }); results.push(await studio.snapshots.compare(entry.name, preview, { update })); } catch (error) { results.push({ ok: false, definition: entry.name, error: safeError(error) }); } } return { ok: results.every((item) => item.ok), count: results.length, results }; }
async function workerLoop(signal, tickMs, operation) { const results = []; while (!signal?.aborted) { results.push(await operation()); if (results.length > 10) results.shift(); await new Promise((resolve) => { const timer = setTimeout(resolve, tickMs); timer.unref?.(); signal?.addEventListener?.('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); }); } return { ok: true, stopped: true, recent: results }; }
async function waitForAbort(signal) { if (!signal) return new Promise(() => {}); if (signal.aborted) return; await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); }
function report(context, result, fallback) { if (context.io?.isMachine?.()) return; if (result?.ok === false) context.io?.warning?.(result.message || `${fallback} completed with issues.`); else context.io?.success?.(result?.message || fallback || 'Storage Studio command completed.'); }
function bindInstance(app, key, value, policy = 'preserve') { if (isBound(app, key)) { if (policy === 'preserve') return false; if (policy !== 'replace') throw new StorageStudioConfigurationError(`Application binding [${key}] already exists.`, { code: 'STORAGE_STUDIO_COMMAND_COLLISION' }); try { app?.container?.forget?.(key); } catch {} } if (typeof app?.instance === 'function') app.instance(key, value); else if (typeof app?.container?.instance === 'function') app.container.instance(key, value); else if (typeof app?.singleton === 'function') app.singleton(key, () => value); else if (typeof app?.bind === 'function') app.bind(key, () => value, { singleton: true }); else throw new TypeError(`Application cannot bind Storage Studio command [${key}].`); return true; }
function isBound(app, key) { try { return typeof app?.bound === 'function' ? app.bound(key) : !!app?.container?.has?.(key); } catch { return false; } }
function tag(app, key, ...values) { try { if (typeof app?.tag === 'function') return app.tag(key, ...values); if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...values); } catch {} }

export default createStorageStudioCommands;
