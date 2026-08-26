'use strict';

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const Mailable = require('./contracts/Mailable');
const MailableRegistry = require('./registry/MailableRegistry');
const MailStoryLoader = require('./registry/MailStoryLoader');
const MailManifestManager = require('./registry/MailManifestManager');
const MailViewRenderer = require('./rendering/MailViewRenderer');
const MailTemplateValidator = require('./validation/MailTemplateValidator');
const MailDeliverabilityValidator = require('./validation/MailDeliverabilityValidator');
const MailCompatibilityAnalyzer = require('./validation/MailCompatibilityAnalyzer');
const MailSnapshotManager = require('./validation/MailSnapshotManager');
const MailLintReport = require('./validation/MailLintReport');
const MailPreviewManager = require('./preview/MailPreviewManager');
const MailStudioServer = require('./preview/MailStudioServer');
const MailGenerator = require('./generation/MailGenerator');
const MailEventBridge = require('./events/MailEventBridge');
const MailQueueOperations = require('./operations/MailQueueOperations');
const MailDnsInspector = require('./operations/MailDnsInspector');
const MailSuppressionOperations = require('./operations/MailSuppressionOperations');
const MailCenterOperations = require('./operations/MailCenterOperations');
const { MailDeliveryDeniedError, MailableNotFoundError } = require('./errors/MailStudioError');
const {
  array,
  clone,
  csv,
  deepMerge,
  extractAddress,
  integer,
  isPlainObject,
  maskEmail,
  parseBool,
  readJsonFile,
  redact,
  stableStringify,
  validateEmail,
} = require('./support');

class MailStudioManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = path.resolve(options.root || this.app?.rootPath || this.app?.basePath || process.cwd());
    this.mailManager = options.mailManager || null;
    // View, Events, and Mail Center are resolved lazily so provider registration
    // remains side-effect free for no-boot generator commands.
    this.view = options.view || null;
    this.events = options.events || null;
    this.logger = options.logger || safeResolve(this.app, 'logger') || console;
    this.api = options.api || {};
    this.config = normalizeConfig(this.root, options.config || {});
    this.enterprise = options.enterprise || this.api.Enterprise || safeRequire('../src/submodules/enterprise') || {};
    this.registry = options.registry || new MailableRegistry({ root: this.root, directory: this.config.paths.mailables, strict: this.config.strict });
    this.storyLoader = options.storyLoader || new MailStoryLoader({ root: this.root, directory: this.config.paths.stories });
    this.eventBridge = options.eventBridge || new MailEventBridge({ events: this.events, logger: this.logger, ...this.config.events });
    this.renderer = options.renderer || new MailViewRenderer({
      root: this.root,
      view: this.view,
      events: this.events,
      logger: this.logger,
      viewsPath: this.config.paths.views,
      cachePath: this.config.paths.cache,
      namespace: this.config.rendering.namespace,
      strict: this.config.strict,
      textFallback: this.config.rendering.textFallback,
      inlineCss: this.config.rendering.inlineCss,
      maxHtmlBytes: this.config.limits.maxHtmlBytes,
      maxTextBytes: this.config.limits.maxTextBytes,
      maxRenderMs: this.config.limits.renderTimeoutMs,
      variables: { maxBytes: this.config.limits.maxVariableBytes },
      defaults: this.config.defaults,
    });
    this.templateValidator = options.templateValidator || new MailTemplateValidator({
      maxHtmlBytes: this.config.limits.maxHtmlBytes,
      maxTextBytes: this.config.limits.maxTextBytes,
      maxSubjectBytes: this.config.limits.maxSubjectBytes,
      requireText: this.config.rendering.textFallback,
    });
    this.deliverabilityValidator = options.deliverabilityValidator || new MailDeliverabilityValidator({
      maxAttachments: this.config.limits.maxAttachments,
      maxAttachmentBytes: this.config.limits.maxAttachmentBytes,
      maxMessageBytes: this.config.limits.maxMessageBytes,
    });
    this.generator = options.generator || new MailGenerator({
      root: this.root,
      generation: options.generation || safeResolve(this.app, 'console.generation') || safeResolve(this.app, 'generation.manager'),
      mailablePath: this.config.paths.mailables,
      viewsPath: this.config.paths.views,
      storiesPath: this.config.paths.stories,
      testsPath: this.config.paths.tests,
      listenersPath: this.config.paths.listeners,
    });
    this.previewManager = options.previewManager || new MailPreviewManager({
      root: this.root,
      renderer: this.renderer,
      mailManager: this.mailManager,
      outputPath: this.config.paths.previews,
    });
    this.dns = options.dns || new MailDnsInspector({ root: this.root, timeoutMs: this.config.dns.timeoutMs });
    this.suppressionStore = options.suppressionStore || createSuppressionStore(this.enterprise, this.config.suppression, this.root, this.app);
    this.suppressions = new MailSuppressionOperations(this.suppressionStore);
    this.deliverability = options.deliverability || createDeliverability(this.enterprise, this.suppressionStore, this.config, this.events, this.logger);
    this.status = options.status || createStatusTracker();
    this.webhooks = options.webhooks || createWebhookPipeline(this.enterprise, this.config, this.suppressionStore, this.status, this.events, this.logger);
    this.queueOps = new MailQueueOperations(this.mailManager?.queue?.(), this.config.queue);
    this.centerOps = new MailCenterOperations(options.mailCenter || null, {
      resolve: () => safeResolve(this.app, 'mail.center'),
    });
    this.manifestManager = options.manifestManager || new MailManifestManager({
      root: this.root,
      path: this.config.paths.manifest,
      registry: this.registry,
      storyLoader: this.storyLoader,
      logger: this.logger,
    });
    this.compatibilityAnalyzer = options.compatibilityAnalyzer || new MailCompatibilityAnalyzer();
    this.snapshotManager = options.snapshotManager || new MailSnapshotManager({
      root: this.root,
      path: this.config.paths.snapshots,
      studio: this,
    });
    this.server = null;
    this.initialized = false;
    this._initializing = null;
    this._closed = false;
  }

  async initialize(options = {}) {
    if (this.initialized && options.refresh !== true) return this;
    if (this._initializing) return this._initializing;
    this._initializing = (async () => {
      if (this.config.enabled === false) return this;
      this.view ||= safeResolve(this.app, 'view');
      this.events ||= safeResolve(this.app, 'events');
      this.renderer.events = this.events;
      this.renderer.setView(this.view);
      this.eventBridge.events = this.events;
      await this.suppressionStore?.init?.();
      if (this.config.manifest.discoverOnBoot !== false || options.discover === true) await this.registry.discover({ refresh: options.refresh === true });
      this.queueOps.setQueue(this.mailManager?.queue?.());
      this.eventBridge.bindQueue(this.mailManager?.queue?.());
      this.initialized = true;
      this._closed = false;
      return this;
    })().finally(() => { this._initializing = null; });
    return this._initializing;
  }

  /** Prepare Mail Studio services without implicitly starting the mail queue. */
  async ready(options = {}) {
    await this.initialize(options);
    if (options.mail === true) {
      await this._readyMailManager({ queueAutoStart: options.queueAutoStart === true });
    }
    return this;
  }

  canResolve(input) {
    if (typeof input === 'string') {
      const name = input.startsWith('mailable:') ? input.slice('mailable:'.length) : input;
      return this.registry.has(name);
    }
    if (typeof input === 'function') return input.prototype instanceof Mailable || typeof input.prototype?.envelope === 'function' || typeof input.prototype?.content === 'function';
    return !!(input && typeof input === 'object' && (input.__rawnodeMailable === true || typeof input.resolveContext === 'function' || typeof input.envelope === 'function' || typeof input.content === 'function'));
  }

  async resolve(input, options = {}) {
    await this.initialize();
    if (typeof input === 'string') {
      const name = input.startsWith('mailable:') ? input.slice('mailable:'.length) : input;
      const story = options.story ? await this.loadStory(name, options.story, options).catch((error) => {
        if (options.storyRequired === true) throw error;
        return null;
      }) : null;
      const data = deepMerge({}, story?.data || {}, options.data || {});
      const context = deepMerge({}, story?.context || {}, options.context || {}, {
        locale: options.locale ?? story?.context?.locale,
        theme: options.theme ?? story?.context?.theme,
        tenant: options.tenant ?? story?.context?.tenant,
        correlationId: options.correlationId || null,
      });
      return await this.registry.instantiate(name, data, context);
    }
    if (typeof input === 'function') return new input(options.data || {}, options.context || options);
    if (this.canResolve(input)) return input;
    throw new MailableNotFoundError(String(input || ''));
  }

  async prepareMessage(input, options = {}) {
    if (!this.canResolve(input)) return input;
    const mailable = await this.resolve(input, options);
    const rendered = await this.renderer.render(mailable, options);
    return rendered.toMessage(options.message || {});
  }

  async render(input, options = {}) {
    const mailable = await this.resolve(input, options);
    return await this.renderer.render(mailable, options);
  }

  async renderNamed(name, options = {}) { return await this.render(name, { story: options.story || 'default', ...options }); }

  async validate(input, options = {}) {
    const rendered = await this.render(input, { ...options, throwVariables: options.throwVariables !== false });
    const report = new MailLintReport({ mailable: rendered.mailable });
    report.merge(this.templateValidator.validate(rendered, options));
    report.merge(this.deliverabilityValidator.validate(rendered, options));
    return { ok: report.ok, render: rendered.toJSON(), report: report.toJSON() };
  }

  async validateNamed(name, options = {}) { return await this.validate(name, { story: options.story || 'default', ...options }); }

  async lint(input, options = {}) {
    const rendered = await this.render(input, options);
    const report = new MailLintReport({ mailable: rendered.mailable });
    report.merge(this.templateValidator.validate(rendered, options));
    report.merge(this.deliverabilityValidator.validate(rendered, options));
    const result = report.toJSON();
    if (options.strict === true && result.counts.warning > 0) {
      result.issues = result.issues.map((issue) => issue.level === 'warning' ? { ...issue, level: 'error' } : issue);
      result.counts.error += result.counts.warning;
      result.counts.warning = 0;
      result.ok = false;
    }
    return result;
  }

  async lintNamed(name, options = {}) { return await this.lint(name, { story: options.story || 'default', ...options }); }

  async preview(input, options = {}) {
    const mailable = await this.resolve(input, options);
    const lint = options.lint === false ? null : await this.lint(mailable, { ...options, throwVariables: true });
    const result = await this.previewManager.preview(mailable, { ...options, report: lint });
    await this.eventBridge.dispatch('previewed', { mailable: result.mailable, story: result.story, directory: result.directory });
    return result;
  }

  async previewNamed(name, options = {}) { return await this.preview(name, { story: options.story || 'default', ...options }); }

  async previewMatrix(name, options = {}) {
    const available = await this.stories(name);
    const stories = options.stories?.length
      ? options.stories
      : (options.allStories === true ? available.map((entry) => entry.story || entry.name) : [options.story || 'default']);
    const locales = options.locales?.length ? options.locales : [options.locale || null];
    const themes = options.themes?.length ? options.themes : [options.theme || null];
    const tenants = options.tenants?.length ? options.tenants : [options.tenant || null];
    return await this.previewManager.matrix(
      async ({ story, locale, theme, tenant }) => await this.resolve(name, {
        ...options,
        story,
        locale,
        theme,
        tenant,
      }),
      { ...options, stories, locales, themes, tenants },
    );
  }

  async test(input, options = {}) {
    if (options.live !== true) return await this.preview(input, options);
    if (this.config.cli.liveTestEnabled !== true) throw new MailDeliveryDeniedError('Live mail tests are disabled. Set MAIL_CLI_LIVE_TEST_ENABLED=true.');
    return await this.send(input, { ...options, cli: true, test: true });
  }

  async send(input, options = {}) {
    const effective = this._effectiveDeliveryOptions(options);
    await this._readyMailManager({ queueAutoStart: false });
    const rendered = await this.render(input, effective);
    const message = withDeliveryOverrides(rendered.toMessage(), effective);
    this._assertNotExpired(message);
    if (effective.cli === true) this._assertCliDelivery(message, effective);
    const prepared = this.deliverability?.prepare ? await this.deliverability.prepare(message, { kind: rendered.category, ...effective }) : { message, classification: { kind: rendered.category }, warnings: [] };
    await this.eventBridge.dispatch('sending', { mailable: rendered.mailable, category: rendered.category, provider: effective.provider, idempotencyKey: message.idempotencyKey });
    try {
      const result = await this.mailManager.send(prepared.message, { ...effective, provider: effective.provider || message.provider });
      const messageId = result?.id || result?.messageId || result?.message_id || message.idempotencyKey || null;
      this.status?.recordSent?.(messageId, { ...result, to: message.to, provider: effective.provider || message.provider });
      await this.eventBridge.dispatch('sent', { mailable: rendered.mailable, category: rendered.category, provider: effective.provider, messageId, result: redact(result) });
      return { ok: true, messageId, result, render: rendered.toJSON(), warnings: prepared.warnings || [] };
    } catch (error) {
      await this.eventBridge.dispatch('failed', { mailable: rendered.mailable, category: rendered.category, provider: effective.provider, error: { name: error.name, code: error.code, message: error.message } });
      throw error;
    }
  }

  async queue(input, options = {}) {
    const effective = this._effectiveDeliveryOptions(options);
    await this._readyMailManager({ queueAutoStart: false });
    const rendered = await this.render(input, effective);
    const message = withDeliveryOverrides(rendered.toMessage(), effective);
    this._assertNotExpired(message);
    if (effective.cli === true) this._assertCliDelivery(message, effective);
    const prepared = this.deliverability?.prepare ? await this.deliverability.prepare(message, { kind: rendered.category, ...effective }) : { message, warnings: [] };
    const result = await this.mailManager.queueMail(prepared.message, { ...effective, provider: effective.provider || message.provider, queue: true });
    await this.eventBridge.dispatch('queued', { mailable: rendered.mailable, category: rendered.category, id: result?.id, provider: effective.provider });
    this.queueOps.setQueue(this.mailManager.queue());
    return { ok: true, result, render: rendered.toJSON(), warnings: prepared.warnings || [] };
  }

  async later(delayMs, input, options = {}) {
    const effective = this._effectiveDeliveryOptions(options);
    await this._readyMailManager({ queueAutoStart: false });
    const rendered = await this.render(input, effective);
    const message = withDeliveryOverrides(rendered.toMessage(), effective);
    if (effective.cli === true) this._assertCliDelivery(message, effective);
    const result = await this.mailManager.later(delayMs, message, { ...effective, queue: true });
    await this.eventBridge.dispatch('scheduled', { mailable: rendered.mailable, category: rendered.category, id: result?.id, delayMs });
    return { ok: true, result, render: rendered.toJSON() };
  }

  async sendBatch(name, records, options = {}) {
    const results = [];
    let index = 0;
    for await (const record of toAsyncIterable(records)) {
      const data = isPlainObject(record?.data) ? record.data : record;
      const target = record?.to || options.to;
      results.push(await (options.queue === true
        ? this.queue(name, { ...options, data, to: target, idempotencyKey: record?.idempotencyKey })
        : this.send(name, { ...options, data, to: target, idempotencyKey: record?.idempotencyKey })));
      index += 1;
      if ((index & 15) === 0) await new Promise((resolve) => setImmediate(resolve));
    }
    return { ok: results.every((result) => result.ok), count: results.length, results };
  }

  async list(options = {}) { await this.initialize(options); return this.registry.list(); }
  async stories(mailable = null) { return await this.storyLoader.list(mailable); }
  async loadStory(mailable, story = 'default', context = {}) { return await this.storyLoader.load(mailable, story, context); }

  async variables(name, options = {}) {
    const mailable = await this.resolve(name, { ...options, story: options.story || undefined });
    const contract = typeof mailable.variables === 'function' ? await mailable.variables(options) : {};
    return { mailable: name, contract: contract?.toJSON?.() || clone(contract) };
  }

  async templates(options = {}) {
    const mailables = await this.list(options);
    const output = [];
    for (const entry of mailables) {
      try { output.push(await this.templateGraph(entry.name, options)); }
      catch (error) { output.push({ mailable: entry.name, ok: false, error: error.message }); }
    }
    return output;
  }

  async templateGraph(name, options = {}) {
    const mailable = await this.resolve(name, options);
    const context = typeof mailable.resolveContext === 'function' ? await mailable.resolveContext(options) : null;
    const content = context?.content?.toJSON?.() || context?.content || await mailable.content?.() || {};
    return { ok: true, mailable: name, source: this.registry.get(name).relativePath, content: clone(content), storyCount: (await this.stories(name)).length };
  }

  async buildManifest(options = {}) {
    await this.initialize({ refresh: options.refresh === true });
    return await this.manifestManager.build(options);
  }

  async verifyManifest(options = {}) {
    return await this.manifestManager.verify(options);
  }

  async compatibility(name, options = {}) {
    const rendered = await this.renderNamed(name, options);
    const report = new MailLintReport({ mailable: rendered.mailable });
    report.merge(this.templateValidator.validate(rendered, options));
    report.merge(this.deliverabilityValidator.validate(rendered, options));
    const lint = report.toJSON();
    return {
      ok: lint.ok,
      mailable: name,
      render: rendered.toJSON(),
      lint,
      compatibility: this.compatibilityAnalyzer.analyze(rendered, lint),
    };
  }

  async testSnapshots(options = {}) {
    await this.initialize({ refresh: options.refresh === true });
    return await this.snapshotManager.run(options);
  }

  async optimize(options = {}) {
    const manifest = await this.buildManifest({
      write: true,
      refresh: options.refresh !== false,
      includeStories: true,
    });
    const validation = [];
    if (options.validate !== false) {
      for (const entry of await this.list()) {
        try { validation.push({ mailable: entry.name, result: await this.validateNamed(entry.name, { story: options.story || 'default' }) }); }
        catch (error) { validation.push({ mailable: entry.name, result: { ok: false, error: { name: error.name, code: error.code || null, message: error.message } } }); }
      }
    }
    return {
      ok: validation.every((entry) => entry.result?.ok !== false),
      manifest,
      validation,
    };
  }

  async providers(options = {}) { await this._readyMailManager({ queueAutoStart: false }); const providers = {}; for (const [name, provider] of Object.entries(this.mailManager.providers() || {})) { if (providers[name]) continue; providers[name] = { name: provider?.name || name, ready: provider?.ready !== false, capabilities: provider?.capabilities?.() || [], stats: options.stats === true ? provider?.stats?.() || null : undefined }; } return providers; }
  async health() {
    await this.initialize();
    const suppressions = this.suppressionStore?.list ? await this.suppressionStore.list() : [];
    return {
      ok: true,
      service: 'mail.studio',
      initialized: this.initialized,
      config: this.safeConfig(),
      mail: this.mailManager?.health?.() || null,
      registry: this.registry.snapshot(),
      queue: this.mailManager?.queue?.()?.stats?.() || null,
      suppression: { enabled: !!this.suppressionStore, count: Array.isArray(suppressions) ? suppressions.length : 0 },
      checkedAt: new Date().toISOString(),
    };
  }
  metrics(options = {}) { return options.prometheus === true ? this.mailManager?.prometheus?.() || '' : this.mailManager?.metricsSnapshot?.() || {}; }
  statusOf(messageId) { return this.status?.get?.(messageId) || this.status?.getStatus?.(messageId) || null; }

  async doctor(options = {}) {
    await this.initialize();
    const issues = [];
    const from = this.config.defaults.fromAddress || process.env.MAIL_FROM_ADDRESS || '';
    const sendingDomain = process.env.MAILGUN_DOMAIN || this.mailManager?.settings?.drivers?.mailgun?.domain || '';
    const fromDomain = extractAddress(from).split('@')[1] || '';
    if (fromDomain && sendingDomain && fromDomain.toLowerCase() !== sendingDomain.toLowerCase()) issues.push({ level: 'warning', code: 'MAIL_DOMAIN_ALIGNMENT_REVIEW', message: `From domain [${fromDomain}] differs from configured sending domain [${sendingDomain}]. Verify SPF/DKIM/DMARC alignment.` });
    if (!this.view) issues.push({ level: 'error', code: 'MAIL_VIEW_UNAVAILABLE', message: 'RawNode View is not available.' });
    if (!this.mailManager) issues.push({ level: 'error', code: 'MAIL_MANAGER_UNAVAILABLE', message: 'RawNode Mail manager is not available.' });
    if (!this.registry.entries.size) issues.push({ level: 'warning', code: 'MAILABLES_EMPTY', message: `No mailables were discovered under ${this.config.paths.mailables}.` });
    let dns = null;
    if (options.probe === true && (fromDomain || sendingDomain)) dns = await this.dns.check(fromDomain || sendingDomain, { selector: options.selector });
    return { ok: !issues.some((issue) => issue.level === 'error'), service: 'mail.studio', config: this.safeConfig(), health: await this.health(), issues, dns };
  }

  async clear() {
    this.registry.clear();
    this.storyLoader.cache.clear();
    const viewCache = this.view?.cacheManager || safeResolve(this.app, 'view.cache');
    const cleared = await viewCache?.clear?.();
    return { ok: true, registry: true, stories: true, viewCache: cleared ?? null };
  }

  async startServer(options = {}) {
    await this.initialize();
    if (this.server) return this.server;
    this.server = new MailStudioServer({
      studio: this,
      logger: this.logger,
      host: options.host || this.config.server.host,
      port: options.port ?? this.config.server.port,
      token: options.token || this.config.server.token || undefined,
      requireToken: options.requireToken ?? this.config.server.requireToken,
    });
    await this.server.start();
    return this.server;
  }

  async close() {
    if (this._closed) return;
    await this.server?.close?.();
    this.server = null;
    this.eventBridge.close();
    await this.suppressionStore?.close?.();
    this._closed = true;
    this.initialized = false;
  }

  safeConfig() { return redact(this.config, { redactRecipients: false, redactBodies: false }); }

  async _readyMailManager(options = {}) {
    if (!this.mailManager) throw new Error('RawNode Mail manager is not available.');
    await this.mailManager.ready?.({ queueAutoStart: options.queueAutoStart === true });
    const queue = this.mailManager.queue?.();
    if (queue && options.queueAutoStart !== true) queue.pause?.('mail-studio finite command');
    this.queueOps.setQueue(queue);
    this.eventBridge.bindQueue(queue);
    return this.mailManager;
  }

  _effectiveDeliveryOptions(options = {}) {
    if (options.cli !== true || !this.config.cli.redirectTo) return options;
    return { ...options, redirectTo: this.config.cli.redirectTo };
  }

  _assertCliDelivery(message, options) {
    if (this.config.cli.sendEnabled !== true) throw new MailDeliveryDeniedError('CLI mail delivery is disabled. Set MAIL_CLI_SEND_ENABLED=true after defining recipient allowlists.');
    if (options.live !== true) throw new MailDeliveryDeniedError('Live CLI delivery requires --live.');
    const recipients = [...array(message.to), ...array(message.cc), ...array(message.bcc)].map(extractAddress).filter(Boolean);
    if (!recipients.length) throw new MailDeliveryDeniedError('CLI delivery requires at least one recipient.');
    if (recipients.length > this.config.cli.maxRecipients) throw new MailDeliveryDeniedError(`CLI delivery exceeds the ${this.config.cli.maxRecipients}-recipient limit.`);
    const allowedRecipients = new Set(this.config.cli.allowedRecipients.map((value) => value.toLowerCase()));
    const allowedDomains = new Set(this.config.cli.allowedDomains.map((value) => value.toLowerCase().replace(/^@/, '')));
    for (const recipient of recipients) {
      if (!validateEmail(recipient)) throw new MailDeliveryDeniedError(`Invalid recipient: ${recipient}`);
      const domain = recipient.split('@')[1].toLowerCase();
      if (!allowedRecipients.has(recipient.toLowerCase()) && !allowedDomains.has(domain)) throw new MailDeliveryDeniedError(`Recipient [${maskEmail(recipient)}] is not in MAIL_CLI_ALLOWED_RECIPIENTS or MAIL_CLI_ALLOWED_DOMAINS.`);
    }
  }

  _assertNotExpired(message) {
    if (!message.expiresAt) return;
    const expires = message.expiresAt instanceof Date ? message.expiresAt.getTime() : Number.isFinite(Number(message.expiresAt)) ? Number(message.expiresAt) : Date.parse(message.expiresAt);
    if (Number.isFinite(expires) && expires <= Date.now()) throw new MailDeliveryDeniedError('Mail has expired and will not be delivered.', { code: 'MAIL_STUDIO_EXPIRED' });
  }
}

function normalizeConfig(root, input) {
  const environment = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').toLowerCase();
  const production = environment === 'production';
  const cfg = isPlainObject(input) ? input : {};
  return deepMerge({
    enabled: envBool('MAIL_STUDIO_ENABLED', true),
    strict: envBool('MAIL_TEMPLATE_STRICT', production),
    environment,
    paths: {
      mailables: process.env.MAIL_MAILABLES_PATH || 'app/Mail',
      views: process.env.MAIL_VIEWS_PATH || 'resources/views/mail',
      stories: process.env.MAIL_STORIES_PATH || 'resources/mail/stories',
      tests: process.env.MAIL_TESTS_PATH || 'tests/Mail',
      listeners: process.env.MAIL_LISTENERS_PATH || 'app/Listeners',
      previews: process.env.MAIL_PREVIEW_PATH || 'storage/framework/mail/previews',
      cache: process.env.MAIL_CACHE_PATH || 'storage/framework/mail/cache',
      manifest: process.env.MAIL_MANIFEST_PATH || 'storage/framework/mail/manifest.json',
      snapshots: process.env.MAIL_SNAPSHOT_PATH || 'tests/Mail/__snapshots__/mail-studio.snap.json',
    },
    defaults: { fromAddress: process.env.MAIL_FROM_ADDRESS || '', fromName: process.env.MAIL_FROM_NAME || 'RawNode', layout: process.env.MAIL_DEFAULT_LAYOUT || 'mail::layouts.transactional' },
    rendering: { namespace: 'mail', markdown: envBool('MAIL_MARKDOWN_ENABLED', true), textFallback: envBool('MAIL_TEXT_FALLBACK', true), inlineCss: envBool('MAIL_INLINE_CSS', false) },
    limits: {
      maxVariableBytes: envInt('MAIL_VARIABLE_MAX_BYTES', 4 * 1024 * 1024),
      maxHtmlBytes: envInt('MAIL_HTML_MAX_BYTES', 1024 * 1024),
      maxTextBytes: envInt('MAIL_TEXT_MAX_BYTES', 512 * 1024),
      maxSubjectBytes: envInt('MAIL_SUBJECT_MAX_BYTES', 998),
      maxMessageBytes: envInt('MAIL_MESSAGE_MAX_BYTES', 25 * 1024 * 1024),
      maxAttachmentBytes: envInt('MAIL_ATTACHMENT_MAX_BYTES', 15 * 1024 * 1024),
      maxAttachments: envInt('MAIL_ATTACHMENT_MAX_FILES', 10),
      renderTimeoutMs: envInt('MAIL_RENDER_TIMEOUT_MS', 15_000),
    },
    manifest: {
      enabled: envBool('MAIL_MANIFEST_ENABLED', production),
      discoverOnBoot: envBool('MAIL_DISCOVER_ON_BOOT', true),
      requireIntegrity: envBool('MAIL_MANIFEST_REQUIRE_INTEGRITY', false),
    },
    cli: {
      sendEnabled: envBool('MAIL_CLI_SEND_ENABLED', false),
      liveTestEnabled: envBool('MAIL_CLI_LIVE_TEST_ENABLED', false),
      allowedRecipients: csv(process.env.MAIL_CLI_ALLOWED_RECIPIENTS),
      allowedDomains: csv(process.env.MAIL_CLI_ALLOWED_DOMAINS),
      redirectTo: process.env.MAIL_CLI_REDIRECT_TO || null,
      maxRecipients: envInt('MAIL_CLI_MAX_RECIPIENTS', 10),
    },
    server: { host: process.env.MAIL_STUDIO_HOST || '127.0.0.1', port: envInt('MAIL_STUDIO_PORT', 0), requireToken: envBool('MAIL_STUDIO_REQUIRE_TOKEN', true), token: process.env.MAIL_STUDIO_TOKEN || null },
    queue: { pollMs: envInt('MAIL_QUEUE_WORKER_POLL_MS', 1_000), batch: envInt('MAIL_QUEUE_WORKER_BATCH', 100) },
    dns: { enabled: envBool('MAIL_DNS_CHECKS', false), timeoutMs: envInt('MAIL_DNS_TIMEOUT_MS', 3_000) },
    suppression: { driver: process.env.MAIL_SUPPRESSION_DRIVER || 'memory', dir: process.env.MAIL_SUPPRESSION_DIR || path.join(root, 'storage/mail/suppressions') },
    deliverability: { unsubscribe: { baseUrl: process.env.MAIL_UNSUBSCRIBE_URL || '', mailto: process.env.MAIL_UNSUBSCRIBE_MAILTO || '', secret: process.env.MAIL_UNSUBSCRIBE_SECRET || process.env.APP_KEY || '', oneClick: process.env.MAIL_UNSUBSCRIBE_ONE_CLICK !== 'false' }, dns: { enabled: envBool('MAIL_DNS_CHECKS', false), timeoutMs: envInt('MAIL_DNS_TIMEOUT_MS', 1_500) } },
    webhooks: cfg.webhooks || {},
    events: { includeRecipients: false, includeBodies: false },
  }, cfg, isPlainObject(cfg.studio) ? cfg.studio : {});
}

function createSuppressionStore(enterprise, config, root, app) {
  if (typeof enterprise?.createSuppressionStore !== 'function') return null;
  const driver = config.driver || config.type || 'memory';
  return enterprise.createSuppressionStore({ ...config, type: driver, driver, dir: path.resolve(root, config.dir || 'storage/mail/suppressions'), redis: driver === 'redis' ? safeResolve(app, 'redis') : null, mongo: driver === 'mongo' ? safeResolve(app, 'mongo') : null });
}
function createDeliverability(enterprise, suppression, config, events, logger) { return typeof enterprise?.DeliverabilityManager === 'function' ? new enterprise.DeliverabilityManager({ ...config.deliverability, suppression, events, logger }) : null; }
function createWebhookPipeline(enterprise, config, suppression, status, events, logger) { return typeof enterprise?.WebhookPipeline === 'function' ? new enterprise.WebhookPipeline({ config: config.webhooks || {}, suppression, status, events, logger }) : null; }
function createStatusTracker() { try { const { DeliveryStatusTracker } = require('../src/submodules/mail/status_tracker'); return new DeliveryStatusTracker({}); } catch { return null; } }
function safeRequire(id) { try { return require(id); } catch { return null; } }
function safeResolve(app, key) { try { if (app?.container?.has && !app.container.has(key)) return null; return app?.resolve?.(key) ?? null; } catch { return null; } }
function envBool(name, fallback) { return process.env[name] == null ? fallback : parseBool(process.env[name], fallback); }
function envInt(name, fallback) { return integer(process.env[name], fallback, 0); }
function withDeliveryOverrides(message, options) {
  const output = { ...message };
  for (const key of ['to', 'cc', 'bcc', 'from', 'fromName', 'replyTo', 'subject', 'provider', 'idempotencyKey', 'expiresAt']) if (options[key] !== undefined && options[key] !== null) output[key] = options[key];
  if (options.headers) output.headers = { ...(output.headers || {}), ...options.headers };
  if (options.metadata) output.metadata = { ...(output.metadata || {}), ...options.metadata };
  if (options.redirectTo) {
    output.to = [options.redirectTo];
    output.cc = [];
    output.bcc = [];
  }
  return output;
}
async function* toAsyncIterable(records) { if (records && typeof records[Symbol.asyncIterator] === 'function') { yield* records; return; } for (const record of array(records)) yield record; }

module.exports = MailStudioManager;
module.exports.MailStudioManager = MailStudioManager;
module.exports.normalizeMailStudioConfig = normalizeConfig;
