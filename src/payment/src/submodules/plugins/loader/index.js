'use strict';

const path = require('node:path');
const { readdirSync } = require('node:fs');
const { readdir } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

class PluginLoader {
  static loadProviders(directory) {
    const providers = {};
    for (const file of readdirSync(directory, { withFileTypes: true })) {
      if (!file.isFile() || !/\.(?:c?js)$/.test(file.name)) continue;
      const loaded = require(path.join(directory, file.name));
      const Provider = loaded?.default || loaded;
      if (Provider?.providerName) providers[Provider.providerName] = Provider;
    }
    return providers;
  }
  static async loadProvidersAsync(directory) {
    const providers = {};
    for (const file of await readdir(directory, { withFileTypes: true })) {
      if (!file.isFile() || !/\.(?:mjs|cjs|js)$/.test(file.name)) continue;
      const loaded = await import(pathToFileURL(path.join(directory, file.name)).href);
      const Provider = loaded?.default || loaded;
      if (Provider?.providerName) providers[Provider.providerName] = Provider;
    }
    return providers;
  }
}
module.exports = PluginLoader;
