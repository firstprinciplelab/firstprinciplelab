import path from 'node:path';
import { RNFSServiceProvider } from '#fs';

function getPath(object, key, fallback) {
  if (key == null || key === '') return object;
  const value = String(key).split('.').reduce((current, segment) => current == null ? undefined : current[segment], object);
  return value === undefined ? fallback : value;
}

export class ConfigRepository {
  constructor(values = {}) { this.values = values; }
  get(key, fallback = undefined) { return getPath(this.values, key, fallback); }
}

export class MemoryEventBus {
  constructor() { this.events = []; this.listeners = new Map(); }
  on(name, listener) {
    const list = this.listeners.get(name) || [];
    list.push(listener); this.listeners.set(name, list);
    return () => this.off(name, listener);
  }
  off(name, listener) {
    const list = this.listeners.get(name) || [];
    this.listeners.set(name, list.filter((entry) => entry !== listener));
  }
  async dispatch(name, payload) {
    this.events.push({ name, payload });
    for (const listener of this.listeners.get(name) || []) await listener(payload);
  }
  close() { this.listeners.clear(); }
}

export class MiniContainer {
  constructor() { this.entries = new Map(); this.aliases = new Map(); }
  singleton(key, factory) { this.entries.set(key, { factory, singleton: true, resolved: false, value: undefined }); return this; }
  bind(key, factory) { this.entries.set(key, { factory, singleton: false, resolved: false, value: undefined }); return this; }
  instance(key, value) { this.entries.set(key, { singleton: true, resolved: true, value, factory: null }); return this; }
  alias(alias, target) { this.aliases.set(String(alias), String(target)); return this; }
  has(key) { return this.entries.has(this._canonical(key)); }
  bound(key) { return this.has(key); }
  resolve(key) {
    const canonical = this._canonical(key);
    const entry = this.entries.get(canonical);
    if (!entry) return null;
    if (entry.singleton && entry.resolved) return entry.value;
    const value = typeof entry.factory === 'function' ? entry.factory() : entry.value;
    if (entry.singleton) { entry.value = value; entry.resolved = true; }
    return value;
  }
  _canonical(key) {
    let current = String(key);
    const seen = new Set();
    while (this.aliases.has(current)) {
      if (seen.has(current)) throw new Error(`Container alias cycle at ${current}.`);
      seen.add(current); current = this.aliases.get(current);
    }
    return current;
  }
}

export class MiniApplication {
  constructor(configuration = {}, options = {}) {
    this.rootPath = path.resolve(options.rootPath || process.cwd());
    this.container = new MiniContainer();
    this.events = options.events || new MemoryEventBus();
    this.logs = [];
    this.logger = options.logger || {
      info: (message, details) => this.logs.push({ level: 'info', message, details }),
      warn: (message, details) => this.logs.push({ level: 'warn', message, details }),
      error: (message, details) => this.logs.push({ level: 'error', message, details }),
      debug: (message, details) => this.logs.push({ level: 'debug', message, details }),
    };
    this.container.instance('app', this);
    this.container.instance('config', new ConfigRepository(configuration));
    this.container.instance('events', this.events);
    this.container.instance('logger', this.logger);
  }
  singleton(key, factory) { this.container.singleton(key, factory); return this; }
  bind(key, factory) { this.container.bind(key, factory); return this; }
  instance(key, value) { this.container.instance(key, value); return this; }
  resolve(key) { return this.container.resolve(key); }
  has(key) { return this.container.has(key); }
  bound(key) { return this.container.bound(key); }
}

export async function bootFilesystemApplication(filesystem, options = {}) {
  const app = new MiniApplication({ filesystem }, options);
  for (const [key, value] of Object.entries(options.instances || {})) app.instance(key, value);
  const provider = new RNFSServiceProvider(app);
  provider.register();
  await provider.init();
  await provider.boot({ startBackground: options.startBackground === true });
  return {
    app,
    provider,
    async close() {
      await provider.teardown();
      app.events.close?.();
    },
  };
}
