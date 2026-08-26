'use strict';

import { mergeOptions } from './defaults.js';
import { RandomEngine } from './RandomEngine.js';
import { DatasetRegistry } from './DatasetRegistry.js';
import { BoundedCache } from './BoundedCache.js';
import { FakerMemoizer } from './Memoizer.js';
import { UniqueRegistry } from './UniqueRegistry.js';
import { FakerMetrics } from './Metrics.js';
import { FakerEventHub } from './EventHub.js';
import { CustomGeneratorRegistry } from './CustomGeneratorRegistry.js';
import { FakerConfigurationError, FakerSafetyError } from './errors.js';
import {
  ensureNotAborted,
  hashText,
  immediate,
  isPlainObject,
  normalizeCount,
  resolveCallable,
  slugify,
  stableStringify,
  structuredCloneSafe,
} from './utils.js';
import {
  createNameDomain,
  createAddressDomain,
  createInternetDomain,
  createPhoneDomain,
  createLoremDomain,
  createDateDomain,
  createBusinessDomain,
  createFinanceDomain,
  createRandomDomain,
  createDataTypeDomain,
  createCommerceDomain,
  createAuthDomain,
  createContentDomain,
  createLogisticsDomain,
  createAnalyticsDomain,
  createSystemDomain,
  createIotDomain,
  createProfileDomain,
} from '../domains/index.js';
import { FakerSchema, field } from '../schema/Schema.js';
import { SchemaRegistry } from '../schema/SchemaRegistry.js';
import { FactoryRegistry } from '../factory/FactoryRegistry.js';
import { ScenarioRegistry } from '../scenario/ScenarioRegistry.js';
import { registerBuiltinScenarios } from '../scenario/builtins.js';
import { FakerFactory } from '../factory/Factory.js';
import { createFakerStream } from '../stream/FakerReadable.js';
import { exportStream } from '../stream/exporters.js';

function makeUuidApi(faker) {
  const uuid = (options = {}) => faker.randomEngine.uuid(options);
  uuid.v4 = uuid;
  uuid.uuid4 = uuid;
  uuid.generate = uuid;
  uuid.id = uuid;
  uuid.slug = (length = 10) => faker.random.string(length, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  uuid.uSlug = (username, separator = '-', userId = uuid()) => `${slugify(username, separator)}${separator}${hashText(userId, 10)}`;
  uuid.u4Slug = uuid.uSlug;
  uuid.slugify = (name = 'synthetic-record', separator = '-', id = uuid()) => `${slugify(name, separator)}${separator}${hashText(id, 15)}`;
  uuid.eSlug = uuid.slugify;
  uuid.sSlug = (name = 'synthetic-record', separator = '-', id = uuid()) => `${slugify(name, separator)}${separator}${id}`;
  uuid.uSlugify = uuid.sSlug;
  return Object.freeze(uuid);
}

function makeHelpers(faker) {
  return Object.freeze({
    randomInt: (...args) => faker.random.int(...args),
    randomFloat: (...args) => faker.random.float(...args),
    randomChoice: (...args) => faker.random.choice(...args),
    randomString: (...args) => faker.random.string(...args),
    arrayElement: (...args) => faker.random.choice(...args),
    shuffle: (...args) => faker.random.shuffle(...args),
    slugify,
  });
}

function normalizeSource(faker, source) {
  if (source instanceof FakerSchema) return (context) => source.generate(faker, context);
  if (source instanceof FakerFactory) return (context) => source._makeOneSync(context.index ?? 0, context.overrides || {});
  if (typeof source === 'string') {
    const callable = resolveCallable(faker, source);
    if (!callable) throw new FakerConfigurationError(`No faker generator exists at "${source}".`);
    return (context) => callable(...(context.args || []));
  }
  if (typeof source === 'function') return source;
  if (isPlainObject(source)) {
    const schema = new FakerSchema('InlineSchema', source, { strict: true });
    return (context) => schema.generate(faker, context);
  }
  throw new FakerConfigurationError('Generator source must be a method path, function, schema, factory, or schema object.');
}

function registerBuiltinSchemas(faker) {
  faker.schema.define('User', {
    id: field.uuid(),
    firstName: field.custom(() => faker.name.firstName(), { kind: 'string' }),
    lastName: field.custom(() => faker.name.lastName(), { kind: 'string' }),
    fullName: field.computed(['firstName', 'lastName'], ({ record }) => `${record.firstName} ${record.lastName}`),
    email: field.email(({ record }) => faker.internet.email(record)).unique({ scope: 'schema:user:email' }),
    username: field.custom(({ record }) => faker.internet.username(record), { kind: 'string' }).unique({ scope: 'schema:user:username' }),
    role: field.enum(faker.dataset('roles', { required: false }) || ['user']),
    createdAt: field.custom(() => faker.date.past({ years: 5 }), { kind: 'date' }),
  }, { strict: true, builtin: true });

  faker.schema.define('Product', {
    id: field.uuid(),
    sku: field.custom(() => faker.commerce.sku(), { kind: 'string' }).unique({ scope: 'schema:product:sku' }),
    name: field.custom(() => faker.commerce.productName(), { kind: 'string' }),
    price: field.float({ min: 5, max: 2_000, decimals: 2 }),
    currency: field.custom(() => faker.finance.currencyCode(), { kind: 'string' }),
    active: field.boolean({ probability: 0.9 }),
  }, { strict: true, builtin: true });
}

function registerBuiltinFactories(faker) {
  const user = faker.factory.define('User', () => faker.profile.user(), {
    builtin: true,
    states: {
      admin: () => ({ role: 'admin', permissions: faker.dataset('permissions', { required: false }) || [] }),
      unverified: { verified: false },
      verified: { verified: true },
    },
  });

  faker.factory.define('Customer', () => faker.profile.customer(), { builtin: true });
  faker.factory.define('Employee', () => faker.profile.employee(), { builtin: true });
  faker.factory.define('Product', () => faker.commerce.product(), {
    builtin: true,
    states: { inactive: { active: false }, outOfStock: { inventory: 0 } },
  });
  faker.factory.define('Order', () => faker.commerce.order(), {
    builtin: true,
    states: {
      paid: { status: 'paid' },
      pending: { status: 'pending' },
      cancelled: { status: 'cancelled' },
    },
  });
  faker.factory.define('Article', () => faker.content.article(), {
    builtin: true,
    states: { draft: { status: 'draft', publishedAt: null }, published: { status: 'published' } },
  });

  return user;
}

/**
 * RawNode Synthetic Data Engine.
 * Instance-safe, deterministic, locale-aware, schema-driven, stream-capable.
 */
export class Faker {
  constructor(options = {}) {
    this.options = mergeOptions(options);
    this.locale = this.options.locale;
    this.tenant = this.options.tenant ?? null;
    this.persistence = options.persistence || null;
    this.closed = false;

    const configuredNow = options.now ?? options.referenceDate;
    const deterministicAnchor = new Date('2026-01-01T00:00:00.000Z');
    if (typeof configuredNow === 'function') this._nowProvider = configuredNow;
    else if (configuredNow !== undefined) {
      const fixed = new Date(configuredNow);
      if (Number.isNaN(fixed.getTime())) throw new FakerConfigurationError('Invalid referenceDate/now option.');
      this._nowProvider = () => new Date(fixed.getTime());
    } else if ((options.mode ?? (options.seed === undefined ? this.options.mode : 'deterministic')) !== 'secure') {
      this._nowProvider = () => new Date(deterministicAnchor.getTime());
    } else {
      this._nowProvider = () => new Date();
    }

    this.randomEngine = options.randomEngine || new RandomEngine({
      mode: this.options.mode,
      seed: this.options.seed,
      sequenceStart: options.sequenceStart,
    });
    this.datasets = options.datasets || new DatasetRegistry({ defaultLocale: this.options.fallbackLocale });
    this.cache = options.cacheInstance || new BoundedCache(this.options.cache);
    this.memo = options.memoInstance || new FakerMemoizer({
      local: this.cache,
      external: options.externalCache || null,
      prefix: options.memoPrefix || 'rawnode:faker:memo:',
      context: () => ({
        tenant: this.tenant,
        locale: this.locale,
        seed: this.randomEngine?.snapshot?.().seed ?? this.options.seed,
      }),
    });
    this.uniqueRegistry = options.uniqueRegistry || new UniqueRegistry(this.options.unique);
    this.metrics = options.metricsInstance || new FakerMetrics(this.options.metrics);
    this.events = options.eventsInstance || new FakerEventHub(this.options.events);
    this.custom = new CustomGeneratorRegistry(this);
    this.schema = new SchemaRegistry(this);
    this.factory = new FactoryRegistry(this);
    this.scenario = new ScenarioRegistry(this);
    this._domains = new Map();
    this._domainDefinitions = new Map();

    this._installDomains();
    this.uuid = makeUuidApi(this);
    this.id = this.uuid;
    this.helpers = makeHelpers(this);

    registerBuiltinSchemas(this);
    registerBuiltinFactories(this);
    registerBuiltinScenarios(this.scenario);

    this.events.dispatch('faker:ready', {
      locale: this.locale,
      mode: this.randomEngine.mode,
      tenant: this.tenant,
    });
  }

  _installDomains() {
    const domains = {
      random: createRandomDomain,
      name: createNameDomain,
      address: createAddressDomain,
      internet: createInternetDomain,
      phone: createPhoneDomain,
      lorem: createLoremDomain,
      date: createDateDomain,
      business: createBusinessDomain,
      finance: createFinanceDomain,
      datatype: createDataTypeDomain,
      commerce: createCommerceDomain,
      auth: createAuthDomain,
      content: createContentDomain,
      logistics: createLogisticsDomain,
      analytics: createAnalyticsDomain,
      system: createSystemDomain,
      iot: createIotDomain,
      profile: createProfileDomain,
    };
    for (const [name, factory] of Object.entries(domains)) {
      this.registerDomain(name, factory, { override: true, builtin: true });
    }
    this.company = this.business;
    this.dataType = this.datatype;
  }

  registerDomain(name, domainOrFactory, options = {}) {
    const key = String(name).trim();
    if (!key) throw new FakerConfigurationError('Domain name cannot be empty.');
    if (this._domains.has(key) && options.override !== true) throw new FakerConfigurationError(`Domain "${key}" is already registered.`);
    const domain = typeof domainOrFactory === 'function' ? domainOrFactory(this) : domainOrFactory;
    if (!domain || (typeof domain !== 'object' && typeof domain !== 'function')) throw new FakerConfigurationError('Domain must be an object or factory function.');
    this._domains.set(key, domain);
    this._domainDefinitions.set(key, {
      definition: domainOrFactory,
      builtin: options.builtin === true,
      registeredAt: Date.now(),
    });
    Object.defineProperty(this, key, { value: domain, writable: true, configurable: true, enumerable: true });
    return domain;
  }

  unregisterDomain(name) {
    const key = String(name).trim();
    if (!this._domains.has(key)) return false;
    this._domains.delete(key);
    this._domainDefinitions.delete(key);
    try { delete this[key]; } catch {}
    return true;
  }

  now() {
    const value = this._nowProvider();
    return value instanceof Date ? new Date(value.getTime()) : new Date(value);
  }

  dataset(path, options = {}) {
    return this.datasets.get(path, {
      locale: options.locale || this.locale,
      fallbackLocale: options.fallbackLocale || this.options.fallbackLocale,
      namespace: options.namespace || this.tenant || 'global',
      required: options.required,
    });
  }

  setLocale(locale) {
    if (!this.datasets.hasLocale(locale)) throw new FakerConfigurationError(`Locale "${locale}" is not registered.`);
    this.locale = String(locale);
    this.events.dispatch('faker:locale:changed', { locale: this.locale });
    return this;
  }

  registerLocale(locale, record, options = {}) {
    this.datasets.registerLocale(locale, record, options);
    return this;
  }

  extendLocale(locale, overlay, options = {}) {
    this.datasets.extend(locale, overlay, options);
    return this;
  }

  seed(value) {
    this.randomEngine.reset(value);
    this.options.seed = value;
    this.options.mode = this.randomEngine.mode;
    this.uniqueRegistry.reset();
    this.events.dispatch('faker:seed:changed', { seedHash: hashText(stableStringify(value), 12) });
    return this;
  }

  setSeed(value) { return this.seed(value); }

  clone(options = {}) {
    const clone = new Faker({
      ...this.options,
      ...options,
      seed: options.seed ?? this.randomEngine.snapshot().seed,
      mode: options.mode ?? this.randomEngine.mode,
      locale: options.locale ?? this.locale,
      tenant: options.tenant ?? this.tenant,
      datasets: options.shareDatasets === false ? undefined : this.datasets,
      persistence: options.persistence ?? this.persistence,
      now: options.now ?? this.now(),
    });

    this._copyCustomizationsTo(clone, options);
    return clone;
  }

  fork(label, options = {}) {
    const engine = this.randomEngine.fork(label, options);
    const fork = new Faker({
      ...this.options,
      ...options,
      randomEngine: engine,
      locale: options.locale || this.locale,
      tenant: options.tenant ?? this.tenant,
      datasets: options.shareDatasets === false ? undefined : this.datasets,
      persistence: options.persistence ?? this.persistence,
      now: options.now ?? this.now(),
    });
    this._copyCustomizationsTo(fork, options);
    return fork;
  }

  _copyCustomizationsTo(target, options = {}) {
    if (options.copyExtensions !== false) {
      for (const entry of this.custom.list()) {
        const original = this.custom.get(entry.name);
        target.custom.register(entry.name, original.generator, { ...entry, override: true });
      }
    }

    if (options.copyDomains !== false) {
      for (const [name, entry] of this._domainDefinitions) {
        if (entry.builtin === true) continue;
        target.registerDomain(name, entry.definition, { override: true });
      }
    }

    if (options.copySchemas !== false) {
      for (const { name, schema } of this.schema.entries({ includeBuiltin: false })) {
        target.schema.register(name, schema.clone(name), { override: true });
      }
    }

    if (options.copyFactories !== false) {
      for (const { name, factory } of this.factory.entries({ includeBuiltin: false })) {
        target.factory.define(name, factory.definition, {
          ...factory.options,
          states: new Map(factory.options.states),
          callbacks: {
            afterMaking: [...factory.options.callbacks.afterMaking],
            afterCreating: [...factory.options.callbacks.afterCreating],
          },
          override: true,
        });
      }
    }

    if (options.copyScenarios !== false) {
      for (const entry of this.scenario.entries({ includeBuiltin: false })) {
        target.scenario.register(entry.name, entry.handler, {
          description: entry.description,
          tags: entry.tags,
          override: true,
        });
      }
    }

    return target;
  }

  withSeed(seed, callback = undefined) {
    const scoped = this.clone({ seed, mode: 'deterministic' });
    return typeof callback === 'function' ? callback(scoped) : scoped;
  }

  scope(tenant, options = {}) { return this.clone({ ...options, tenant }); }

  allowSensitive(enabled = true) {
    return this.clone({ safety: { ...this.options.safety, allowSensitive: enabled } });
  }

  sensitive(generator, ...args) {
    if (!this.options.safety.allowSensitive) throw new FakerSafetyError('Sensitive generation requires safety.allowSensitive=true.');
    return generator(...args);
  }

  extend(name, generator, options = {}) {
    this.custom.register(name, generator, options);
    return this;
  }

  register(name, generator, options = {}) { return this.extend(name, generator, options); }
  unregister(name) { return this.custom.unregister(name); }

  /** Event facade retained for fluent compatibility without making Faker a stream subclass. */
  on(name, listener) { this.events.on(name, listener); return this; }
  once(name, listener) { this.events.once(name, listener); return this; }
  off(name, listener) { this.events.off(name, listener); return this; }
  dispatch(name, payload = undefined) { this.events.dispatch(name, payload); return this; }
  emit(name, payload = undefined) { this.events.dispatch(name, payload); return true; }
  publish(channel, payload = undefined) { return this.dispatch(channel, payload); }

  subscribe(channel, listener, options = {}) {
    const eventName = String(channel);
    const wrapped = options.withChannel === true
      ? (payload) => listener(eventName, payload)
      : listener;
    this.events.on(eventName, wrapped);
    if (options.replay === true) this.events.replay(eventName, wrapped, options);
    return () => this.events.off(eventName, wrapped);
  }

  generate(source, context = {}) {
    this._assertOpen();
    const generator = normalizeSource(this, source);
    const timer = this.metrics.timer('generation');
    this.events.dispatch('faker:generation:started', { kind: this._sourceKind(source) });
    try {
      const value = generator({ faker: this, index: context.index ?? 0, ...context });
      if (value && typeof value.then === 'function') {
        throw new FakerConfigurationError('Async generator returned from generate(); use generateAsync().');
      }
      this.metrics.increment('generated_total');
      this.events.dispatch('faker:generation:completed', { kind: this._sourceKind(source), count: 1 });
      return value;
    } catch (error) {
      this.metrics.increment('generation_errors_total');
      this.events.dispatch('faker:generation:failed', { message: error.message });
      throw error;
    } finally { timer(); }
  }

  async generateAsync(source, context = {}) {
    this._assertOpen();
    if (source instanceof FakerSchema) return await source.generateAsync(this, context);
    if (source instanceof FakerFactory) return await source._makeOneAsync(context.index ?? 0, context.overrides || {});
    const generator = normalizeSource(this, source);
    const timer = this.metrics.timer('generation_async');
    try {
      const value = await generator({ faker: this, index: context.index ?? 0, ...context });
      this.metrics.increment('generated_total');
      return value;
    } catch (error) {
      this.metrics.increment('generation_errors_total');
      throw error;
    } finally { timer(); }
  }

  array(count, source, context = {}) {
    const n = normalizeCount(count, 1);
    return Array.from({ length: n }, (_, index) => this.generate(source, { ...context, index }));
  }

  async *iterate(count, source, options = {}) {
    const n = count === Infinity ? Infinity : normalizeCount(count, 1);
    const budgetMs = Number(options.budgetMs ?? this.options.stream.budgetMs);
    const maxPerSlice = Number(options.maxPerSlice ?? this.options.stream.maxPerSlice);
    let index = 0;
    while (n === Infinity || index < n) {
      ensureNotAborted(options.signal);
      const started = performance.now();
      let produced = 0;
      while ((n === Infinity || index < n) && produced < maxPerSlice && performance.now() - started < budgetMs) {
        yield await this.generateAsync(source, { ...options.context, index });
        index++;
        produced++;
      }
      if (n === Infinity || index < n) await immediate();
    }
  }

  async many(count, source, options = {}) {
    const maxCollect = Number(options.maxCollect ?? 1_000_000);
    const n = normalizeCount(count, 1, maxCollect);
    const out = [];
    for await (const value of this.iterate(n, source, options)) out.push(value);
    return out;
  }

  stream(source, options = {}) {
    this._assertOpen();
    return createFakerStream(this, source, options);
  }

  async export(source, options = {}) {
    const readable = source && typeof source.pipe === 'function'
      ? source
      : this.stream(source, options);
    const timer = this.metrics.timer('export', { format: options.format || 'jsonl' });
    try {
      const result = await exportStream(readable, options);
      this.metrics.increment('exported_records_total', result.count || 0, { format: result.format });
      this.events.dispatch('faker:export:completed', result);
      return result;
    } finally { timer(); }
  }

  unique(generator, options = {}) {
    if (typeof generator !== 'function') throw new TypeError('unique() requires a generator function.');
    const count = options.count;
    if (count !== undefined) {
      const n = normalizeCount(count, 1);
      const scoped = { ...options };
      delete scoped.count;
      return Array.from({ length: n }, () => this.uniqueRegistry.generate(generator, scoped));
    }
    return this.uniqueRegistry.generate(generator, options);
  }

  async uniqueAsync(generator, options = {}) {
    if (typeof generator !== 'function') throw new TypeError('uniqueAsync() requires a generator function.');
    const count = options.count;
    if (count !== undefined) {
      const n = normalizeCount(count, 1);
      const scoped = { ...options };
      delete scoped.count;
      const out = [];
      for (let i = 0; i < n; i++) out.push(await this.uniqueRegistry.generateAsync(generator, scoped));
      return out;
    }
    return await this.uniqueRegistry.generateAsync(generator, options);
  }

  resetUnique(scope = undefined) { this.uniqueRegistry.reset(scope); return this; }

  cached(key, producer, options = {}) {
    if (typeof producer !== 'function') return this.cache.get(key, producer);
    return this.cache.getOrSet(key, producer, options);
  }

  remember(key, producer, options = {}) {
    return this.memo.remember(key, producer, options);
  }

  forget(key, options = {}) {
    return this.memo.forget(key, options);
  }

  profileBuilder(initial = {}) { return this.profile.builder(initial); }

  resolve(path) {
    const callable = resolveCallable(this, path);
    if (!callable) throw new FakerConfigurationError(`No callable faker path "${path}".`);
    return callable;
  }

  snapshot(options = {}) {
    return {
      version: 2,
      locale: this.locale,
      tenant: this.tenant,
      random: this.randomEngine.snapshot(),
      unique: this.uniqueRegistry.stats(),
      cache: options.includeCache ? this.cache.snapshot({ includeValues: true }) : this.cache.snapshot(),
      metrics: this.metrics.snapshot(),
      schemas: this.schema.list(),
      factories: this.factory.list(),
      scenarios: this.scenario.list().map((entry) => entry.name),
    };
  }

  restore(snapshot) {
    if (!snapshot || snapshot.version !== 2) throw new FakerConfigurationError('Invalid Faker snapshot.');
    this.locale = snapshot.locale || this.locale;
    this.tenant = snapshot.tenant ?? this.tenant;
    this.randomEngine.restore(snapshot.random);
    if (snapshot.cache?.entries?.some((entry) => Object.prototype.hasOwnProperty.call(entry, 'value'))) this.cache.restore(snapshot.cache);
    return this;
  }

  doctor() {
    const checks = [];
    const check = (name, fn) => {
      try { const detail = fn(); checks.push({ name, ok: true, detail }); }
      catch (error) { checks.push({ name, ok: false, error: error.message }); }
    };
    check('locale', () => this.datasets.resolve(this.locale).resolvedFrom);
    check('names', () => this.dataset('names.firstNames').length);
    check('domains', () => this.dataset('domains').length);
    check('determinism', () => {
      const a = this.withSeed('doctor').name.fullName();
      const b = this.withSeed('doctor').name.fullName();
      if (a !== b) throw new Error('Seeded generation is not reproducible.');
      return a;
    });
    check('schema', () => this.schema.get('User').compile().order.length);
    check('factory', () => this.factory.get('User').describe());
    check('stream', () => ({ budgetMs: this.options.stream.budgetMs, maxPerSlice: this.options.stream.maxPerSlice }));
    const ok = checks.every((item) => item.ok);
    return { ok, status: ok ? 'healthy' : 'degraded', checks, health: this.health() };
  }

  health() {
    return {
      status: this.closed ? 'closed' : 'ready',
      locale: this.locale,
      tenant: this.tenant,
      mode: this.randomEngine.mode,
      datasets: this.datasets.locales(),
      cache: this.cache.metrics(),
      memo: this.memo.stats(),
      unique: this.uniqueRegistry.stats(),
      schemas: this.schema.list().length,
      factories: this.factory.list().length,
      scenarios: this.scenario.list().length,
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.events.dispatch('faker:closing', { locale: this.locale, tenant: this.tenant });
    this.custom.clear();
    this.schema.clear();
    this.factory.clear();
    this.scenario.clear();
    this.uniqueRegistry.reset();
    this.memo.close();
    this.cache.clear();
    this._domains.clear();
    this._domainDefinitions.clear();
    this.events.close();
  }

  _sourceKind(source) {
    if (source instanceof FakerSchema) return `schema:${source.name}`;
    if (source instanceof FakerFactory) return `factory:${source.name}`;
    return typeof source === 'string' ? `path:${source}` : typeof source;
  }

  _assertOpen() {
    if (this.closed) throw new FakerConfigurationError('Faker instance is closed.');
  }
}

export function createFaker(options = {}) { return new Faker(options); }

export default Faker;
