'use strict';

const { validateMailConfig } = require('./config_validator');

class MailOps {
  constructor({ mailer = null, queue = null, metrics = null, suppression = null, deliverability = null, config = null } = {}) {
    this.mailer = mailer;
    this.queue = queue || mailer?._queue || mailer?.queue || null;
    this.metrics = metrics || mailer?.metrics || null;
    this.suppression = suppression || null;
    this.deliverability = deliverability || null;
    this.config = config || {};
  }

  async health() {
    const mailerHealth = typeof this.mailer?.health === 'function' ? await this.mailer.health() : null;
    const queueStats = typeof this.queue?.stats === 'function' ? await this.queue.stats() : null;
    const suppressionCount = typeof this.suppression?.list === 'function' ? (await this.suppression.list()).length : null;

    return {
      ok: true,
      mailer: mailerHealth,
      queue: queueStats,
      suppression: suppressionCount == null ? null : { count: suppressionCount },
    };
  }

  async metricsText() {
    if (this.metrics && typeof this.metrics.exposePrometheus === 'function') return this.metrics.exposePrometheus();
    if (this.queue && typeof this.queue.cli === 'function') {
      const cli = this.queue.cli();
      if (cli && cli['metrics:prometheus']) return cli['metrics:prometheus']();
    }
    return '';
  }

  async doctor() {
    const cfg = validateMailConfig(this.config || {});
    const health = await this.health().catch((err) => ({ ok: false, error: err.message }));
    return { ...cfg, health };
  }

  async queueStats() {
    if (typeof this.queue?.stats === 'function') return this.queue.stats();
    return null;
  }

  async listSuppressions() {
    if (typeof this.suppression?.list !== 'function') return [];
    return this.suppression.list();
  }
}

function registerOpsRoutes(router, ops, options = {}) {
  if (!router || !ops) return false;
  const prefix = options.prefix || '/mail';

  const sendJson = (res, status, body) => {
    if (res.status && res.json) return res.status(status).json(body);
    res.statusCode = status;
    res.setHeader?.('content-type', 'application/json; charset=utf-8');
    res.end?.(JSON.stringify(body));
  };

  const get = typeof router.get === 'function' ? router.get.bind(router) : null;
  if (!get) return false;

  get(`${prefix}/health`, async (_req, res) => sendJson(res, 200, await ops.health()));
  get(`${prefix}/queue`, async (_req, res) => sendJson(res, 200, await ops.queueStats()));
  get(`${prefix}/doctor`, async (_req, res) => sendJson(res, 200, await ops.doctor()));
  get(`${prefix}/suppressions`, async (_req, res) => sendJson(res, 200, await ops.listSuppressions()));
  get(`${prefix}/metrics`, async (_req, res) => {
    const text = await ops.metricsText();
    if (res.setHeader) res.setHeader('content-type', 'text/plain; version=0.0.4; charset=utf-8');
    res.end?.(text);
  });

  return true;
}

module.exports = {
  MailOps,
  registerOpsRoutes,
};
