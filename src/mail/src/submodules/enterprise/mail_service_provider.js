'use strict';

const Mailer = require('../mailer');
const Mail = require('../mail');
const MetricsTracker = require('../metrics');
const { createSuppressionStore } = require('./suppression_store');
const { DeliverabilityManager } = require('./deliverability_manager');
const { WebhookPipeline } = require('./webhook_pipeline');
const { MailOps, registerOpsRoutes } = require('./ops');
const { withTenancy } = require('./tenant_context');

function safeResolve(app, key, fallback = null) {
  try { return app?.resolve?.(key); } catch { return fallback; }
}

function configGet(config, key, fallback) {
  try {
    if (config && typeof config.get === 'function') {
      const v = config.get(key);
      return v === undefined ? fallback : v;
    }
  } catch {}

  if (!key) return fallback;
  const parts = String(key).split('.');
  let cur = config;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return fallback;
    cur = cur[part];
  }
  return cur === undefined ? fallback : cur;
}

class MailServiceProvider {
  static dependencies = ['app'];
  static priority = 12;

  constructor(app) {
    this.app = app;
    this._routesRegistered = false;
  }

  register() {
    const app = this.app;

    app.singleton?.('mail.metrics', () => new MetricsTracker({ labels: { comp: 'mail' } }));

    app.singleton?.('mail.suppression', () => {
      const cfg = safeResolve(app, 'config');
      const mailCfg = configGet(cfg, 'mail', {});
      const supCfg = mailCfg.suppression || {};
      const store = createSuppressionStore({ type: supCfg.driver || supCfg.type || 'memory', ...(supCfg || {}) });
      store.init?.();
      return store;
    });

    app.singleton?.('mail.deliverability', () => {
      const cfg = safeResolve(app, 'config');
      const mailCfg = configGet(cfg, 'mail', {});
      return new DeliverabilityManager({
        ...(mailCfg.deliverability || {}),
        suppression: safeResolve(app, 'mail.suppression'),
        metrics: safeResolve(app, 'mail.metrics'),
        events: safeResolve(app, 'events'),
        logger: safeResolve(app, 'logger', console),
      });
    });

    app.singleton?.('mailer', () => {
      const cfg = safeResolve(app, 'config');
      const mailCfg = configGet(cfg, 'mail', {});
      const metrics = safeResolve(app, 'mail.metrics');
      const deliverability = safeResolve(app, 'mail.deliverability');
      const mailer = new Mailer({
        ...(mailCfg.mailer || mailCfg || {}),
        metrics,
        logger: safeResolve(app, 'logger', console),
        deliverability,
        suppression: safeResolve(app, 'mail.suppression'),
      });
      return withTenancy(mailer);
    });

    app.singleton?.('mail', () => {
      const mailer = safeResolve(app, 'mailer');
      const facade = Mail.create ? Mail.create({ queue: mailer?._queue || null }) : new Mail({ queue: mailer?._queue || null });
      facade.mailer = mailer;
      return facade;
    });

    app.singleton?.('mail.webhooks', () => {
      const cfg = safeResolve(app, 'config');
      const mailCfg = configGet(cfg, 'mail', {});
      return new WebhookPipeline({
        config: mailCfg.webhooks || {},
        suppression: safeResolve(app, 'mail.suppression'),
        status: safeResolve(app, 'mail.status'),
        events: safeResolve(app, 'events'),
        logger: safeResolve(app, 'logger', console),
      });
    });

    app.singleton?.('mail.ops', () => {
      const cfg = safeResolve(app, 'config');
      return new MailOps({
        mailer: safeResolve(app, 'mailer'),
        metrics: safeResolve(app, 'mail.metrics'),
        suppression: safeResolve(app, 'mail.suppression'),
        deliverability: safeResolve(app, 'mail.deliverability'),
        config: configGet(cfg, 'mail', {}),
      });
    });
  }

  async boot() {
    const app = this.app;
    const cfg = safeResolve(app, 'config');
    const mailCfg = configGet(cfg, 'mail', {});

    await safeResolve(app, 'mail.suppression')?.init?.();

    if (mailCfg.ops?.routes?.enabled === true && !this._routesRegistered) {
      const router = safeResolve(app, 'router');
      const ops = safeResolve(app, 'mail.ops');
      this._routesRegistered = registerOpsRoutes(router, ops, mailCfg.ops.routes || {});
    }

    await safeResolve(app, 'events')?.dispatch?.('mail:ready');
  }

  async teardown() {
    await safeResolve(this.app, 'mailer')?.close?.();
    await safeResolve(this.app, 'mail.suppression')?.close?.();
  }
}

module.exports = {
  MailServiceProvider,
};
