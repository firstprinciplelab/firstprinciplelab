'use strict';

import path from 'node:path';
import { readFile } from 'node:fs/promises';

import {
  PhoneLiveDeliveryDeniedError,
  PhoneStudioConfigurationError,
} from '../errors/PhoneStudioError.js';
import {
  array,
  parseBool,
  readJsonFile,
  safeError,
} from '../support/index.js';

export const PROVIDER_OWNER = 'provider:phone';
export const COMMAND_TAG = 'console.command';

const GENERATOR_META = Object.freeze({
  boot: 'none',
  requires: [],
  optional: ['console.generation'],
  remoteAllowed: false,
  tags: ['phone', 'phone.studio', 'generator'],
});

const RENDER_META = Object.freeze({
  boot: 'application',
  requires: ['phone.studio', 'view'],
  optional: ['logger', 'events'],
  tags: ['phone', 'phone.studio', 'rendering'],
});

const READ_META = Object.freeze({
  boot: 'application',
  requires: ['phone.studio'],
  optional: ['logger', 'events', 'view'],
  tags: ['phone', 'phone.studio', 'operations'],
});

const PHONE_READ_META = Object.freeze({
  ...READ_META,
  requires: ['phone.studio', 'phone.manager'],
});

const TEST_META = Object.freeze({
  ...RENDER_META,
  optional: ['logger', 'events', 'phone.manager'],
  remoteAllowed: false,
  sensitiveOptions: ['to', 'from', 'data', 'data-file', 'idempotency-key'],
  tags: ['phone', 'phone.studio', 'testing'],
});

const MUTATION_META = Object.freeze({
  boot: 'application',
  requires: ['phone.studio', 'phone.manager'],
  optional: ['logger', 'events', 'phone.audit'],
  destructive: true,
  remoteAllowed: false,
  sensitiveOptions: ['to', 'from', 'data', 'data-file', 'idempotency-key', 'reason'],
  tags: ['phone', 'phone.studio', 'mutation'],
});

export class PhoneStudioCommand {
  constructor(studio, definition = {}) {
    if (!studio) throw new TypeError('Phone Studio command requires a PhoneStudioManager.');
    this.studio = studio;
    Object.assign(this, {
      signature: '',
      description: '',
      boot: 'application',
      requires: ['phone.studio'],
      optional: ['logger', 'events', 'view'],
      invocation: 'context',
      processMode: 'finite',
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundStart: false,
      allowBackgroundAutoStart: false,
      owner: PROVIDER_OWNER,
      source: 'rawnode-phone/studio',
      outputFormats: ['ansi', 'plain', 'json'],
      remoteAllowed: true,
      tags: ['phone', 'phone.studio'],
      examples: [],
      sensitiveOptions: [],
      destructive: false,
      timeoutMs: 0,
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

export class OperationCommand extends PhoneStudioCommand {
  constructor(studio, definition, operation) { super(studio, definition); this.operation = operation; }
  async execute(context) { return await this.operation.call(this, context, helpers(context)); }
}

function define(studio, definition, operation) { return new OperationCommand(studio, definition, operation); }

export function createPhoneStudioCommands(studio) {
  const commands = [];
  const add = (definition, operation) => commands.push(define(studio, definition, operation));

  // Generation: registration-only and transaction-safe.
  add({
    ...GENERATOR_META,
    signature: 'make:phone-message {name} {--category=transactional} {--channel=sms} {--queued} {--view} {--markdown} {--policy} {--listener} {--story} {--test} {--all} {--dry-run} {--diff} {--force}',
    description: 'Generate a Phone message definition and optional views, policy, listener, stories, and test.',
    examples: ['node raw make:phone-message OrderReadyMessage --all'],
  }, async (_context, h) => await studio.generator.makeMessage(h.arg('name'), {
    category: h.opt('category', 'transactional'), channel: h.opt('channel', 'sms'), queued: h.flag('queued'),
    view: h.flag('view'), markdown: h.flag('markdown'), policy: h.flag('policy'), listener: h.flag('listener'),
    story: h.flag('story'), test: h.flag('test'), all: h.flag('all'), dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true), force: h.flag('force'),
  }));
  add({ ...GENERATOR_META, signature: 'make:phone-view {name} {--format=sms} {--all} {--dry-run} {--diff} {--force}', description: 'Generate SMS, Markdown, or MMS-caption phone views.' },
    async (_context, h) => await studio.generator.makeView(h.arg('name'), { format: h.opt('format', 'sms'), all: h.flag('all'), dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }));
  add({ ...GENERATOR_META, signature: 'make:phone-layout {name=transactional} {--dry-run} {--diff} {--force}', description: 'Generate a reusable plain-text phone layout.' },
    async (_context, h) => await studio.generator.makeLayout(h.arg('name', 'transactional'), { dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }));
  add({ ...GENERATOR_META, signature: 'make:phone-component {name} {--dry-run} {--diff} {--force}', description: 'Generate a reusable phone text component.' },
    async (_context, h) => await studio.generator.makeComponent(h.arg('name'), { dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }));
  add({ ...GENERATOR_META, signature: 'make:phone-story {definition} {story=default} {--category=transactional} {--dry-run} {--diff} {--force}', description: 'Generate a deterministic Phone Studio story.' },
    async (_context, h) => await studio.generator.makeStory(h.arg('definition'), h.arg('story', 'default'), { category: h.opt('category', 'transactional'), dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }));
  add({ ...GENERATOR_META, signature: 'make:phone-inbound {name} {--keyword=HELP} {--dry-run} {--diff} {--force}', description: 'Generate an inbound phone keyword handler.' },
    async (_context, h) => await studio.generator.makeInbound(h.arg('name'), { keyword: h.opt('keyword', 'HELP'), dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }));
  add({ ...GENERATOR_META, signature: 'make:phone-policy {name} {--category=transactional} {--dry-run} {--diff} {--force}', description: 'Generate an application Phone message policy.' },
    async (_context, h) => await studio.generator.makePolicy(h.arg('name'), { category: h.opt('category', 'transactional'), dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }));
  add({ ...GENERATOR_META, signature: 'make:phone-listener {name} {--event=phone:requested} {--dry-run} {--diff} {--force}', description: 'Generate a phone-domain event listener.' },
    async (_context, h) => await studio.generator.makeListener(h.arg('name'), { event: h.opt('event', 'phone:requested'), dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force') }));

  // Discovery, contracts, rendering, previews, manifests, and scenarios.
  add({ ...READ_META, signature: 'phone:list {--refresh}', description: 'List discovered application phone-message definitions.' }, async (_context, h) => ({ ok: true, messages: await studio.list({ refresh: h.flag('refresh') }) }));
  add({ ...READ_META, signature: 'phone:variables {definition} {--story=default}', description: 'Inspect a phone-message variable contract.' }, async (_context, h) => await studio.variables(h.arg('definition'), await h.renderOptions()));
  add({ ...READ_META, signature: 'phone:stories {definition?}', description: 'List deterministic Phone Studio stories.' }, async (_context, h) => ({ ok: true, stories: await studio.stories(h.arg('definition')) }));
  add({ ...READ_META, signature: 'phone:manifest {--refresh} {--no-stories}', description: 'Build the content-addressed Phone Studio manifest.' }, async (_context, h) => await studio.buildManifest({ refresh: h.flag('refresh'), includeStories: !h.flag('no-stories') }));
  add({ ...READ_META, signature: 'phone:manifest:verify {--required}', description: 'Verify Phone Studio source integrity against its manifest.' }, async (_context, h) => await studio.verifyManifest({ required: h.flag('required') }));
  add({ ...READ_META, signature: 'phone:optimize {--refresh} {--no-validate}', description: 'Build the manifest and validate all phone-message definitions.' }, async (_context, h) => await studio.optimize({ refresh: h.flag('refresh'), validate: !h.flag('no-validate') }));
  add({ ...RENDER_META, signature: 'phone:validate {definition?} {--all} {--story=default} {--strict}', description: 'Validate one or all phone-message definitions and templates.' }, async (_context, h) => await across(studio, h, async (name) => studio.validateNamed(name, { ...(await h.renderOptions()), strict: h.flag('strict') })));
  add({ ...RENDER_META, signature: 'phone:lint {definition?} {--all} {--story=default} {--strict}', description: 'Lint message content, links, segment budgets, and policies.' }, async (_context, h) => await across(studio, h, async (name) => (await studio.lintNamed(name, { ...(await h.renderOptions()), strict: h.flag('strict') })).toJSON()));
  add({ ...RENDER_META, signature: 'phone:render {definition} {--story=default} {--data=} {--data-file=} {--locale=} {--tenant=} {--show-sensitive}', description: 'Render a phone message without provider delivery.' }, async (_context, h) => (await studio.renderNamed(h.arg('definition'), await h.renderOptions())).toJSON({ includeBody: true, includeSensitive: allowSensitiveOutput(h) }));
  add({ ...RENDER_META, signature: 'phone:preview {definition} {--story=default} {--data=} {--data-file=} {--output=}', description: 'Write bounded, redacted Phone Studio preview artifacts.' }, async (_context, h) => await studio.previewNamed(h.arg('definition'), { ...(await h.renderOptions()), output: h.opt('output') }));
  add({ ...RENDER_META, signature: 'phone:segments {definition} {--story=default} {--data=} {--data-file=} {--content} {--show-sensitive}', description: 'Analyze final encoding, characters, byte size, and segment boundaries.' }, async (_context, h) => { const rendered = await studio.renderNamed(h.arg('definition'), await h.renderOptions()); return { ok: true, definition: rendered.definition, analysis: rendered.analysis, text: h.flag('content') ? rendered.toJSON({ includeBody: true, includeSensitive: allowSensitiveOutput(h) }).text : undefined, hash: rendered.hash }; });
  add({ ...RENDER_META, signature: 'phone:scenario {definition} {story=default} {--strict}', description: 'Run a deterministic phone-message scenario without provider delivery.' }, async (_context, h) => await studio.runScenario(h.arg('definition'), h.arg('story', 'default'), { strict: h.flag('strict') }));
  add({ ...MUTATION_META, signature: 'phone:scenario:execute {definition} {story=default} {--to=} {--provider=} {--reason=} {--idempotency-key=} {--live}', description: 'Execute a deterministic scenario through an allowlisted live provider.' }, async (_context, h) => { requireLive(h, 'phone:scenario:execute'); return await studio.runScenario(h.arg('definition'), h.arg('story', 'default'), { execute: true, ...h.deliveryOptions(), live: true }); });
  add({ ...RENDER_META, signature: 'phone:snapshots {definition?} {--update}', description: 'Compare or update deterministic Phone Studio snapshots.' }, async (_context, h) => await studio.testSnapshots({ definitions: h.arg('definition') ? [h.arg('definition')] : null, update: h.flag('update') }));
  add({ ...READ_META, signature: 'phone:cache', description: 'Inspect Phone Studio cache and manifest state.' }, async () => ({ ok: true, manifest: await studio.manifest.read(), health: studio.health() }));
  add({ ...READ_META, signature: 'phone:clear', description: 'Clear Phone Studio discovery caches without deleting source files.' }, async () => await studio.clear());

  // Guarded outbound delivery. Real delivery always requires --live and config gates.
  add({ ...TEST_META, signature: 'phone:message:test {definition} {--to=} {--provider=fake} {--story=default} {--data=} {--data-file=} {--idempotency-key=}', description: 'Simulate a phone message using deterministic local artifacts; no provider delivery occurs.' }, async (_context, h) => await studio.testNamed(h.arg('definition'), { ...(await h.renderOptions()), ...h.deliveryOptions(), live: false }));
  add({ ...MUTATION_META, signature: 'phone:message:test-live {definition} {--to=} {--provider=} {--story=default} {--data=} {--data-file=} {--reason=cli-test} {--idempotency-key=} {--live}', description: 'Perform an explicitly allowlisted live provider test.' }, async (_context, h) => { requireLive(h, 'phone:message:test-live'); return await studio.testNamed(h.arg('definition'), { ...(await h.renderOptions()), ...h.deliveryOptions(), live: true }); });
  add({ ...MUTATION_META, signature: 'phone:message:send {definition} {--to=} {--from=} {--provider=} {--story=default} {--data=} {--data-file=} {--reason=} {--idempotency-key=} {--live}', description: 'Deliver one explicitly authorized phone message.' }, async (_context, h) => { requireLive(h, 'phone:message:send'); return await studio.deliverNamed(h.arg('definition'), { ...(await h.renderOptions()), ...h.deliveryOptions(), live: true }); });
  add({ ...MUTATION_META, signature: 'phone:message:queue {definition} {--to=} {--provider=} {--story=default} {--reason=} {--idempotency-key=} {--live}', description: 'Admit an explicitly authorized phone message to the delivery queue.' }, async (_context, h) => { requireLive(h, 'phone:message:queue'); return await studio.queueNamed(h.arg('definition'), { ...(await h.renderOptions()), ...h.deliveryOptions(), cli: true, live: true }); });
  add({ ...MUTATION_META, signature: 'phone:message:later {definition} {--to=} {--provider=} {--delay=15m} {--story=default} {--reason=} {--idempotency-key=} {--live}', description: 'Schedule an explicitly authorized phone message.' }, async (_context, h) => { requireLive(h, 'phone:message:later'); return await studio.laterNamed(h.arg('definition'), { ...(await h.renderOptions()), ...h.deliveryOptions(), delay: h.opt('delay', '15m'), cli: true, live: true }); });
  add({ ...MUTATION_META, signature: 'phone:message:send-batch {definition} {recipients} {--provider=} {--reason=} {--idempotency-prefix=} {--concurrency=4} {--live}', description: 'Stream and deliver an allowlisted JSONL recipient batch with bounded concurrency.' }, async (_context, h) => { requireLive(h, 'phone:message:send-batch'); return await studio.sendBatch(h.arg('definition'), h.arg('recipients'), { ...h.deliveryOptions(), live: true, concurrency: h.integer('concurrency', 4, 1, 64), idempotencyKeyPrefix: h.opt('idempotency-prefix') }); });

  // Operational inspection.
  add({ ...PHONE_READ_META, signature: 'phone:messages {--status=} {--limit=100}', description: 'List redacted persisted phone messages.' }, async (_context, h) => await studio.deliveryInspector.messages({ status: h.opt('status'), limit: h.integer('limit', 100, 1, 10_000) }));
  add({ ...PHONE_READ_META, signature: 'phone:message:show {id}', description: 'Show one redacted persisted phone message.' }, async (_context, h) => ({ ok: true, message: await studio.deliveryInspector.message(h.arg('id')) }));
  add({ ...PHONE_READ_META, signature: 'phone:timeline {id}', description: 'Assemble the message, receipt, queue, inbound, and audit timeline.' }, async (_context, h) => await studio.timeline.build(h.arg('id')));
  add({ ...PHONE_READ_META, signature: 'phone:receipts {--status=} {--limit=100}', description: 'List delivery-receipt state without claiming recipient read state.' }, async (_context, h) => await studio.deliveryInspector.receipts({ status: h.opt('status'), limit: h.integer('limit', 100, 1, 10_000) }));
  add({ ...PHONE_READ_META, signature: 'phone:receipt:show {id}', description: 'Show one redacted delivery receipt.' }, async (_context, h) => ({ ok: true, receipt: await studio.deliveryInspector.receipt(h.arg('id')) }));
  add({ ...MUTATION_META, signature: 'phone:receipt:reconcile {messageId} {--apply}', description: 'Plan or explicitly apply supported local delivery-receipt reconciliation.' }, async (_context, h) => await studio.deliveryInspector.reconcile(h.arg('messageId'), { apply: h.flag('apply') }));
  add({ ...PHONE_READ_META, signature: 'phone:delivery:inspect {id}', description: 'Inspect one message and its delivery timeline.' }, async (_context, h) => ({ ok: true, message: await studio.deliveryInspector.message(h.arg('id')), timeline: await studio.timeline.build(h.arg('id')) }));

  // Suppression and consent operations.
  add({ ...PHONE_READ_META, signature: 'phone:suppression:list {--limit=100}', description: 'List redacted phone suppression records.' }, async (_context, h) => await studio.suppressionOps.list({ limit: h.integer('limit', 100, 1, 10_000) }));
  add({ ...MUTATION_META, signature: 'phone:suppression:add {recipient} {--reason=manual} {--apply}', description: 'Add an explicit recipient suppression record.' }, async (_context, h) => { requireApply(h, 'phone:suppression:add'); return await studio.suppressionOps.add(h.arg('recipient'), { reason: h.opt('reason', 'manual') }); });
  add({ ...MUTATION_META, signature: 'phone:suppression:remove {recipient} {--reason=manual} {--apply}', description: 'Remove a recipient suppression record.' }, async (_context, h) => { requireApply(h, 'phone:suppression:remove'); return await studio.suppressionOps.remove(h.arg('recipient'), { reason: h.opt('reason', 'manual') }); });
  add({ ...PHONE_READ_META, signature: 'phone:suppression:check {recipient}', description: 'Check whether a recipient is suppressed.' }, async (_context, h) => await studio.suppressionOps.check(h.arg('recipient')));

  // Inbound and verification operations.
  add({ ...PHONE_READ_META, signature: 'phone:inbound:list {--limit=100}', description: 'List redacted inbound phone messages.' }, async (_context, h) => await studio.inboundOps.list({ limit: h.integer('limit', 100, 1, 10_000) }));
  add({ ...PHONE_READ_META, signature: 'phone:inbound:show {id}', description: 'Show one redacted inbound message.' }, async (_context, h) => ({ ok: true, message: await studio.inboundOps.show(h.arg('id')) }));
  add({ ...MUTATION_META, signature: 'phone:inbound:replay {id} {--apply}', description: 'Replay a stored inbound message only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:inbound:replay'); return await studio.inboundOps.replay(h.arg('id'), { apply: true }); });
  add({ ...PHONE_READ_META, signature: 'phone:keywords:list', description: 'List configured inbound keyword routes.' }, async () => ({ ok: true, keywords: studio.inboundOps.keywords() }));
  add({ ...PHONE_READ_META, signature: 'phone:keywords:test {keyword} {--data=}', description: 'Test inbound keyword routing without provider delivery.' }, async (_context, h) => await studio.inboundOps.test(h.arg('keyword'), await h.jsonOption('data', {})));
  add({ ...PHONE_READ_META, signature: 'phone:verification:status {id}', description: 'Inspect a verification lifecycle with secret values redacted.' }, async (_context, h) => ({ ok: true, verification: await studio.verificationOps.status(h.arg('id')) }));
  add({ ...MUTATION_META, signature: 'phone:verification:expire {id} {--apply}', description: 'Expire or revoke a verification record only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:verification:expire'); return await studio.verificationOps.expire(h.arg('id'), { apply: true }); });

  // Webhook tools.
  add({ ...PHONE_READ_META, signature: 'phone:webhook:verify-file {provider} {payload} {--headers=}', description: 'Verify a captured provider webhook without replaying it.' }, async (_context, h) => await verifyWebhook(studio, h.arg('provider'), h.arg('payload'), await h.jsonOption('headers', {}), h.cwd));
  add({ ...MUTATION_META, signature: 'phone:webhook:replay {eventId} {--apply}', description: 'Replay a stored phone webhook only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:webhook:replay'); return await replayWebhook(studio, h.arg('eventId')); });

  // Queue operations. Only worker commands own background behavior.
  add({ ...PHONE_READ_META, signature: 'phone:queue:stats', description: 'Inspect Phone queue state without dispatching jobs.' }, async () => ({ ok: true, stats: studio.queueOps.stats() }));
  add({ ...PHONE_READ_META, signature: 'phone:queue:list {--state=} {--limit=100}', description: 'List redacted Phone queue jobs without waking workers.' }, async (_context, h) => await studio.queueOps.list({ state: h.opt('state'), limit: h.integer('limit', 100, 1, 10_000) }));
  add({ ...PHONE_READ_META, signature: 'phone:queue:failed {--limit=100}', description: 'List failed or dead-lettered Phone jobs.' }, async (_context, h) => await studio.queueOps.failed({ limit: h.integer('limit', 100, 1, 10_000) }));
  add({ ...MUTATION_META, signature: 'phone:queue:retry {id} {--apply}', description: 'Retry one failed Phone job only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:queue:retry'); return await studio.queueOps.retry(h.arg('id'), { apply: true }); });
  add({ ...MUTATION_META, signature: 'phone:queue:retry-all {--limit=1000} {--apply}', description: 'Retry failed Phone jobs only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:queue:retry-all'); return await studio.queueOps.retryAll({ limit: h.integer('limit', 1000, 1, 10_000), apply: true }); });
  add({ ...MUTATION_META, signature: 'phone:queue:forget {id} {--apply}', description: 'Forget a Phone queue job only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:queue:forget'); return await studio.queueOps.forget(h.arg('id'), { apply: true }); });
  add({ ...MUTATION_META, signature: 'phone:queue:prune {--older-than=30d} {--apply}', description: 'Prune old Phone queue records only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:queue:prune'); return await studio.queueOps.prune({ olderThan: h.opt('older-than', '30d'), apply: true }); });
  add({ ...MUTATION_META, signature: 'phone:queue:once {--duration=250ms} {--apply}', description: 'Run a temporary Phone worker slice and then stop it.', processMode: 'finite', allowBackgroundStart: true, allowBackgroundAutoStart: true }, async (context, h) => { requireApply(h, 'phone:queue:once'); return await studio.queueOps.once({ durationMs: h.duration('duration', 250), signal: context.signal, apply: true }); });
  add({ ...MUTATION_META, signature: 'phone:queue:drain {--apply}', description: 'Drain admitted Phone jobs using explicit temporary background ownership.', processMode: 'finite', allowBackgroundStart: true, allowBackgroundAutoStart: true }, async (context, h) => { requireApply(h, 'phone:queue:drain'); return await studio.queueOps.drain({ signal: context.signal, apply: true }); });
  add({ ...PHONE_READ_META, signature: 'phone:queue:work', description: 'Run the dedicated Phone queue worker until signaled.', processMode: 'long-running', allowBackgroundStart: true, allowBackgroundAutoStart: true, remoteAllowed: false }, async (context) => await studio.queueOps.work({ signal: context.signal }));

  // Outbox operations.
  add({ ...PHONE_READ_META, signature: 'phone:outbox:stats', description: 'Inspect Phone outbox state.' }, async () => ({ ok: true, stats: studio.outboxOps.stats() }));
  add({ ...PHONE_READ_META, signature: 'phone:outbox:failed {--limit=100}', description: 'List failed Phone outbox records.' }, async (_context, h) => await studio.outboxOps.failed({ limit: h.integer('limit', 100, 1, 10_000) }));
  add({ ...MUTATION_META, signature: 'phone:outbox:flush {--apply}', description: 'Flush the Phone outbox only with --apply.' }, async (_context, h) => { requireApply(h, 'phone:outbox:flush'); return await studio.outboxOps.flush({ apply: true }); });

  // Studio diagnostics and the sole Studio listener-owning command.
  add({ ...READ_META, signature: 'phone:studio:doctor {--probe}', description: 'Inspect Phone Studio configuration and optional core health.' }, async (_context, h) => await studio.doctor({ probe: h.flag('probe') }));
  add({ ...READ_META, signature: 'phone:studio:health', description: 'Show Phone Studio readiness without provider mutation.' }, async () => studio.health());
  add({ ...READ_META, signature: 'phone:studio:metrics', description: 'Show Phone Studio rendering and orchestration metrics.' }, async () => ({ ok: true, metrics: studio.metrics() }));
  add({
    ...READ_META,
    signature: 'phone:studio {--host=127.0.0.1} {--port=0} {--token=}',
    description: 'Start the explicit loopback Phone Studio preview server.',
    processMode: 'long-running',
    allowTransportStart: true,
    allowTransportAutoStart: false,
    allowBackgroundStart: true,
    allowBackgroundAutoStart: false,
    remoteAllowed: false,
    sensitiveOptions: ['token'],
  }, async (context, h) => {
    const result = await studio.startServer({ host: h.opt('host', '127.0.0.1'), port: h.integer('port', 0, 0, 65_535), token: h.opt('token') || undefined });
    if (!context.io?.isMachine?.()) context.io?.info?.(`Phone Studio: ${result.url}`);
    await waitForAbort(context.signal);
    await studio.closeServer();
    return { ok: true, closed: true };
  });

  return Object.freeze(commands);
}

export function registerPhoneStudioCommands(app, studio, options = {}) {
  const commands = options.commands || createPhoneStudioCommands(studio);
  const bindings = [];
  for (const command of commands) {
    const name = String(command.signature || '').trim().split(/\s+/)[0];
    if (!name) continue;
    const key = `command.${name.replace(/:/g, '.')}`;
    if (bindInstance(app, key, command, options.collisionPolicy || 'preserve')) {
      tag(app, key, COMMAND_TAG, 'phone.command', 'phone.studio.command');
      bindings.push(key);
    }
  }
  return Object.freeze({ commands, bindings });
}

function helpers(context) {
  const input = context.input;
  const cwd = path.resolve(context.workingDirectory || process.cwd());
  const h = {
    context,
    cwd,
    arg: (name, fallback = undefined) => input?.argument?.(name, fallback) ?? fallback,
    opt: (name, fallback = undefined) => input?.option?.(name, fallback) ?? fallback,
    flag: (name) => { const value = input?.option?.(name, false); return parseBool(value, value === true); },
    optBool: (name, fallback) => parseBool(input?.option?.(name, fallback), fallback),
    integer: (name, fallback, minimum = Number.MIN_SAFE_INTEGER, maximum = Number.MAX_SAFE_INTEGER) => {
      const value = Number(input?.option?.(name, fallback));
      return Number.isSafeInteger(value) && value >= minimum && value <= maximum ? value : fallback;
    },
    duration: (name, fallback) => parseDurationValue(input?.option?.(name), fallback),
  };
  h.jsonOption = async (name, fallback = {}) => {
    const value = h.opt(name);
    if (value == null || value === '') return fallback;
    if (typeof value === 'object') return value;
    try { return JSON.parse(String(value)); }
    catch (cause) { throw new PhoneStudioConfigurationError(`--${name} must contain valid JSON.`, { code: 'PHONE_CLI_JSON_INVALID', cause }); }
  };
  h.data = async () => {
    let output = {};
    const file = h.opt('data-file');
    if (file) output = await readJsonFile(path.resolve(cwd, file), {});
    const inline = h.opt('data');
    if (inline) output = { ...output, ...await h.jsonOption('data', {}) };
    return output;
  };
  h.renderOptions = async () => ({
    story: h.opt('story', 'default'),
    locale: h.opt('locale') || null,
    theme: h.opt('theme') || null,
    tenant: h.opt('tenant') || context.tenant || null,
    tenantId: h.opt('tenant') || context.tenant || null,
    correlationId: context.correlationId || null,
    data: await h.data(),
  });
  h.deliveryOptions = () => ({
    to: h.opt('to'), from: h.opt('from'), provider: h.opt('provider'), reason: h.opt('reason'),
    idempotencyKey: h.opt('idempotency-key'), tenant: h.opt('tenant') || context.tenant || null,
    signal: context.signal,
  });
  return h;
}

async function across(studio, h, callback) {
  const requested = h.arg('definition');
  if (requested && !h.flag('all')) return await callback(requested);
  const results = [];
  for (const entry of await studio.list()) {
    try { results.push({ definition: entry.name, result: await callback(entry.name) }); }
    catch (error) { results.push({ definition: entry.name, result: { ok: false, error: safeError(error) } }); }
  }
  return { ok: results.every((entry) => entry.result?.ok !== false), count: results.length, results };
}

function requireLive(h, command) {
  if (h.flag('live')) return;
  throw new PhoneLiveDeliveryDeniedError(`${command} requires explicit --live authorization.`, { code: 'PHONE_LIVE_FLAG_REQUIRED' });
}
function requireApply(h, command) {
  if (h.flag('apply')) return;
  throw new PhoneLiveDeliveryDeniedError(`${command} requires explicit --apply authorization.`, { code: 'PHONE_APPLY_FLAG_REQUIRED' });
}
function parseDurationValue(value, fallback) {
  if (value == null || value === '') return fallback;
  const match = String(value).trim().match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d)?$/i);
  if (!match) return fallback;
  return Math.trunc(Number(match[1]) * ({ ms: 1, s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2]?.toLowerCase() || 'ms']));
}

async function verifyWebhook(studio, provider, payloadFile, headers, cwd) {
  const manager = studio.requirePhoneManager();
  const raw = await readFile(path.resolve(cwd, payloadFile));
  for (const target of [manager.signatureVerifier, manager.webhooks, manager]) {
    for (const method of ['verify', 'verifyWebhook', 'verifySignature']) {
      if (typeof target?.[method] === 'function') {
        return { ok: !!(await target[method](provider, raw, headers)), provider };
      }
    }
  }
  throw new PhoneStudioConfigurationError('Phone webhook verifier is unavailable.', { code: 'PHONE_WEBHOOK_VERIFIER_UNAVAILABLE' });
}
async function replayWebhook(studio, eventId) {
  const manager = studio.requirePhoneManager();
  for (const target of [manager.receipts, manager.inbound, manager.webhooks, manager]) {
    for (const method of ['replay', 'replayWebhook', 'processStored']) {
      if (typeof target?.[method] === 'function') return await target[method](eventId, { apply: true });
    }
  }
  throw new PhoneStudioConfigurationError('Phone webhook replay is unavailable.', { code: 'PHONE_WEBHOOK_REPLAY_UNAVAILABLE' });
}

function report(context, result, fallback) {
  if (context.io?.isMachine?.()) return;
  if (result?.ok === false) context.io?.warning?.(result.message || `${fallback} completed with issues.`);
  else context.io?.success?.(result?.message || fallback || 'Phone Studio command completed.');
}

function bindInstance(app, key, value, policy = 'preserve') {
  if (isBound(app, key)) {
    if (policy === 'preserve') return false;
    if (policy !== 'replace') throw new PhoneStudioConfigurationError(`Application binding [${key}] already exists.`, { code: 'PHONE_STUDIO_COMMAND_COLLISION' });
    try { app?.container?.forget?.(key); } catch {}
  }
  if (typeof app?.instance === 'function') app.instance(key, value);
  else if (typeof app?.container?.instance === 'function') app.container.instance(key, value);
  else if (typeof app?.singleton === 'function') app.singleton(key, () => value);
  else if (typeof app?.bind === 'function') app.bind(key, () => value, { singleton: true });
  else throw new TypeError(`Application cannot bind Phone Studio command [${key}].`);
  return true;
}
function isBound(app, key) { try { return typeof app?.bound === 'function' ? app.bound(key) : !!app?.container?.has?.(key); } catch { return false; } }
function tag(app, key, ...values) { try { if (typeof app?.tag === 'function') return app.tag(key, ...values); if (typeof app?.container?.tag === 'function') return app.container.tag(key, ...values); } catch {} }

function allowSensitiveOutput(helpers) {
  if (!helpers.flag('show-sensitive')) return false;
  const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  if (environment === 'production') {
    throw new PhoneLiveDeliveryDeniedError(
      'Sensitive verification content cannot be shown by Console in production.',
      { code: 'PHONE_SENSITIVE_OUTPUT_DENIED' },
    );
  }
  return true;
}

async function waitForAbort(signal) { if (!signal) return new Promise(() => {}); if (signal.aborted) return; await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })); }

export default createPhoneStudioCommands;
