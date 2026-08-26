'use strict';
// src/foundation/providers/MailServiceProvider.js


import { dotenv } from '#dotenv';

dotenv.cascadeConfigSync();

import path from 'node:path';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

import { allowsBackgroundAutoStart } from '../lifecycle/InvocationContext.js';
import MailCenterService from '#services/Mail/MailCenterService.js';

const require = createRequire(import.meta.url);


const RawNodeMail = (await import('#mail')).default;
const { Email } = RawNodeMail;

const mg = Email.providers.mailgun;

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enabled', 'enable']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disabled', 'disable']);
const SECRET_KEY = /secret|token|password|private.?key|api.?key|access.?key|credential|signature|refresh.?token/i;

const MAIL_PACKAGE_CANDIDATES = [
  '#mail',
  '../../mail/index.js',
  '../../mail/src/index.js',
  '../../rawnode-mail/index.js',
  '../../../rawnode-mail/index.js',
  '../../../../rawnode-mail/index.js',
  'rawnode-mail',

];




function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = clone(item);
    return out;
  }
  return value;
}

function deepMerge(base, ...sources) {
  const out = clone(isPlainObject(base) ? base : {});

  for (const source of sources) {
    if (!isPlainObject(source)) continue;
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined) continue;
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = deepMerge(out[key], value);
      else out[key] = clone(value);
    }
  }

  return out;
}

function deepGet(obj, key, fallback = undefined) {
  if (!obj || typeof key !== 'string' || key.length === 0) return fallback;
  const parts = key.split('.').filter(Boolean);
  let current = obj;
  for (const part of parts) {
    if (current == null) return fallback;
    current = current[part];
  }
  return current === undefined ? fallback : current;
}

function configGet(config, key, fallback = undefined) {
  if (!config) return fallback;
  if (typeof config.get === 'function') {
    try {
      const value = config.get(key);
      return value === undefined ? fallback : value;
    } catch {
      return fallback;
    }
  }
  return deepGet(config, key, fallback);
}

function envString(name, fallback = undefined) {
  const value = process.env[name];
  if (value === undefined || value === null) return fallback;
  const str = String(value).trim();
  return str === '' ? fallback : str;
}

function parseBool(value, fallback = false) {
  if (value === true || value === false) return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function envBool(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  return parseBool(value, fallback);
}

function toInt(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function envInt(name, fallback = undefined) {
  const value = envString(name);
  if (value === undefined) return fallback;
  return toInt(value, fallback);
}

function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function firstDefined(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function normalizePrivateKey(value) {
  if (typeof value !== 'string') return value;
  return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRET_KEY.test(key) ? (item ? '[redacted]' : item) : redact(item);
  }
  return out;
}

function resolveLogger(app) {
  try {
    if (app?.container?.has?.('logger')) {
      const logger = app.resolve('logger');
      if (logger && (typeof logger.info === 'function' || typeof logger.log === 'function')) return logger;
    }
  } catch {
    // ignore
  }
  return console;
}

function loggerCall(logger, level, ...args) {
  const fn = logger?.[level] || logger?.log || console.log;
  try {
    fn.call(logger, ...args);
  } catch {
    console.log(...args);
  }
}

function safeResolve(app, key, fallback = null) {
  try {
    if (app?.container?.has && !app.container.has(key)) return fallback;
    return app?.resolve?.(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function bindSingleton(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new Error(`[MailServiceProvider] Application cannot bind singleton '${key}'.`);
}

function bindInstance(app, key, value) {
  if (typeof app?.instance === 'function') return app.instance(key, value);
  return bindSingleton(app, key, () => value);
}

function tagBinding(app, key, ...tags) {
  for (const tag of tags.flat(Infinity).filter(Boolean)) {
    try {
      if (typeof app?.tag === 'function') app.tag(key, tag);
      else if (typeof app?.container?.tag === 'function') app.container.tag(key, tag);
    } catch {
      // Tagging is additive; older containers may not expose tags.
    }
  }
}

function applyContainerAlias(app, alias, target) {
  try {
    if (typeof app?.container?.alias === 'function') app.container.alias(alias, target);
  } catch {
    // ignore
  }
}

function defineAppHelper(app, key, value) {
  if (!app || typeof app[key] === 'function') return;
  try {
    Object.defineProperty(app, key, {
      configurable: true,
      enumerable: false,
      writable: false,
      value,
    });
  } catch {
    // ignore
  }
}

function withTimeout(promise, ms, label) {
  const timeoutMs = toInt(ms, 0);
  if (!timeoutMs || timeoutMs <= 0) return promise;

  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });

  return Promise.race([Promise.resolve(promise).finally(() => clearTimeout(timer)), timeout]);
}

function moduleRootFromResolved(candidate, resolvedPath) {
  if (candidate.endsWith('/src/index.js')) return path.dirname(path.dirname(resolvedPath));
  if (candidate.endsWith('/index.js')) return path.dirname(resolvedPath);
  return path.dirname(resolvedPath);
}

function tryRequire(id) {
  try {
    const resolved = require.resolve(id);
    return { value: require(resolved), resolved };
  } catch {
    return null;
  }
}

function tryRequireFromRoot(root, subpaths) {
  if (!root) return null;
  for (const subpath of subpaths) {
    try {
      const resolved = require.resolve(path.join(root, subpath));
      return require(resolved);
    } catch {
      // try next
    }
  }
  return null;
}

function loadRawNodeMail() {
  for (const candidate of MAIL_PACKAGE_CANDIDATES) {
    const loaded = tryRequire(candidate);
    if (!loaded) continue;
    return {
      api: loaded.value,
      root: moduleRootFromResolved(candidate, loaded.resolved),
      entry: loaded.resolved,
    };
  }

  throw new Error(
    '[MailServiceProvider] Could not locate the RawNode mail module. Expected one of: ' +
      MAIL_PACKAGE_CANDIDATES.join(', ')
  );
}

function providerClass(mail, exportName, root, subpaths = []) {
  if (mail.api?.[exportName]) return mail.api[exportName];
  return tryRequireFromRoot(root, subpaths);
}

function resolveMailApi() {
  const mail = loadRawNodeMail();
  const root = mail.root;
  const api = mail.api || {};

  const Mail = api.Mail || api.default || api;
  const Mailer = api.Mailer || tryRequireFromRoot(root, ['src/submodules/mailer/index.js', 'src/submodules/mailer']);
  const MetricsTracker = api.MetricsTracker || tryRequireFromRoot(root, ['src/submodules/metrics/index.js', 'src/submodules/metrics']);

  const AdvancedQueue = tryRequireFromRoot(root, [
    'src/submodules/queue/mail-job/index.js',
    'src/submodules/queue/mail-job',
    'submodules/queue/mail-job/index.js',
    'submodules/queue/mail-job',
  ]);

  const MailJobQueue = AdvancedQueue || api.MailJobQueue || tryRequireFromRoot(root, [
    'src/submodules/queues/index.js',
    'src/submodules/queues',
  ]);

  const Studio = api.Studio || tryRequireFromRoot(root, [
    'studio/index.js',
    'studio',
  ]);

  return {
    ...api,
    __entry: mail.entry,
    __root: root,
    Mail,
    Mailer,
    MetricsTracker,
    MailJobQueue,
    Studio,
    Provider: api.Provider || providerClass(mail, 'Provider', root, ['src/submodules/provider/index.js', 'src/submodules/provider']),
    MailgunProvider: providerClass(mail, 'MailgunProvider', root, ['src/submodules/providers/mailgun/index.js', 'src/submodules/providers/mailgun']),
    SMTPProvider: providerClass(mail, 'SMTPProvider', root, ['src/submodules/providers/smtp/index.js', 'src/submodules/providers/smtp']),
    SendGridProvider: providerClass(mail, 'SendGridProvider', root, ['src/submodules/providers/sendgrid/index.js', 'src/submodules/providers/sendgrid']),
    CustomProvider: providerClass(mail, 'CustomProvider', root, ['src/submodules/providers/custom/index.js', 'src/submodules/providers/custom']),
    DebugProvider: providerClass(mail, 'DebugProvider', root, ['src/submodules/providers/debug/index.js', 'src/submodules/providers/debug']),
    GmailProvider: providerClass(mail, 'GmailProvider', root, ['src/submodules/providers/gmail/index.js', 'src/submodules/providers/gmail']),
    AmazonSESProvider: providerClass(mail, 'AmazonSESProvider', root, ['src/submodules/providers/amazon-ses/index.js', 'src/submodules/providers/amazon-ses']),
    SparkPostProvider: providerClass(mail, 'SparkPostProvider', root, ['src/submodules/providers/sparkpost/index.js', 'src/submodules/providers/sparkpost']),
    PostmarkProvider: providerClass(mail, 'PostmarkProvider', root, ['src/submodules/providers/postmark/index.js', 'src/submodules/providers/postmark']),
    MicrosoftGraphProvider: providerClass(mail, 'MicrosoftGraphProvider', root, ['src/submodules/providers/microsoft-graph/index.js', 'src/submodules/providers/microsoft-graph']),
    SendMailProvider: providerClass(mail, 'SendMailProvider', root, ['src/submodules/providers/sendmail/index.js', 'src/submodules/providers/sendmail']),
    ZohoMailProvider: providerClass(mail, 'ZohoMailProvider', root, ['src/submodules/providers/zoho/index.js', 'src/submodules/providers/zoho']),
    ResendProvider: providerClass(mail, 'ResendProvider', root, ['src/submodules/providers/resend/index.js', 'src/submodules/providers/resend']),
    MandrillProvider: providerClass(mail, 'MandrillProvider', root, ['src/submodules/providers/mandrill/index.js', 'src/submodules/providers/mandrill']),
  };
}

function rawConfig(config) {
  const mail = configGet(config, 'mail', undefined);
  return isPlainObject(mail) ? mail : {};
}

function normalizeDrivers(input) {
  const raw = isPlainObject(input?.drivers) ? input.drivers : (isPlainObject(input?.providers) ? input.providers : {});
  return raw;
}

function resolveMailSettings(config, app) {
  const cfg = rawConfig(config);
  const drivers = normalizeDrivers(cfg);
  const env = envString('APP_ENV', envString('NODE_ENV', cfg.env || 'development'));
  const production = String(env).toLowerCase() === 'production';

  const queueCfg = isPlainObject(cfg.queue) ? cfg.queue : {};
  const storeCfg = isPlainObject(queueCfg.store) ? queueCfg.store : {};
  const dkimCfg = isPlainObject(cfg.dkim) ? cfg.dkim : {};
  const defaults = isPlainObject(cfg.defaults) ? cfg.defaults : {};

  const defaultFrom = firstDefined(
    envString('MAIL_FROM_ADDRESS'),
    envString('MAIL_FROM'),
    cfg.from?.address,
    cfg.from,
    defaults.from,
    'no-reply@localhost'
  );

  const defaultFromName = firstDefined(
    envString('MAIL_FROM_NAME'),
    cfg.from?.name,
    defaults.fromName,
    process.env.APP_NAME,
    'RawNode'
  );

  return Object.freeze({
    enabled: parseBool(cfg.enabled, envBool('MAIL_ENABLED', true)),
    env,
    production,
    failFast: envBool('MAIL_FAIL_FAST', parseBool(cfg.failFast, production)),
    eagerBoot: envBool('MAIL_EAGER_BOOT', parseBool(cfg.eagerBoot ?? cfg.eagerConnect ?? cfg.autoBoot, true)),
    bootTimeoutMs: envInt('MAIL_BOOT_TIMEOUT_MS', toInt(cfg.bootTimeoutMs, 15_000)),
    closeTimeoutMs: envInt('MAIL_CLOSE_TIMEOUT_MS', toInt(cfg.closeTimeoutMs, 10_000)),
    defaultProvider: envString('MAIL_PROVIDER', cfg.default || cfg.defaultProvider || 'debug'),
    providerPolicy: envString('MAIL_PROVIDER_POLICY', cfg.providerPolicy || cfg.policy || 'failover'),
    sandbox: envBool('MAIL_SANDBOX', parseBool(cfg.sandbox, env !== 'production' && envString('MAIL_PROVIDER') === undefined)),
    defaultFrom,
    defaultFromName,
    drivers,
    failover: asArray(cfg.failover || queueCfg.failover || [
      'sendgrid', 'postmark', 'mailgun', 'sparkpost', 'ses', 'smtp', 'zoho', 'resend', 'custom', 'debug',
    ]).map(String),
    concurrency: {
      global: envInt('MAIL_CONCURRENCY_GLOBAL', toInt(queueCfg.concurrency?.global ?? queueCfg.globalConcurrency ?? queueCfg.concurrency, 16)),
      perProvider: {
        gmail: 4,
        mailgun: 10,
        sendgrid: 10,
        postmark: 10,
        sparkpost: 10,
        ses: 8,
        msgraph: 8,
        zoho: 6,
        smtp: 4,
        resend: 10,
        custom: 6,
        debug: 32,
        ...(isPlainObject(queueCfg.concurrency?.perProvider) ? queueCfg.concurrency.perProvider : {}),
        ...(isPlainObject(queueCfg.perProvider) ? queueCfg.perProvider : {}),
      },
    },
    queue: {
      enabled: envBool('MAIL_QUEUE_ENABLED', parseBool(queueCfg.enabled, true)),
      maxQueue: envInt('MAIL_QUEUE_MAX', toInt(queueCfg.maxQueue, 50_000)),
      maxInflight: envInt('MAIL_INFLIGHT_MAX', toInt(queueCfg.maxInflight, 1_024)),
      store: {
        type: envString('MAIL_QUEUE_STORE', storeCfg.type || storeCfg.driver || 'memory'),
        dir: envString('MAIL_QUEUE_DIR', storeCfg.dir || storeCfg.path || path.join(app?.rootPath || process.cwd(), 'storage', 'mail', 'queue')),
        encrypt: storeCfg.encrypt || null,
      },
      retry: isPlainObject(queueCfg.retry) ? queueCfg.retry : {},
      tenant: isPlainObject(queueCfg.tenant) ? queueCfg.tenant : {},
    },
    dkim: {
      domain: envString('MAIL_DKIM_DOMAIN', dkimCfg.domain || ''),
      selector: envString('MAIL_DKIM_SELECTOR', dkimCfg.selector || 'rn1'),
      privateKeyPem: normalizePrivateKey(envString('MAIL_DKIM_PRIVATE_KEY_PEM', dkimCfg.privateKeyPem || dkimCfg.privateKey || '')),
      privateKeyPath: envString('MAIL_DKIM_KEY_PATH', dkimCfg.privateKeyPath || dkimCfg.keyPath || ''),
      algorithm: envString('MAIL_DKIM_ALGORITHM', dkimCfg.algorithm || 'rsa-sha256'),
      headers: asArray(dkimCfg.headers || ['from', 'to', 'subject', 'date', 'message-id', 'mime-version', 'content-type', 'reply-to']),
      streaming: parseBool(dkimCfg.streaming, true),
    },
    metrics: {
      enabled: envBool('MAIL_METRICS_ENABLED', parseBool(cfg.metrics?.enabled, true)),
      sink: envString('MAIL_METRICS', cfg.metrics?.sink || cfg.metrics?.driver || 'prometheus'),
      labels: isPlainObject(cfg.metrics?.labels) ? cfg.metrics.labels : {},
    },
    webhooks: isPlainObject(cfg.webhooks) ? cfg.webhooks : {},
    deliverability: isPlainObject(cfg.deliverability) ? cfg.deliverability : {},
    suppression: isPlainObject(cfg.suppression) ? cfg.suppression : {},
    studio: deepMerge({
      enabled: envBool('MAIL_STUDIO_ENABLED', true),
      defaults: {
        fromAddress: defaultFrom,
        fromName: defaultFromName,
        layout: envString('MAIL_DEFAULT_LAYOUT', 'mail::layouts.transactional'),
      },
      strict: envBool('MAIL_TEMPLATE_STRICT', production),
      manifest: {
        enabled: envBool('MAIL_MANIFEST_ENABLED', production),
        discoverOnBoot: envBool('MAIL_DISCOVER_ON_BOOT', true),
      },
      cli: {
        sendEnabled: envBool('MAIL_CLI_SEND_ENABLED', false),
        liveTestEnabled: envBool('MAIL_CLI_LIVE_TEST_ENABLED', false),
      },
      server: {
        host: envString('MAIL_STUDIO_HOST', '127.0.0.1'),
        port: envInt('MAIL_STUDIO_PORT', 0),
        requireToken: envBool('MAIL_STUDIO_REQUIRE_TOKEN', true),
      },
    }, isPlainObject(cfg.studio) ? cfg.studio : {}),
  });
}

async function loadDkim(settings) {
  const cfg = settings.dkim || {};
  let privateKeyPem = cfg.privateKeyPem || '';
  if (!privateKeyPem && cfg.privateKeyPath) {
    privateKeyPem = await readFile(cfg.privateKeyPath, 'utf8');
  }
  privateKeyPem = normalizePrivateKey(privateKeyPem || '');
  if (!cfg.domain || !cfg.selector || !privateKeyPem) return null;

  return {
    domain: cfg.domain,
    selector: cfg.selector,
    privateKeyPem,
    algorithm: cfg.algorithm || 'rsa-sha256',
    headers: cfg.headers,
    streaming: cfg.streaming !== false,
  };
}

function driverCfg(settings, name, aliases = []) {
  const drivers = settings.drivers || {};
  for (const key of [name, ...aliases]) {
    if (isPlainObject(drivers[key])) return drivers[key];
  }
  return {};
}

function hasAny(...values) {
  return values.some((value) => value !== undefined && value !== null && String(value).trim() !== '');
}

function enabledDriver(name, cfg, fallback) {
  if (cfg && Object.prototype.hasOwnProperty.call(cfg, 'enabled')) return parseBool(cfg.enabled, false);
  if (cfg && Object.prototype.hasOwnProperty.call(cfg, 'disabled')) return !parseBool(cfg.disabled, false);
  if (envString(`MAIL_${name.toUpperCase()}_ENABLED`) !== undefined) return envBool(`MAIL_${name.toUpperCase()}_ENABLED`, false);
  return fallback;
}

function makeProvider(ProviderClass, config, logger, label) {
  if (typeof ProviderClass !== 'function') return null;
  try {
    return new ProviderClass(config);
  } catch (error) {
    loggerCall(logger, 'warn', `[MailServiceProvider] Could not initialize ${label} provider:`, error?.message || error);
    return null;
  }
}

function attachView(provider, view) {
  if (!provider || !view) return;
  try {
    if (typeof provider.views === 'function') provider.views(view);
    else if (typeof provider.viewEngine === 'function') provider.viewEngine(view);
  } catch {
    // ignore optional view adapter failures
  }
}

function attachProviderCommon(provider, { logger, metrics, dkim }) {
  if (!provider) return provider;
  try { if (logger && !provider.logger) provider.logger = logger; } catch {}
  try { if (metrics && !provider.metrics) provider.metrics = metrics; } catch {}
  try { if (dkim) provider._dkim = dkim; } catch {}
  return provider;
}

function pickDefaultProvider(settings, providers) {
  const preferred = settings.sandbox && providers.debug ? 'debug' : settings.defaultProvider;
  if (preferred && providers[preferred]) return preferred;

  if (process.env.GMAIL_CLIENT_ID && providers.gmail) return 'gmail';
  if ((process.env.MAILGUN_API_KEY || process.env.MG_KEY) && providers.mailgun) return 'mailgun';
  if (process.env.SENDGRID_API_KEY && providers.sendgrid) return 'sendgrid';
  if (process.env.POSTMARK_TOKEN && providers.postmark) return 'postmark';
  if (process.env.SPARKPOST_API_KEY && providers.sparkpost) return 'sparkpost';
  if ((process.env.AWS_ID || process.env.AWS_ACCESS_KEY_ID) && (process.env.AWS_SECRET || process.env.AWS_SECRET_ACCESS_KEY) && providers.ses) return 'ses';
  if ((process.env.SMTP_HOST || process.env.MAIL_SMTP_HOST) && providers.smtp) return 'smtp';
  if ((process.env.RESEND_KEY || process.env.RESEND_API_KEY) && providers.resend) return 'resend';
  if (process.env.MAIL_HTTP_ENDPOINT && providers.custom) return 'custom';

  const names = Object.keys(providers);
  return names.includes('debug') ? 'debug' : (names[0] || null);
}

function buildProviders(api, settings, logger, metrics, view, dkim) {
  const providers = {};
  const add = (name, ProviderClass, cfg, fallbackEnabled, aliases = []) => {
    const finalCfg = deepMerge({ name, dkim }, cfg || {});
    if (!enabledDriver(name, finalCfg, fallbackEnabled)) return;
    const provider = makeProvider(ProviderClass, finalCfg, logger, name);
    if (!provider) return;
    attachView(provider, view);
    attachProviderCommon(provider, { logger, metrics, dkim });
    providers[name] = provider;
    for (const alias of aliases) {
      if (!providers[alias]) providers[alias] = provider;
    }
  };

  const debugCfg = driverCfg(settings, 'debug', ['log', 'array', 'dummy', 'dummy_file']);
  add('debug', api.DebugProvider, {
    dir: envString('MAIL_DEBUG_DIR', debugCfg.dir || debugCfg.directory || path.join(process.cwd(), 'storage', 'mail', 'debug')),
    ...debugCfg,
  }, true);

  const mailgun = driverCfg(settings, 'mailgun', ['mg']);
  add('mailgun', api.MailgunProvider, {
    domain: envString('MAILGUN_DOMAIN', envString('MG_DOMAIN', mailgun.domain || '')),
    apiKey: envString('MAILGUN_API_KEY', envString('MG_KEY', mailgun.apiKey || mailgun.key || '')),
    region: envString('MAILGUN_REGION', envString('MG_REGION', mailgun.region || 'us')),
    ...mailgun,
  }, hasAny(mailgun.domain, mailgun.apiKey, process.env.MAILGUN_API_KEY, process.env.MG_KEY));

  const sendgrid = driverCfg(settings, 'sendgrid', ['send_grid']);
  add('sendgrid', api.SendGridProvider, {
    apiKey: envString('SENDGRID_API_KEY', sendgrid.apiKey || sendgrid.key || ''),
    ...sendgrid,
  }, hasAny(sendgrid.apiKey, process.env.SENDGRID_API_KEY));

  const smtp = driverCfg(settings, 'smtp', ['mail']);
  const smtpUser = envString('MAIL_SMTP_USER', envString('SMTP_USER', smtp.user || smtp.username || ''));
  const smtpPass = envString('MAIL_SMTP_PASS', envString('SMTP_PASS', smtp.pass || smtp.password || ''));
  add('smtp', api.SMTPProvider, {
    host: envString('MAIL_SMTP_HOST', envString('SMTP_HOST', smtp.host || '')),
    port: envInt('MAIL_SMTP_PORT', envInt('SMTP_PORT', toInt(smtp.port, 587))),
    secure: envBool('MAIL_SMTP_SECURE', envBool('SMTP_SECURE', parseBool(smtp.secure, false))),
    username: smtpUser,
    password: smtpPass,
    user: smtpUser,
    pass: smtpPass,
    auth: smtp.auth || (smtpUser || smtpPass ? { user: smtpUser, pass: smtpPass } : undefined),
    requireTLS: envBool('MAIL_SMTP_REQUIRE_TLS', parseBool(smtp.requireTLS, true)),
    rejectUnauthorized: envBool('MAIL_SMTP_REJECT_UNAUTHORIZED', parseBool(smtp.rejectUnauthorized, true)),
    ...smtp,
  }, hasAny(smtp.host, process.env.MAIL_SMTP_HOST, process.env.SMTP_HOST));

  const gmail = driverCfg(settings, 'gmail', ['google']);
  add('gmail', api.GmailProvider, {
    mode: envString('GMAIL_MODE', gmail.mode || 'api'),
    oauth: {
      clientId: envString('GMAIL_CLIENT_ID', gmail.oauth?.clientId || gmail.clientId || ''),
      clientSecret: envString('GMAIL_CLIENT_SECRET', gmail.oauth?.clientSecret || gmail.clientSecret || ''),
      refreshToken: envString('GMAIL_REFRESH_TOKEN', gmail.oauth?.refreshToken || gmail.refreshToken || ''),
      user: envString('GMAIL_USER', gmail.oauth?.user || gmail.user || ''),
    },
    ...gmail,
  }, hasAny(gmail.clientId, gmail.oauth?.clientId, process.env.GMAIL_CLIENT_ID));

  const ses = driverCfg(settings, 'ses', ['amazon', 'amazon_ses', 'aws']);
  add('ses', api.AmazonSESProvider, {
    region: envString('AWS_REGION', envString('MAIL_AWS_REGION', ses.region || 'us-east-1')),
    accessKeyId: envString('AWS_ID', envString('AWS_ACCESS_KEY_ID', ses.accessKeyId || ses.key || '')),
    secretAccessKey: envString('AWS_SECRET', envString('AWS_SECRET_ACCESS_KEY', ses.secretAccessKey || ses.secret || '')),
    sessionToken: envString('AWS_SESSION_TOKEN', ses.sessionToken || ''),
    ...ses,
  }, hasAny(ses.accessKeyId, ses.secretAccessKey, process.env.AWS_ACCESS_KEY_ID, process.env.AWS_ID));

  const sparkpost = driverCfg(settings, 'sparkpost', ['spark_post']);
  add('sparkpost', api.SparkPostProvider, {
    apiKey: envString('SPARKPOST_API_KEY', sparkpost.apiKey || sparkpost.key || ''),
    ...sparkpost,
  }, hasAny(sparkpost.apiKey, process.env.SPARKPOST_API_KEY));

  const postmark = driverCfg(settings, 'postmark');
  add('postmark', api.PostmarkProvider, {
    token: envString('POSTMARK_TOKEN', envString('POSTMARK_API_TOKEN', postmark.token || postmark.apiKey || '')),
    serverToken: envString('POSTMARK_SERVER_TOKEN', postmark.serverToken || postmark.token || postmark.apiKey || ''),
    ...postmark,
  }, hasAny(postmark.token, postmark.apiKey, process.env.POSTMARK_TOKEN));

  const msgraph = driverCfg(settings, 'msgraph', ['microsoft', 'microsoft_graph', 'graph']);
  add('msgraph', api.MicrosoftGraphProvider, {
    tenantId: envString('MSGRAPH_TENANT_ID', msgraph.tenantId || ''),
    clientId: envString('MSGRAPH_CLIENT_ID', msgraph.clientId || ''),
    clientSecret: envString('MSGRAPH_CLIENT_SECRET', msgraph.clientSecret || ''),
    user: envString('MSGRAPH_USER', msgraph.user || ''),
    ...msgraph,
  }, hasAny(msgraph.clientId, process.env.MSGRAPH_CLIENT_ID));

  const sendmail = driverCfg(settings, 'sendmail');
  add('sendmail', api.SendMailProvider, {
    path: envString('SENDMAIL_PATH', sendmail.path || '/usr/sbin/sendmail'),
    ...sendmail,
  }, parseBool(sendmail.enabled, false));

  const zoho = driverCfg(settings, 'zoho', ['zohomail']);
  add('zoho', api.ZohoMailProvider, {
    accountId: envString('ZOHO_ACCOUNT_ID', zoho.accountId || ''),
    accessToken: envString('ZOHO_ACCESS_TOKEN', zoho.accessToken || zoho.token || ''),
    ...zoho,
  }, hasAny(zoho.accessToken, process.env.ZOHO_ACCESS_TOKEN));

  const resend = driverCfg(settings, 'resend');
  add('resend', api.ResendProvider, {
    apiKey: envString('RESEND_API_KEY', envString('RESEND_KEY', resend.apiKey || resend.key || '')),
    ...resend,
  }, hasAny(resend.apiKey, process.env.RESEND_API_KEY, process.env.RESEND_KEY));

  const mandrill = driverCfg(settings, 'mandrill', ['mailchimp_transactional']);
  add('mandrill', api.MandrillProvider, {
    apiKey: envString('MANDRILL_API_KEY', mandrill.apiKey || mandrill.key || ''),
    ...mandrill,
  }, hasAny(mandrill.apiKey, process.env.MANDRILL_API_KEY));

  const custom = driverCfg(settings, 'custom', ['http']);
  add('custom', api.CustomProvider, {
    endpoint: envString('MAIL_HTTP_ENDPOINT', custom.endpoint || custom.url || ''),
    method: custom.method || 'POST',
    ...custom,
  }, hasAny(custom.endpoint, custom.url, process.env.MAIL_HTTP_ENDPOINT));

  return providers;
}

function applyMessageToBuilder(builder, message) {
  const msg = isPlainObject(message) ? message : {};

  if (msg.from) builder.from?.(msg.from, msg.fromName || msg.name);
  if (msg.sender) builder.sender?.(msg.sender);
  if (msg.replyTo || msg.reply_to) builder.replyTo?.(msg.replyTo || msg.reply_to);
  for (const to of asArray(msg.to)) builder.to?.(to);
  for (const cc of asArray(msg.cc)) builder.cc?.(cc);
  for (const bcc of asArray(msg.bcc)) builder.bcc?.(bcc);
  if (msg.subject !== undefined) builder.subject?.(msg.subject);
  if (msg.text !== undefined) builder.text?.(msg.text);
  if (msg.html !== undefined) builder.html?.(msg.html);

  const view = msg.view || msg.template;
  if (view) {
    if (typeof view === 'string') builder.view?.(view, msg.data || msg.context || {});
    else if (isPlainObject(view)) builder.view?.(view.name || view.view || view.template, view.data || msg.data || {});
  }

  if (msg.subjectView && typeof builder.subjectView === 'function') {
    if (typeof msg.subjectView === 'string') builder.subjectView(msg.subjectView, msg.data || {});
    else if (isPlainObject(msg.subjectView)) builder.subjectView(msg.subjectView.name, msg.subjectView.data || {});
  }

  if (msg.markdown && typeof builder.markdown === 'function') builder.markdown(msg.markdown, msg.data || {});
  if (msg.headers && typeof builder.headers === 'function') builder.headers(msg.headers);
  if (msg.list && typeof builder.list === 'function') builder.list(msg.list);
  if (msg.listUnsubscribe && typeof builder.listUnsubscribe === 'function') {
    const l = msg.listUnsubscribe;
    if (typeof l === 'string') builder.listUnsubscribe(l);
    else if (isPlainObject(l)) builder.listUnsubscribe(l.mailto || l.email || l.url, l.url, l.post);
  }
  for (const tag of asArray(msg.tags || msg.tag)) builder.tag?.(tag);
  if (msg.metadata && typeof builder.metadata === 'function') builder.metadata(msg.metadata);
  if (msg.priority && typeof builder.priority === 'function') builder.priority(msg.priority);
  if (msg.scheduleAt && typeof builder.scheduleAt === 'function') builder.scheduleAt(msg.scheduleAt);
  if (msg.idempotencyKey && typeof builder.idempotencyKey === 'function') builder.idempotencyKey(msg.idempotencyKey);

  for (const attachment of asArray(msg.attachments)) {
    if (!attachment) continue;
    if (attachment.stream && typeof builder.attachStream === 'function') {
      builder.attachStream(attachment.filename || attachment.name || 'attachment', attachment.stream, attachment.contentType, attachment);
    } else if (attachment.path && typeof builder.attachFile === 'function') {
      builder.attachFile(attachment.path, attachment.contentType, attachment);
    } else if (Array.isArray(builder._msg?.attachments)) {
      builder._msg.attachments.push(attachment);
    }
  }

  return builder;
}

function wrapBuilder(manager, builder) {
  if (!builder || builder.__rawnodeMailWrapped === true) return builder;

  const originalSend = typeof builder.send === 'function' ? builder.send.bind(builder) : null;
  const originalQueue = typeof builder.queue === 'function' ? builder.queue.bind(builder) : null;
  const originalPreview = typeof builder.preview === 'function' ? builder.preview.bind(builder) : null;
  const originalBulk = typeof builder.bulk === 'function' ? builder.bulk.bind(builder) : null;

  if (originalSend) {
    builder.send = async (cfg = {}) => {
      await manager.ready();
      return originalSend(cfg);
    };
  }
  if (originalQueue) {
    builder.queue = async (cfg = {}) => {
      await manager.ready();
      return originalQueue(cfg);
    };
  }
  if (originalPreview) {
    builder.preview = async (...args) => {
      await manager.ready();
      return originalPreview(...args);
    };
  }
  if (originalBulk) {
    builder.bulk = async (items, cfg = {}) => {
      await manager.ready();
      return originalBulk(items, cfg);
    };
  }

  Object.defineProperty(builder, '__rawnodeMailWrapped', {
    configurable: false,
    enumerable: false,
    value: true,
  });

  return builder;
}

export class RawNodeMailManager {
  constructor(app, settings, api, logger) {
    this.app = app;
    this.settings = settings;
    this.api = api;
    this.logger = logger || console;
    this._providers = {};
    this._queue = null;
    this._metrics = null;
    this._defaultProvider = null;
    this._dkim = null;
    this._ready = false;
    this._starting = null;
    this._closing = null;
    this._bootError = null;
    this.studio = null;
  }

  get readyState() {
    return this._ready;
  }

  get bootError() {
    return this._bootError;
  }

  get defaultProvider() {
    return this._defaultProvider;
  }

  providers() {
    return this._providers;
  }

  provider(name) {
    return this._providers[String(name || this._defaultProvider)] || null;
  }

  queue() {
    return this._queue;
  }

  metrics() {
    return this._metrics;
  }

  configure(options = {}) {
    if (options.defaultProvider && this._providers[options.defaultProvider]) this._defaultProvider = options.defaultProvider;
    if (Array.isArray(options.failover) && this._queue) this._queue._failover = options.failover.slice(0);
    if (typeof options.selectProvider === 'function' && this._queue) this._queue._selectProvider = options.selectProvider;
    if (options.dkim && isPlainObject(options.dkim)) {
      this._dkim = options.dkim;
      for (const provider of Object.values(this._providers)) {
        try { provider._dkim = options.dkim; } catch {}
      }
    }
    return this;
  }

  async start(options = {}) {
    if (this._ready) {
      this._applyQueueRuntime(options);
      return this;
    }
    if (this._starting) {
      await this._starting;
      this._applyQueueRuntime(options);
      return this;
    }

    this._starting = (async () => {
      if (this.settings.enabled === false) {
        loggerCall(this.logger, 'warn', '[MailServiceProvider] Mail provider is disabled by configuration.');
        return this;
      }

      this._dkim = await loadDkim(this.settings);
      const view = safeResolve(this.app, 'view');
      const metrics = this._makeMetrics();
      this._metrics = metrics;
      this._providers = buildProviders(this.api, this.settings, this.logger, metrics, view, this._dkim);
      this._defaultProvider = pickDefaultProvider(this.settings, this._providers);
      this._queue = this._makeQueue(options);

      this._bindQueueEvents();
      this._applyQueueRuntime(options);
      this._ready = true;
      this._bootError = null;

      await this._dispatch('mail:ready', {
        default: this._defaultProvider,
        providers: Object.keys(this._providers),
        queue: !!this._queue,
      });

      return this;
    })().catch((error) => {
      this._bootError = error;
      this._ready = false;
      throw error;
    }).finally(() => {
      this._starting = null;
    });

    return this._starting;
  }

  ready(options = {}) {
    return this.start(options);
  }

  _applyQueueRuntime(options = {}) {
    if (!this._queue) return;
    if (options.queueAutoStart === false) this._queue.pause?.('mail manager initialized without queue execution');
    else if (options.queueAutoStart === true) this._queue.resume?.();
  }

  builder(provider = undefined) {
    const Mail = this.api.Mail;
    if (!Mail || typeof Mail.create !== 'function') {
      throw new Error('[MailServiceProvider] RawNode Mail.create(...) is not available.');
    }

    const chosen = this.settings.sandbox && this._providers.debug
      ? 'debug'
      : (provider || this._defaultProvider || pickDefaultProvider(this.settings, this._providers));

    const builder = Mail.create({
      providers: this._providers,
      defaultProvider: chosen,
      queue: this._queue,
      hooks: {
        beforeValidate: async ({ message }) => {
          if (!message.from && this.settings.defaultFrom) {
            message.from = this.settings.defaultFromName
              ? `${this.settings.defaultFromName} <${this.settings.defaultFrom}>`
              : this.settings.defaultFrom;
          }
        },
      },
    });

    if (typeof builder.providerPolicy === 'function') builder.providerPolicy(this.settings.providerPolicy);
    if (this.settings.sandbox && typeof builder.sandbox === 'function') builder.sandbox(true);

    const view = safeResolve(this.app, 'view');
    if (view && typeof builder.views === 'function') builder.views(view);

    return wrapBuilder(this, builder);
  }

  using(name) {
    return this.builder(String(name || ''));
  }

  from(address, name) {
    return this.builder().from(address, name);
  }

  to(value, info) {
    return this.builder().to(value, info);
  }

  async send(messageOrMailable, cfg = {}) {
    await this.ready();
    const message = await this._resolveMailable(messageOrMailable);
    const builder = applyMessageToBuilder(this.builder(cfg.provider), message);
    return builder.send(cfg);
  }

  async queueMail(messageOrMailable, cfg = {}) {
    await this.ready();
    const message = await this._resolveMailable(messageOrMailable);
    const builder = applyMessageToBuilder(this.builder(cfg.provider), message);
    return builder.queue({ ...cfg, queue: true });
  }

  async later(delayMs, messageOrMailable, cfg = {}) {
    await this.ready();
    const message = await this._resolveMailable(messageOrMailable);
    const scheduleAt = Date.now() + toInt(delayMs, 0);
    const builder = applyMessageToBuilder(this.builder(cfg.provider), { ...message, scheduleAt });
    return builder.queue({ ...cfg, queue: true, scheduleAt });
  }

  async sendBatch(messages, cfg = {}) {
    await this.ready();
    const list = [];
    for (const item of asArray(messages)) {
      list.push(await this._resolveMailable(item));
    }

    if (this.api.Mailer && typeof this.api.Mailer === 'function') {
      try {
        const mailer = new this.api.Mailer({
          providers: this._providers,
          queue: this._queue,
          metrics: this._metrics,
          logger: this.logger,
          defaultProvider: cfg.provider || this._defaultProvider,
        });
        if (typeof mailer.sendBatch === 'function') return mailer.sendBatch(list, cfg);
      } catch {
        // Fall through to cooperative loop.
      }
    }

    const out = [];
    for (let i = 0; i < list.length; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      out.push(await this.send(list[i], cfg));
      if ((i & 31) === 31) await new Promise((resolve) => setImmediate(resolve));
    }
    return out;
  }

  async drain() {
    if (this._queue && typeof this._queue.drain === 'function') return this._queue.drain();
  }

  async close() {
    if (this._closing) return this._closing;

    this._closing = (async () => {
      await this._dispatch('mail:closing', { default: this._defaultProvider });
      const providers = Object.values(this._providers || {});
      if (this.studio && typeof this.studio.close === 'function') {
        try { await this.studio.close(); }
        catch (error) { loggerCall(this.logger, 'warn', '[MailServiceProvider] Mail Studio close failed:', error?.message || error); }
      }
      if (this._queue && typeof this._queue.close === 'function') {
        await this._queue.close({ drain: this._queue._paused !== true, timeoutMs: this.settings.closeTimeoutMs });
      }
      for (const provider of providers) {
        if (!provider || typeof provider.close !== 'function') continue;
        try {
          // eslint-disable-next-line no-await-in-loop
          await provider.close();
        } catch (error) {
          loggerCall(this.logger, 'warn', '[MailServiceProvider] Provider close failed:', error?.message || error);
        }
      }
      this._ready = false;
      await this._dispatch('mail:closed', { default: this._defaultProvider });
    })().finally(() => {
      this._closing = null;
    });

    return this._closing;
  }

  health() {
    const queueStats = this._queue && typeof this._queue.stats === 'function' ? this._queue.stats() : null;
    const providers = {};
    for (const [name, provider] of Object.entries(this._providers || {})) {
      if (providers[name]) continue;
      providers[name] = {
        ready: provider?.ready !== false,
        name: provider?.name || name,
        capabilities: typeof provider?.capabilities === 'function' ? provider.capabilities() : undefined,
      };
    }

    return {
      service: 'mail',
      status: this.settings.enabled === false ? 'disabled' : (this._bootError ? 'error' : 'ok'),
      enabled: this.settings.enabled !== false,
      ready: this._ready,
      default: this._defaultProvider,
      sandbox: this.settings.sandbox === true,
      providers,
      queue: queueStats,
      bootError: this._bootError ? { name: this._bootError.name, message: this._bootError.message, code: this._bootError.code } : null,
      checkedAt: new Date().toISOString(),
    };
  }

  metricsSnapshot() {
    const queue = this._queue && typeof this._queue.stats === 'function' ? this._queue.stats() : null;
    const metrics = this._metrics && typeof this._metrics.snapshot === 'function' ? this._metrics.snapshot() : null;
    return { queue, metrics };
  }

  prometheus() {
    if (this._metrics && typeof this._metrics.exposePrometheus === 'function') return this._metrics.exposePrometheus();
    return '';
  }

  _makeMetrics() {
    if (this.settings.metrics.enabled === false) return null;
    const MetricsTracker = this.api.MetricsTracker;
    if (typeof MetricsTracker !== 'function') return null;
    try {
      const metrics = new MetricsTracker({ labels: { service: 'mail', ...this.settings.metrics.labels } });
      if (typeof metrics.use === 'function' && this.settings.metrics.sink) metrics.use(this.settings.metrics.sink);
      if (typeof metrics.startEventLoopLagProbe === 'function') metrics.startEventLoopLagProbe();
      return metrics;
    } catch (error) {
      loggerCall(this.logger, 'warn', '[MailServiceProvider] Metrics initialization failed:', error?.message || error);
      return null;
    }
  }

  _makeQueue(options = {}) {
    if (this.settings.queue.enabled === false) return null;
    const Queue = this.api.MailJobQueue;
    if (typeof Queue !== 'function') return null;

    try {
      const queue = new Queue({
        providers: this._providers,
        concurrency: this.settings.concurrency,
        failover: this.settings.failover,
        selectProvider: ({ message } = {}) => pickDefaultProvider(this.settings, this._providers) || message?.provider || null,
        maxQueue: this.settings.queue.maxQueue,
        maxInflight: this.settings.queue.maxInflight,
        store: this.settings.queue.store,
        retry: this.settings.queue.retry,
        tenant: this.settings.queue.tenant,
        autoStart: options.queueAutoStart !== false,
        metrics: this._metrics,
        logger: this.logger,
      });

      if (typeof queue.enqueue === 'function') return queue;
      loggerCall(this.logger, 'warn', '[MailServiceProvider] Exported MailJobQueue does not expose enqueue(); queue binding disabled.');
      return null;
    } catch (error) {
      loggerCall(this.logger, 'warn', '[MailServiceProvider] Queue initialization failed:', error?.message || error);
      return null;
    }
  }

  _bindQueueEvents() {
    const queue = this._queue;
    if (!queue || typeof queue.on !== 'function') return;

    const forward = (eventName) => {
      queue.on(eventName, (...args) => {
        this._dispatch(`mail:queue:${eventName}`, { args }).catch(() => {});
      });
    };

    for (const eventName of ['enqueued', 'scheduled', 'dispatch', 'ack', 'nack', 'retry', 'dead-letter', 'provider-limit', 'error', 'drain', 'idle', 'saturated']) {
      forward(eventName);
    }
  }

  async _resolveMailable(input) {
    if (!input) return {};
    if (typeof input === 'function') return this._resolveMailable(new input());

    if (this.studio?.canResolve?.(input)) {
      return await this.studio.prepareMessage(input);
    }

    if (typeof input.envelope === 'function' || typeof input.content === 'function' || typeof input.attachments === 'function') {
      const envelope = typeof input.envelope === 'function' ? await input.envelope() : {};
      const content = typeof input.content === 'function' ? await input.content() : {};
      const attachments = typeof input.attachments === 'function' ? await input.attachments() : undefined;
      const metadata = typeof input.metadata === 'function' ? await input.metadata() : undefined;
      return {
        ...(isPlainObject(envelope) ? envelope : {}),
        ...(isPlainObject(content) ? content : {}),
        ...(attachments !== undefined ? { attachments } : {}),
        ...(metadata !== undefined ? { metadata } : {}),
      };
    }

    if (typeof input.toJSON === 'function') return input.toJSON();
    return input;
  }

  async _dispatch(name, payload = {}) {
    const events = safeResolve(this.app, 'events');
    if (!events || typeof events.dispatch !== 'function') return;
    try {
      await Promise.resolve(events.dispatch(name, payload));
    } catch (error) {
      loggerCall(this.logger, 'debug', `[MailServiceProvider] event dispatch '${name}' failed:`, error?.message || error);
    }
  }
}

export class MailServiceProvider {
  static dependencies = ['app'];
  static priority = 20;
  static provides = [
    'mail',
    'mailer',
    'mail.manager',
    'mail.queue',
    'mail.providers',
    'mail.metrics',
    'mail.health',
    'mail.settings',
    'mail.center',
    'mail.mailbox',
    'mail.dispatch',
    'mail.inbound',
    'mail.uploads',
    'mail.realtime',
    'mail.realtime.tickets',
    'mail.studio',
    'mail.studio.registry',
    'mail.studio.renderer',
    'mail.studio.preview',
    'mail.studio.generator',
    'mail.studio.queue',
    'mail.studio.dns',
    'mail.studio.suppressions',
    'mail.studio.deliverability',
    'mail.studio.events',
  ];

  constructor(app) {
    this.app = app;
    this._api = null;
    this._settings = null;
    this._manager = null;
    this._studio = null;
    this._studioCommands = null;
  }

  register() {
    const app = this.app;
    const config = safeResolve(app, 'config');
    const logger = resolveLogger(app);
    const settings = resolveMailSettings(config, app);
    const api = resolveMailApi();
    const manager = new RawNodeMailManager(app, settings, api, logger);

    this._api = api;
    this._settings = settings;
    this._manager = manager;


    bindSingleton(app, 'mail.center', () => new MailCenterService({
  mail: safeResolve(app, 'mail.manager') || safeResolve(app, 'mail'),
  storage: safeResolve(app, 'storage'),
  events: safeResolve(app, 'events'),
  ws: safeResolve(app, 'ws') || safeResolve(app, 'websocket'),
  cache: safeResolve(app, 'cache'),
  logger: safeResolve(app, 'logger', console),
}));

bindSingleton(this.app, 'mail.mailbox', () => this.app.resolve('mail.center').mailbox);
bindSingleton(this.app, 'mail.dispatch', () => this.app.resolve('mail.center').dispatch);
bindSingleton(this.app, 'mail.inbound', () => this.app.resolve('mail.center').inbound);
bindSingleton(this.app, 'mail.uploads', () => this.app.resolve('mail.center').uploads);
bindSingleton(this.app, 'mail.realtime', () => this.app.resolve('mail.center').realtime);
bindSingleton(this.app, 'mail.realtime.tickets', () => this.app.resolve('mail.center').tickets);

    bindSingleton(app, 'mail.manager', () => manager);
    bindSingleton(app, 'mail', () => manager);
    bindSingleton(app, 'mailer', () => manager);
    bindSingleton(app, 'mail.queue', () => manager.queue());
    bindSingleton(app, 'mail.providers', () => manager.providers());
    bindSingleton(app, 'mail.metrics', () => manager.metrics());
    bindSingleton(app, 'mail.health', () => ({ check: () => manager.health() }));
    bindSingleton(app, 'mail.settings', () => redact(settings));

    bindSingleton(app, 'Mail', () => api.Mail);
    bindSingleton(app, 'Mailer', () => api.Mailer);
    bindSingleton(app, 'MailJobQueue', () => api.MailJobQueue);
    bindSingleton(app, 'MailProvider', () => api.Provider);

    const Studio = api.Studio;
    if (settings.studio?.enabled !== false) {
      if (!Studio || typeof Studio.createMailStudio !== 'function') {
        const error = new Error('[MailServiceProvider] RawNode Mail Studio is enabled but its runtime export is unavailable.');
        error.code = 'MAIL_STUDIO_RUNTIME_MISSING';
        if (settings.failFast) throw error;
        loggerCall(logger, 'warn', error.message);
      } else {
        const studio = Studio.createMailStudio({
          app,
          root: app?.rootPath || app?.basePath || process.cwd(),
          mailManager: manager,
          view: null,
          events: null,
          logger,
          api,
          enterprise: api.Enterprise,
          generation: safeResolve(app, 'console.generation') || safeResolve(app, 'generation.manager'),
          mailCenter: null,
          config: {
            ...settings,
            studio: settings.studio,
            webhooks: settings.webhooks,
            deliverability: settings.deliverability,
            suppression: settings.suppression,
          },
        });

        manager.studio = studio;
        this._studio = studio;

        bindInstance(app, 'mail.studio', studio);
        bindSingleton(app, 'mail.studio.registry', () => studio.registry);
        bindSingleton(app, 'mail.studio.renderer', () => studio.renderer);
        bindSingleton(app, 'mail.studio.preview', () => studio.previewManager);
        bindSingleton(app, 'mail.studio.generator', () => studio.generator);
        bindSingleton(app, 'mail.studio.queue', () => studio.queueOps);
        bindSingleton(app, 'mail.studio.dns', () => studio.dns);
        bindSingleton(app, 'mail.studio.suppressions', () => studio.suppressions);
        bindSingleton(app, 'mail.studio.deliverability', () => studio.deliverability);
        bindSingleton(app, 'mail.studio.events', () => studio.eventBridge);

        this._studioCommands = Studio.registerMailStudioCommands?.(app, studio) || null;
        for (const key of MailServiceProvider.provides.filter((value) => value.startsWith('mail.studio'))) {
          tagBinding(app, key, 'mail', 'mail.studio');
        }
      }
    }

    applyContainerAlias(app, 'Mail', 'mail');
    applyContainerAlias(app, 'Mailer', 'mailer');

    defineAppHelper(app, 'mail', (provider = undefined) => manager.builder(provider));
    defineAppHelper(app, 'mailer', () => manager);
    defineAppHelper(app, 'mailStudio', () => this._studio || safeResolve(app, 'mail.studio'));

    return manager;
  }

  async boot(context = {}) {
    const manager = this._manager || safeResolve(this.app, 'mail.manager');
    const startBackground = context.startBackground ?? allowsBackgroundAutoStart(this.app);
    if (!manager) return;

    if (this._settings?.enabled === false) {
      loggerCall(resolveLogger(this.app), 'warn', '[MailServiceProvider] Disabled by configuration.');
      return;
    }

    if (this._settings?.eagerBoot === false || !startBackground) {
      //loggerCall(resolveLogger(this.app), 'info', '[MailServiceProvider] Mail remains lazy for this invocation.');
      return;
    }

    try {
      await withTimeout(manager.start(), this._settings.bootTimeoutMs, 'RawNode Mail boot');
      // loggerCall(resolveLogger(this.app), 'info', '[MailServiceProvider] Ready', {
      //   default: manager.defaultProvider,
      //   providers: Object.keys(manager.providers()),
      //   queue: !!manager.queue(),
      //   sandbox: this._settings.sandbox === true,
      // });
    } catch (error) {
      loggerCall(resolveLogger(this.app), 'error', '[MailServiceProvider] Boot failed:', error);
      if (this._settings?.failFast !== false) throw error;
    }
  }

  async teardown() {
    const manager = this._manager || safeResolve(this.app, 'mail.manager');
    if (!manager || typeof manager.close !== 'function') return;

    try {
      await withTimeout(manager.close(), this._settings?.closeTimeoutMs || 10_000, 'RawNode Mail close');
    } catch (error) {
      loggerCall(resolveLogger(this.app), 'warn', '[MailServiceProvider] Close failed:', error?.message || error);
    }
  }
}

export default MailServiceProvider;
