// pluginRegistry.js
// This module defines a plugin registry to register provider and compliance plugins.

class PluginRegistry {
    constructor() {
      this.providerPlugins = new Map();
      this.compliancePlugins = new Map();
    }
  
    /**
     * Register a new provider plugin.
     * @param {string} name - Unique name for the plugin (case-insensitive).
     * @param {class} pluginClass - A constructor that implements sendEmail(options).
     */
    registerProviderPlugin(name, pluginClass) {
      if (!name || typeof name !== 'string') {
        throw new Error("Plugin name must be a non-empty string");
      }
      if (typeof pluginClass !== 'function') {
        throw new Error("Plugin class must be a constructor function");
      }
      this.providerPlugins.set(name.toLowerCase(), pluginClass);
    }
  
    /**
     * Retrieve a registered provider plugin by name.
     * @param {string} name
     * @returns {class|null}
     */
    getProviderPlugin(name) {
      return this.providerPlugins.get(name.toLowerCase()) || null;
    }
  
    /**
     * Register a compliance plugin.
     * @param {string} name - Unique name for the plugin.
     * @param {function} pluginFunction - A function to handle compliance tasks.
     */
    registerCompliancePlugin(name, pluginFunction) {
      if (!name || typeof name !== 'string') {
        throw new Error("Plugin name must be a non-empty string");
      }
      if (typeof pluginFunction !== 'function') {
        throw new Error("Compliance plugin must be a function");
      }
      this.compliancePlugins.set(name.toLowerCase(), pluginFunction);
    }
  
    /**
     * Retrieve a registered compliance plugin by name.
     * @param {string} name
     * @returns {function|null}
     */
    getCompliancePlugin(name) {
      return this.compliancePlugins.get(name.toLowerCase()) || null;
    }
  }
  module.exports = new PluginRegistry();
  // module.exports = pluginRegistry;

