'use strict';

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const {
  array,
  parseBool,
  parseDuration,
  readJsonFile,
  stableStringify,
} = require('../support');

const PROVIDER_OWNER = 'provider:mail';
const COMMAND_TAG = 'console.command';

class MailStudioCommand {
  constructor(studio, definition = {}) {
    if (!studio) throw new TypeError('Mail Studio command requires a MailStudioManager.');
    this.studio = studio;
    Object.assign(this, {
      signature: '',
      description: '',
      boot: 'application',
      requires: ['mail.studio'],
      optional: ['logger', 'events'],
      invocation: 'context',
      processMode: 'finite',
      allowTransportStart: false,
      allowTransportAutoStart: false,
      allowBackgroundStart: false,
      allowBackgroundAutoStart: false,
      owner: PROVIDER_OWNER,
      source: 'rawnode-mail/studio',
      outputFormats: ['ansi', 'plain', 'json'],
      remoteAllowed: true,
      tags: ['mail', 'mail.studio'],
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

class OperationCommand extends MailStudioCommand {
  constructor(studio, definition, operation) { super(studio, definition); this.operation = operation; }
  async execute(context) { return await this.operation.call(this, context, helpers(context)); }
}

function define(studio, definition, operation) {
  return new OperationCommand(studio, definition, operation);
}

function createMailStudioCommands(studio) {
  const commands = [];
  const add = (definition, operation) => commands.push(define(studio, definition, operation));

  // ------------------------------------------------------------------------
  // Transaction-safe generators. These are intentionally no-boot commands.
  // ------------------------------------------------------------------------
  add({
    signature: 'make:mail {name} {--type=transactional} {--view} {--markdown} {--text} {--subject} {--preheader} {--queued} {--story} {--test} {--listener} {--event=} {--layout} {--all} {--dry-run} {--diff} {--force}',
    description: 'Generate an enterprise mailable, views, story, listener, and tests.',
    boot: 'none', requires: [], optional: ['console.generation'],
    examples: ['node raw make:mail WelcomeMail --all', 'node raw make:mail VerifyEmailMail --markdown --queued'],
  }, async (_context, h) => studio.generator.makeMail(h.arg('name'), {
    type: h.opt('type', 'transactional'), view: h.flag('view'), markdown: h.flag('markdown'),
    text: h.flag('text'), subject: h.flag('subject'), preheader: h.flag('preheader'),
    queued: h.flag('queued'), story: h.flag('story'), test: h.flag('test'),
    listener: h.flag('listener'), event: h.opt('event'), layout: h.flag('layout'), all: h.flag('all'),
    dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force'),
  }));

  add({
    signature: 'make:mail-view {name} {--format=html} {--all} {--dry-run} {--diff} {--force}',
    description: 'Generate mail-specific HTML, Markdown, text, subject, or preheader views.',
    boot: 'none', requires: [], optional: ['console.generation'],
  }, async (_context, h) => studio.generator.makeView(h.arg('name'), {
    format: h.opt('format', 'html'), all: h.flag('all'), dryRun: h.flag('dry-run'),
    diff: h.optBool('diff', true), force: h.flag('force'),
  }));

  add({
    signature: 'make:mail-layout {name=transactional} {--dry-run} {--diff} {--force}',
    description: 'Generate a reusable mail layout.', boot: 'none', requires: [], optional: ['console.generation'],
  }, async (_context, h) => studio.generator.makeLayout(h.arg('name', 'transactional'), {
    dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force'),
  }));

  add({
    signature: 'make:mail-component {name} {--dry-run} {--diff} {--force}',
    description: 'Generate a reusable mail presentation component.', boot: 'none', requires: [], optional: ['console.generation'],
  }, async (_context, h) => studio.generator.makeComponent(h.arg('name'), {
    dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force'),
  }));

  add({
    signature: 'make:mail-story {mailable} {story=default} {--dry-run} {--diff} {--force}',
    description: 'Generate deterministic preview data for a mailable.', boot: 'none', requires: [], optional: ['console.generation'],
  }, async (_context, h) => studio.generator.makeStory(h.arg('mailable'), h.arg('story', 'default'), {
    dryRun: h.flag('dry-run'), diff: h.optBool('diff', true), force: h.flag('force'),
  }));

  // ------------------------------------------------------------------------
  // Catalog, rendering, stories, validation, previews, and cache operations.
  // ------------------------------------------------------------------------
  add({ signature: 'mail:list {--refresh}', description: 'List discovered application mailables.' },
    async (_context, h) => ({ ok: true, mailables: await studio.list({ refresh: h.flag('refresh') }) }));

  add({ signature: 'mail:variables {mailable} {--story=} {--locale=} {--theme=} {--tenant=}', description: 'Inspect a mailable template-variable contract.' },
    async (_context, h) => studio.variables(h.arg('mailable'), h.renderOptions()));

  add({ signature: 'mail:stories {mailable?}', description: 'List available mail preview stories.' },
    async (_context, h) => ({ ok: true, stories: await studio.stories(h.arg('mailable', null)) }));

  add({ signature: 'mail:templates:list {--refresh}', description: 'List mail template graphs for every discovered mailable.' },
    async (_context, h) => ({ ok: true, templates: await studio.templates({ refresh: h.flag('refresh') }) }));

  add({ signature: 'mail:templates:graph {mailable} {--story=} {--locale=} {--theme=} {--tenant=}', description: 'Inspect the complete view/Markdown/layout graph for a mailable.' },
    async (_context, h) => studio.templateGraph(h.arg('mailable'), h.renderOptions()));

  add({ signature: 'mail:manifest {--refresh} {--no-stories}', description: 'Build a content-addressed production mailable manifest.' },
    async (_context, h) => studio.buildManifest({ refresh: h.flag('refresh'), includeStories: !h.flag('no-stories'), write: true }));

  add({ signature: 'mail:manifest:verify {--required}', description: 'Verify the production mail manifest against current sources.' },
    async (_context, h) => studio.verifyManifest({ required: h.flag('required'), refresh: true }));

  add({ signature: 'mail:optimize {--no-validate} {--refresh}', description: 'Build the mail manifest and validate every discovered mailable.' },
    async (_context, h) => studio.optimize({ validate: !h.flag('no-validate'), refresh: h.flag('refresh') }));

  add({ signature: 'mail:compat {mailable} {--story=default} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=}', description: 'Run deterministic mail-client compatibility analysis.' },
    async (_context, h) => studio.compatibility(h.arg('mailable'), await h.renderOptionsAsync()));

  add({ signature: 'mail:test:snapshots {mailable?} {--story=*} {--update} {--refresh}', description: 'Compare deterministic mail snapshots, or update them explicitly.' },
    async (_context, h) => studio.testSnapshots({ mailables: h.arg('mailable') ? [h.arg('mailable')] : [], stories: h.list('story'), update: h.flag('update'), refresh: h.flag('refresh') }));

  add({ signature: 'mail:render {mailable} {--story=default} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--content}', description: 'Render a mailable without sending it.' },
    async (_context, h) => {
      const result = await studio.renderNamed(h.arg('mailable'), await h.renderOptionsAsync());
      return result.toJSON({ includeContent: h.flag('content'), includeRecipients: false });
    });

  add({ signature: 'mail:validate {mailable?} {--all} {--story=default} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--strict}', description: 'Validate one or every mailable and its variable contract.' },
    async (_context, h) => runAcrossMailables(studio, h, async (name) => studio.validateNamed(name, { ...(await h.renderOptionsAsync()), strict: h.flag('strict') })));

  add({ signature: 'mail:lint {mailable?} {--all} {--story=default} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--strict}', description: 'Lint rendering, compatibility, accessibility, size, and deliverability policy.' },
    async (_context, h) => runAcrossMailables(studio, h, async (name) => studio.lintNamed(name, { ...(await h.renderOptionsAsync()), strict: h.flag('strict') })));

  add({ signature: 'mail:preview {mailable} {--story=default} {--stories=} {--locales=} {--themes=} {--tenants=} {--data=} {--data-file=} {--locale=} {--theme=} {--tenant=} {--output=} {--no-lint}', description: 'Generate HTML, text, MIME, variable, envelope, and lint preview artifacts.' },
    async (_context, h) => {
      const matrix = h.opt('stories') || h.opt('locales') || h.opt('themes') || h.opt('tenants');
      const options = { ...(await h.renderOptionsAsync()), output: h.opt('output'), lint: !h.flag('no-lint') };
      if (!matrix) return studio.previewNamed(h.arg('mailable'), options);
      return studio.previewMatrix(h.arg('mailable'), {
        ...options,
        allStories: h.opt('stories') === 'all',
        stories: h.opt('stories') === 'all' ? [] : splitCsv(h.opt('stories')),
        locales: splitCsv(h.opt('locales')),
        themes: splitCsv(h.opt('themes')),
        tenants: splitCsv(h.opt('tenants')),
      });
    });

  add({ signature: 'mail:cache', description: 'Inspect Mail Studio registry and rendering caches.' },
    async () => ({ ok: true, registry: studio.registry.snapshot?.() || { count: studio.registry.entries.size }, stories: { size: studio.storyLoader.cache.size }, view: studio.view?.cacheManager?.snapshot?.() || null }));

  add({ signature: 'mail:clear', description: 'Clear Mail Studio, story, and RawView mail caches.' }, async () => studio.clear());

  // ------------------------------------------------------------------------
  // Delivery commands. Every recipient must pass explicit CLI allowlists.
  // ------------------------------------------------------------------------
  const deliveryOptions = '{--story=default} {--data=} {--data-file=} {--to=*} {--cc=*} {--bcc=*} {--from=} {--from-name=} {--reply-to=} {--subject=} {--provider=} {--idempotency-key=} {--expires-at=} {--locale=} {--theme=} {--tenant=} {--live}';

  add({
    signature: `mail:test {mailable} ${deliveryOptions}`,
    description: 'Preview a mailable by default; deliver only with --live and explicit safety configuration.',
    destructive: false, sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => studio.test(h.arg('mailable'), { ...(await h.deliveryOptionsAsync()), cli: true, test: true }));

  add({
    signature: `mail:send {mailable} ${deliveryOptions}`,
    description: 'Send one mailable through an explicitly authorized live provider.', destructive: true,
    sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => studio.send(h.arg('mailable'), { ...(await h.deliveryOptionsAsync()), cli: true }));

  add({
    signature: `mail:queue {mailable} ${deliveryOptions}`,
    description: 'Queue one authorized mailable for provider delivery.', destructive: true,
    sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => studio.queue(h.arg('mailable'), { ...(await h.deliveryOptionsAsync()), cli: true }));

  add({
    signature: `mail:later {mailable} {delay} ${deliveryOptions}`,
    description: 'Schedule one authorized mailable for later delivery.', destructive: true,
    sensitiveOptions: ['data', 'data-file'],
  }, async (_context, h) => studio.later(parseDuration(h.arg('delay'), 0), h.arg('mailable'), { ...(await h.deliveryOptionsAsync()), cli: true }));

  add({
    signature: 'mail:send-batch {mailable} {file} {--format=jsonl} {--queue} {--provider=} {--live} {--tenant=}',
    description: 'Stream a bounded JSON/JSONL recipient batch through send or queue policy.', destructive: true,
    sensitiveOptions: ['file'], timeoutMs: 0,
  }, async (_context, h) => {
    const records = await loadBatch(h.arg('file'), h.opt('format', 'jsonl'));
    return await studio.sendBatch(h.arg('mailable'), records, { queue: h.flag('queue'), provider: h.opt('provider'), live: h.flag('live'), tenant: h.opt('tenant'), cli: true });
  });

  // ------------------------------------------------------------------------
  // Runtime diagnostics and observability.
  // ------------------------------------------------------------------------
  add({ signature: 'mail:providers {--stats}', description: 'List configured mail providers and capabilities.' }, async (_context, h) => ({ ok: true, providers: await studio.providers({ stats: h.flag('stats') }) }));
  add({ signature: 'mail:doctor {--probe} {--selector=}', description: 'Audit Mail Studio configuration, provider readiness, alignment, and optional DNS.' }, async (_context, h) => studio.doctor({ probe: h.flag('probe'), selector: h.opt('selector') }));
  add({ signature: 'mail:health', description: 'Inspect Mail Studio, queue, provider, suppression, and registry health.' }, async () => studio.health());
  add({ signature: 'mail:metrics {--prometheus}', description: 'Export Mail Studio and provider metrics.' }, async (_context, h) => h.flag('prometheus') ? { ok: true, format: 'prometheus', text: studio.metrics({ prometheus: true }) } : { ok: true, metrics: studio.metrics() });
  add({ signature: 'mail:status {messageId}', description: 'Inspect delivery status by RawNode message identifier.' }, async (_context, h) => ({ ok: true, messageId: h.arg('messageId'), status: studio.statusOf(h.arg('messageId')) }));

  // ------------------------------------------------------------------------
  // Queue inspection and explicitly-owned worker commands.
  // ------------------------------------------------------------------------
  add({ signature: 'mail:queue:stats', description: 'Inspect mail queue counters and gauges.' }, async () => withQueue(studio, false, async () => ({ ok: true, stats: studio.queueOps.stats() })));
  add({ signature: 'mail:queue:list {--state=} {--tenant=} {--limit=100} {--offset=0}', description: 'List queued mail jobs without exposing message bodies.' }, async (_context, h) => withQueue(studio, false, () => studio.queueOps.list({ state: h.opt('state'), tenant: h.opt('tenant'), limit: h.number('limit', 100), offset: h.number('offset', 0) })));
  add({ signature: 'mail:queue:failed {--tenant=} {--limit=100} {--offset=0}', description: 'List dead-lettered mail jobs.' }, async (_context, h) => withQueue(studio, false, () => studio.queueOps.failed({ tenant: h.opt('tenant'), limit: h.number('limit', 100), offset: h.number('offset', 0) })));
  add({ signature: 'mail:queue:retry {id} {--run-at=}', description: 'Return one terminal mail job to the persisted queue without dispatching it in this process.', destructive: true }, async (_context, h) => withQueue(studio, false, () => studio.queueOps.retry(h.arg('id'), { runAt: h.opt('run-at') })));
  add({ signature: 'mail:queue:retry-all {--tenant=} {--limit=1000}', description: 'Return eligible dead-lettered jobs to the persisted queue without dispatching them.', destructive: true }, async (_context, h) => withQueue(studio, false, () => studio.queueOps.retryAll({ tenant: h.opt('tenant'), limit: h.number('limit', 1000) })));
  add({ signature: 'mail:queue:forget {id} {--force}', description: 'Forget one terminal mail job.', destructive: true }, async (_context, h) => withQueue(studio, false, () => studio.queueOps.forget(h.arg('id'), { force: h.flag('force') })));
  add({ signature: 'mail:queue:prune {--older-than=30d} {--state=*} {--limit=10000}', description: 'Prune old terminal mail jobs.', destructive: true }, async (_context, h) => withQueue(studio, false, () => studio.queueOps.prune({ olderThan: h.opt('older-than', '30d'), states: h.list('state'), limit: h.number('limit', 10_000) })));
  add({ signature: 'mail:queue:drain {--timeout=30s}', description: 'Resume and drain the active queue.', allowBackgroundStart: true }, async (_context, h) => withQueue(studio, true, async () => ({ ok: true, stats: await studio.queueOps.drain({ timeoutMs: parseDuration(h.opt('timeout', '30s'), 30_000) }) })));
  add({ signature: 'mail:queue:once {--timeout=30s}', description: 'Resume the queue, drain current work, and pause again.', allowBackgroundStart: true }, async (_context, h) => withQueue(studio, true, async () => ({ ok: true, stats: await studio.queueOps.once({ timeoutMs: parseDuration(h.opt('timeout', '30s'), 30_000) }) })));
  add({
    signature: 'mail:queue:work {--poll=1s}', description: 'Run the mail queue worker until interrupted.',
    processMode: 'long-running', allowBackgroundStart: true, allowBackgroundAutoStart: true,
    lock: { name: 'rawnode:mail:queue:work', ttlMs: 60_000 },
  }, async (context, h) => withQueue(studio, true, async () => ({ ok: true, stats: await studio.queueOps.work({ signal: context.signal, pollMs: parseDuration(h.opt('poll', '1s'), 1_000) }) })));

  // ------------------------------------------------------------------------
  // DNS, DKIM, suppression, webhooks, and Mail Center operations.
  // ------------------------------------------------------------------------
  add({ signature: 'mail:dns:check {domain} {--selector=rn1}', description: 'Check MX, SPF, DMARC, and DKIM DNS records.' }, async (_context, h) => studio.dns.check(h.arg('domain'), { selector: h.opt('selector', 'rn1') }));
  add({ signature: 'mail:spf:check {domain}', description: 'Check the SPF record for a domain.' }, async (_context, h) => studio.dns.spf(h.arg('domain')));
  add({ signature: 'mail:dmarc:check {domain}', description: 'Check the DMARC record for a domain.' }, async (_context, h) => studio.dns.dmarc(h.arg('domain')));
  add({ signature: 'mail:dkim:check {domain} {--selector=rn1}', description: 'Check a DKIM selector record.' }, async (_context, h) => studio.dns.dkim(h.arg('domain'), h.opt('selector', 'rn1')));
  add({ signature: 'mail:dkim:make {domain?} {--selector=rn1} {--bits=2048} {--output=} {--include-private-key}', description: 'Generate a DKIM keypair and DNS record.', sensitiveOptions: ['include-private-key'], destructive: true }, async (_context, h) => studio.dns.makeDkim({ domain: h.arg('domain'), selector: h.opt('selector', 'rn1'), bits: h.number('bits', 2048), output: h.opt('output'), includePrivateKey: h.flag('include-private-key') }));

  add({ signature: 'mail:suppression:add {email} {--reason=unsubscribed}', description: 'Add a recipient to the suppression store.', destructive: true }, async (_context, h) => ({ ok: true, record: await studio.suppressions.add(h.arg('email'), h.opt('reason', 'unsubscribed'), { source: 'console' }) }));
  add({ signature: 'mail:suppression:remove {email}', description: 'Remove a recipient from the suppression store.', destructive: true }, async (_context, h) => ({ ok: true, result: await studio.suppressions.remove(h.arg('email'), { source: 'console' }) }));
  add({ signature: 'mail:suppression:check {email}', description: 'Check whether a recipient is suppressed.' }, async (_context, h) => studio.suppressions.check(h.arg('email')));
  add({ signature: 'mail:suppression:list', description: 'List suppression records.' }, async () => ({ ok: true, records: await studio.suppressions.list() }));
  add({ signature: 'mail:suppression:import {file} {--format=jsonl} {--reason=unsubscribed}', description: 'Import suppression records from JSONL or CSV.', destructive: true }, async (_context, h) => studio.suppressions.import(path.resolve(h.context.workingDirectory, h.arg('file')), { format: h.opt('format', 'jsonl'), reason: h.opt('reason', 'unsubscribed') }));
  add({ signature: 'mail:suppression:export {file} {--format=jsonl}', description: 'Export suppression records as JSONL or CSV.' }, async (_context, h) => studio.suppressions.export(path.resolve(h.context.workingDirectory, h.arg('file')), { format: h.opt('format', 'jsonl') }));

  add({ signature: 'mail:webhook:verify {provider} {file} {--headers=} {--no-verify}', description: 'Verify and normalize a stored provider webhook payload.' }, async (_context, h) => {
    if (!studio.webhooks?.handle) return { ok: false, reason: 'webhook_pipeline_unavailable' };
    const rawBody = await readFile(path.resolve(h.context.workingDirectory, h.arg('file')));
    const headers = await h.jsonOption('headers', {});
    const previous = studio.webhooks.verify; if (h.flag('no-verify')) studio.webhooks.verify = false;
    try { return await studio.webhooks.handle(h.arg('provider'), { rawBody, headers }); }
    finally { studio.webhooks.verify = previous; }
  });
  add({ signature: 'mail:webhook:replay {provider} {file} {--headers=} {--no-verify}', description: 'Replay a stored provider webhook through the idempotent pipeline.', destructive: true }, async (context, h) => commands.find((command) => command.signature.startsWith('mail:webhook:verify ')).execute(context));

  add({ signature: 'mail:center:doctor', description: 'Inspect Mail Center mailbox, inbound, dispatch, upload, ticket, and realtime services.' }, async () => studio.centerOps.doctor());
  add({ signature: 'mail:center:stats', description: 'Inspect Mail Center operational statistics.' }, async () => studio.centerOps.stats());
  add({ signature: 'mail:center:reindex', description: 'Rebuild Mail Center search/index projections.', destructive: true }, async () => studio.centerOps.reindex());
  add({ signature: 'mail:center:prune {--older-than=90d}', description: 'Prune old Mail Center records.', destructive: true }, async (_context, h) => studio.centerOps.prune({ olderThanMs: parseDuration(h.opt('older-than', '90d'), 90 * 86_400_000) }));
  add({ signature: 'mail:center:attachments:verify', description: 'Verify Mail Center attachment storage integrity.' }, async () => studio.centerOps.verifyAttachments());
  add({ signature: 'mail:center:attachments:prune {--older-than=90d}', description: 'Prune orphaned Mail Center attachments.', destructive: true }, async (_context, h) => studio.centerOps.pruneAttachments({ olderThanMs: parseDuration(h.opt('older-than', '90d'), 90 * 86_400_000) }));
  add({ signature: 'mail:center:realtime:doctor', description: 'Inspect Mail Center realtime readiness.' }, async () => studio.centerOps.realtimeDoctor());

  // ------------------------------------------------------------------------
  // Explicit local preview server. This is the only Mail Studio command that
  // owns a network listener. It never sends mail.
  // ------------------------------------------------------------------------
  add({
    signature: 'mail:studio {--host=127.0.0.1} {--port=0} {--token=} {--without-token}',
    description: 'Start the authenticated local RawNode Mail Studio preview server.',
    processMode: 'long-running', allowTransportStart: true, allowTransportAutoStart: false,
    allowBackgroundStart: true, allowBackgroundAutoStart: false, remoteAllowed: false,
    sensitiveOptions: ['token'],
  }, async (context, h) => {
    const server = await studio.startServer({ host: h.opt('host', '127.0.0.1'), port: h.number('port', 0), token: h.opt('token'), requireToken: !h.flag('without-token') });
    const address = server.address && typeof server.address === 'object' ? { ...server.address } : server.address;
    const url = server.url({ includeToken: false });
    const accessUrl = server.url({ includeToken: true });
    if (!context.io?.isMachine?.()) context.io?.success?.(`RawNode Mail Studio listening at ${accessUrl}`);
    await waitForSignal(context.signal);
    await server.close();
    return { ok: true, stopped: true, address, url, authentication: server.requireToken ? 'token' : 'none' };
  });

  return Object.freeze(commands);
}

function registerMailStudioCommands(app, studio, options = {}) {
  const commands = options.commands || createMailStudioCommands(studio);
  const bindings = [];
  for (const command of commands) {
    const name = String(command.signature || '').trim().split(/\s+/)[0];
    if (!name) continue;
    const key = `command.${name.replace(/:/g, '.')}`;
    bindInstance(app, key, command);
    tag(app, key, COMMAND_TAG);
    bindings.push(key);
  }
  return Object.freeze({ commands, bindings });
}

function helpers(context) {
  const input = context.input;
  const h = {
    context,
    arg: (name, fallback) => input?.argument?.(name, fallback) ?? fallback,
    opt: (name, fallback) => input?.option?.(name, fallback) ?? fallback,
    flag: (name) => {
      const value = input?.option?.(name, false);
      return parseBool(value, value === true);
    },
    optBool: (name, fallback) => parseBool(input?.option?.(name, fallback), fallback),
    number: (name, fallback) => {
      const value = Number(input?.option?.(name, fallback));
      return Number.isFinite(value) ? value : fallback;
    },
    list: (name) => array(input?.option?.(name, [])).flatMap((value) => String(value).split(',')).map((value) => value.trim()).filter(Boolean),
  };
  h.jsonOption = async (name, fallback = {}) => {
    const value = h.opt(name);
    if (value == null || value === '') return fallback;
    if (typeof value === 'object') return value;
    return JSON.parse(String(value));
  };
  h.data = async () => {
    const inline = h.opt('data');
    const file = h.opt('data-file');
    let output = {};
    if (file) output = await readJsonFile(path.resolve(context.workingDirectory, file), {});
    if (inline) output = { ...output, ...JSON.parse(String(inline)) };
    return output;
  };
  h.renderOptions = () => ({ story: h.opt('story', 'default'), locale: h.opt('locale') || null, theme: h.opt('theme') || null, tenant: h.opt('tenant') || null, context: { correlationId: context.correlationId, tenant: context.tenant } });
  h.renderOptionsAsync = async () => ({ ...h.renderOptions(), data: await h.data() });
  h.deliveryOptionsAsync = async () => ({
    ...(await h.renderOptionsAsync()),
    to: h.list('to'), cc: h.list('cc'), bcc: h.list('bcc'),
    from: h.opt('from'), fromName: h.opt('from-name'), replyTo: h.opt('reply-to'),
    subject: h.opt('subject'), provider: h.opt('provider'), idempotencyKey: h.opt('idempotency-key'),
    expiresAt: h.opt('expires-at'), live: h.flag('live'),
  });
  return h;
}

async function runAcrossMailables(studio, h, callback) {
  const requested = h.arg('mailable');
  if (requested && !h.flag('all')) return await callback(requested);
  const entries = await studio.list();
  const results = [];
  for (const entry of entries) {
    try { results.push({ mailable: entry.name, result: await callback(entry.name) }); }
    catch (error) { results.push({ mailable: entry.name, result: { ok: false, error: { name: error.name, code: error.code, message: error.message } } }); }
  }
  return { ok: results.every((entry) => entry.result?.ok !== false), count: results.length, results };
}

async function loadBatch(file, format) {
  const absolute = path.resolve(file);
  if (String(format).toLowerCase() === 'json') {
    const value = await readJsonFile(absolute, []);
    if (!Array.isArray(value)) throw new TypeError('Batch JSON file must contain an array.');
    return value;
  }
  const text = await readFile(absolute, 'utf8');
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line, index) => {
    try { return JSON.parse(line); }
    catch (cause) { const error = new SyntaxError(`Invalid JSONL at line ${index + 1}.`, { cause }); error.code = 'MAIL_BATCH_JSONL_INVALID'; throw error; }
  });
}

async function withQueue(studio, active, callback) {
  await studio.ready({ mail: true, queueAutoStart: active === true });
  return await callback();
}

function splitCsv(value) {
  if (value == null || value === '') return [];
  return array(value).flatMap((item) => String(item).split(',')).map((item) => item.trim()).filter(Boolean);
}

function report(context, result, fallback) {
  if (context.io?.isMachine?.()) return;
  if (result?.ok === false) context.io?.warning?.(result.message || `${fallback} completed with issues.`);
  else context.io?.success?.(result?.message || fallback || 'Mail Studio command completed.');
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  if (typeof app?.singleton === 'function') return app.singleton(key, () => value, { replace: true });
  if (typeof app?.bind === 'function') return app.bind(key, () => value, { singleton: true, replace: true });
  throw new TypeError(`Application cannot bind Mail Studio command [${key}].`);
}

function tag(app, key, value) {
  try { if (typeof app?.tag === 'function') { app.tag(key, value); return; } } catch {}
  try { app?.container?.tag?.(key, value); } catch {}
}

function waitForSignal(signal) {
  if (!signal || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
}

module.exports = {
  PROVIDER_OWNER,
  COMMAND_TAG,
  MailStudioCommand,
  OperationCommand,
  createMailStudioCommands,
  registerMailStudioCommands,
};
