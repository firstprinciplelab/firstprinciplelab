'use strict';

const DEFAULT_NAMESPACES = Object.freeze({
  general: { label: 'General', description: 'Framework entrypoints and general-purpose commands', order: -1000 },
  app: { label: 'Application', description: 'Application diagnostics and lifecycle', order: 10 },
  assets: { label: 'Assets', description: 'Asset publishing, compilation, and watch workflows', order: 20 },
  axios: { label: 'HTTP Client', description: 'Outbound HTTP client management', order: 30 },
  bson: { label: 'BSON', description: 'BSON diagnostics, fixtures, and tooling', order: 40 },
  cache: { label: 'Cache', description: 'Cache stores, invalidation, warming, and diagnostics', order: 50 },
  clear: { label: 'Clear', description: 'Compatibility cache-clearing commands', order: 55 },
  colors: { label: 'Colors', description: 'Terminal styling, capabilities, and diagnostics', order: 60 },
  command: { label: 'Commands', description: 'Command discovery, search, inspection, and graphing', order: 70 },
  config: { label: 'Configuration', description: 'Configuration management and diagnostics', order: 80 },
  console: { label: 'Console', description: 'Console lifecycle, navigation, audit, and control plane', order: 90 },
  container: { label: 'Container', description: 'IoC container diagnostics and service resolution', order: 100 },
  db: { label: 'Database', description: 'Database compatibility commands', order: 110 },
  editor: { label: 'Editor', description: 'RawNode Editor documents, history, and realtime operations', order: 120 },
  env: { label: 'Environment', description: 'Environment files, auditing, migration, and verification', order: 130 },
  events: { label: 'Events', description: 'Events, jobs, outbox, workflows, and projections', order: 140 },
  faker: { label: 'Faker', description: 'Synthetic data generation and diagnostics', order: 150 },
  frontend: { label: 'Frontend Studio', description: 'Applications, pages, layouts, components, UI systems, manifests, SSR, hydration, and SDSPA', order: 160 },
  reactive: { label: 'Reactive Runtime', description: 'rawnode-reactive runtime, directives, components, security, metrics, and diagnostics', order: 161 },
  fs: { label: 'Filesystem', description: 'RawNode filesystem operations', order: 170 },
  hash: { label: 'Hash', description: 'Hashing, password, and cryptographic diagnostics', order: 180 },
  http: { label: 'HTTP', description: 'HTTP runtime, routing, and diagnostics', order: 190 },
  jwt: { label: 'JWT', description: 'JWT inspection, signing, and verification', order: 200 },
  live: { label: 'Live', description: 'Server-authoritative Live components and operations', order: 210 },
  mail: { label: 'Mail Studio', description: 'Mailables, templates, previews, delivery, and operations', order: 220 },
  make: { label: 'Code Generation', description: 'Application, module, and resource scaffolding', order: 230 },
  mongo: { label: 'RawMongo', description: 'MongoDB, migrations, schemas, models, and diagnostics', order: 240 },
  payment: { label: 'Payment Studio', description: 'Payment definitions, receipts, reconciliation, and operations', order: 250 },
  phone: { label: 'Phone Studio', description: 'Phone messages, delivery, verification, and inbound workflows', order: 260 },
  pm: { label: 'Process Manager', description: 'Process management, supervision, and diagnostics', order: 270 },
  provider: { label: 'Providers', description: 'Service-provider inspection and lifecycle', order: 280 },
  recipe: { label: 'Recipes', description: 'Reusable operational command recipes', order: 290 },
  redis: { label: 'Redis', description: 'Redis connections, streams, pub/sub, and diagnostics', order: 300 },
  route: { label: 'Routes', description: 'Route inspection, caching, and diagnostics', order: 310 },
  routes: { label: 'Routes', description: 'Route inspection, caching, and diagnostics', order: 311 },
  schedule: { label: 'Scheduler', description: 'Scheduled commands and worker operations', order: 320 },
  scope: { label: 'Scopes', description: 'Request and service-scope diagnostics', order: 330 },
  session: { label: 'Sessions', description: 'Session storage, cleanup, and diagnostics', order: 340 },
  storage: { label: 'Storage', description: 'Filesystem disks, links, and storage diagnostics', order: 350 },
  tcp: { label: 'TCP', description: 'TCP runtime and protocol diagnostics', order: 360 },
  tenant: { label: 'Tenancy', description: 'Multi-tenant command execution and diagnostics', order: 370 },
  test: { label: 'Testing', description: 'RawNode test execution, coverage, and diagnostics', order: 380 },
  udp: { label: 'UDP', description: 'UDP runtime, secrets, and diagnostics', order: 390 },
  unified: { label: 'Unified Server', description: 'Unified HTTP, WebSocket, TCP, and UDP runtime', order: 400 },
  validator: { label: 'Validator', description: 'Validation rules, schemas, and diagnostics', order: 410 },
  view: { label: 'View', description: 'RNV views, Markdown, manifests, cache, and diagnostics', order: 420 },
  websocket: { label: 'WebSocket', description: 'WebSocket runtime and diagnostics', order: 430 },
  ws: { label: 'WebSocket', description: 'WebSocket runtime and diagnostics', order: 431 },
});

function cleanName(value) {
  return String(value ?? '').trim().toLowerCase().replace(/^:+|:+$/g, '');
}

function title(value) {
  return String(value || '')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function normalizeRecord(name, metadata = {}, fallbackOrder = 10_000) {
  const normalized = cleanName(name || metadata.name);
  if (!normalized) throw new TypeError('Console namespace name is required.');
  const source = metadata && typeof metadata === 'object' ? metadata : {};
  return Object.freeze({
    name: normalized,
    label: String(source.label || source.title || title(normalized)),
    description: String(source.description || `${title(normalized)} commands`),
    order: Number.isFinite(Number(source.order)) ? Number(source.order) : fallbackOrder,
    hidden: source.hidden === true,
    owner: source.owner || null,
    metadata: Object.freeze({ ...(source.metadata || {}) }),
  });
}

export class NamespaceRegistry {
  constructor(options = {}) {
    this.duplicatePolicy = String(options.duplicatePolicy || 'replace').toLowerCase();
    this.records = new Map();
    this.revision = 0;

    if (options.builtins !== false) {
      for (const [name, metadata] of Object.entries(DEFAULT_NAMESPACES)) {
        this.register(name, { ...metadata, owner: 'rawnode.console' }, { replace: true });
      }
    }

    for (const [name, metadata] of Object.entries(options.namespaces || {})) {
      this.register(name, metadata, { replace: true });
    }
  }

  register(name, metadata = {}, options = {}) {
    if (name && typeof name === 'object' && !Array.isArray(name)) {
      metadata = name;
      name = metadata.name;
    }
    const record = normalizeRecord(name, metadata);
    const existing = this.records.get(record.name);
    const replace = options.replace === true || this.duplicatePolicy === 'replace' || !existing;
    if (existing && !replace) {
      if (this.duplicatePolicy === 'error') throw new Error(`Console namespace [${record.name}] is already registered.`);
      return existing;
    }
    this.records.set(record.name, record);
    this.revision++;
    return record;
  }

  registerMany(values = [], options = {}) {
    if (values && !Array.isArray(values) && typeof values === 'object') {
      for (const [name, metadata] of Object.entries(values)) this.register(name, metadata, options);
      return this;
    }
    for (const value of values || []) {
      if (!value) continue;
      this.register(value.name || value.namespace, value, options);
    }
    return this;
  }

  has(name) { return this.records.has(cleanName(name)); }

  get(name, options = {}) {
    const normalized = cleanName(name);
    const existing = this.records.get(normalized);
    if (existing) return existing;
    if (options.infer === false || !normalized) return null;
    return normalizeRecord(normalized, {}, 10_000);
  }

  list(options = {}) {
    const includeHidden = options.includeHidden === true;
    return [...this.records.values()]
      .filter((record) => includeHidden || !record.hidden)
      .sort((left, right) => left.order - right.order || left.label.localeCompare(right.label))
      .map((record) => ({ ...record, metadata: { ...record.metadata } }));
  }

  toJSON() { return { revision: this.revision, namespaces: this.list({ includeHidden: true }) }; }
}

export { DEFAULT_NAMESPACES };
export default NamespaceRegistry;
