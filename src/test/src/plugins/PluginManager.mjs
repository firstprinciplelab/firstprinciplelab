'use strict';

import path from 'node:path';
import { pathToFileURL } from 'node:url';

function isPluginObject(value) {
  return !!(value && typeof value === 'object' && (
    typeof value.install === 'function' ||
    typeof value.setup === 'function' ||
    typeof value.register === 'function'
  ));
}

async function loadPlugin(descriptor, rootDir) {
  if (typeof descriptor === 'function' || isPluginObject(descriptor)) {
    return { plugin: descriptor, options: Object.create(null) };
  }

  const normalized = typeof descriptor === 'string' ? { plugin: descriptor } : descriptor || {};
  let plugin = normalized.plugin;
  if (typeof plugin === 'string') {
    const specifier = plugin.startsWith('.') || path.isAbsolute(plugin)
      ? pathToFileURL(path.resolve(rootDir, plugin)).href
      : plugin;
    const module = await import(specifier);
    plugin = module.default || module.plugin || module;
  }
  return { plugin, options: normalized.options || Object.create(null) };
}

function lifecycleInstaller(plugin) {
  if (typeof plugin === 'function') return plugin;
  return plugin.install || plugin.setup || plugin.register || null;
}

function lifecycleDisposer(plugin, returned) {
  if (typeof returned === 'function') return returned;
  if (returned && typeof returned.dispose === 'function') return returned.dispose.bind(returned);
  if (returned && typeof returned.close === 'function') return returned.close.bind(returned);
  if (plugin && typeof plugin.dispose === 'function') return plugin.dispose.bind(plugin);
  if (plugin && typeof plugin.close === 'function') return plugin.close.bind(plugin);
  return null;
}

export class PluginManager {
  constructor(application) {
    this.application = application;
    this.records = [];
    this.names = new Set();
  }

  async installAll(descriptors = []) {
    const installed = [];
    try {
      for (const descriptor of descriptors) {
        const loaded = await loadPlugin(descriptor, this.application.config.rootDir);
        const plugin = loaded.plugin;
        if (!plugin) throw new TypeError('Plugin descriptor did not resolve to a plugin.');

        const name = String(plugin.name || plugin.pluginName || `plugin-${this.records.length + 1}`);
        if (this.names.has(name)) throw new Error(`Plugin '${name}' is already installed.`);

        const apiVersion = plugin.apiVersion || '1';
        if (String(apiVersion) !== '1') throw new Error(`Plugin '${name}' requires unsupported API version ${apiVersion}.`);

        const context = this.context(name, loaded.options);
        const install = lifecycleInstaller(plugin);
        const returned = typeof install === 'function' ? await install.call(plugin, context, loaded.options) : null;
        if (plugin && typeof plugin.boot === 'function') await plugin.boot(context, loaded.options);

        const record = {
          name,
          plugin,
          context,
          dispose: lifecycleDisposer(plugin, returned),
        };
        this.records.push(record);
        this.names.add(name);
        installed.push(record);
      }
    } catch (error) {
      await this.disposeRecords(installed.reverse(), { remove: true });
      throw error;
    }
  }

  context(name, options) {
    const track = (cleanup) => this.application.context.track(cleanup);
    const context = {
      apiVersion: '1',
      name,
      options,
      app: this.application,
      application: this.application,
      config: this.application.config,
      events: this.application.context.events,
      on: this.application.context.events.on.bind(this.application.context.events),
      once: this.application.context.events.once.bind(this.application.context.events),
      emit: this.application.context.emit.bind(this.application.context),
      addCleanup: track,
      onDispose: track,
    };
    return Object.freeze(context);
  }

  async disposeRecords(records, { remove = false } = {}) {
    const errors = [];
    for (const record of records) {
      try { await record.dispose?.(); } catch (error) { errors.push(error); }
      if (remove) {
        this.names.delete(record.name);
        const index = this.records.indexOf(record);
        if (index >= 0) this.records.splice(index, 1);
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Plugin disposal failed.');
  }

  async dispose() {
    const records = this.records.splice(0).reverse();
    this.names.clear();
    await this.disposeRecords(records);
  }
}
