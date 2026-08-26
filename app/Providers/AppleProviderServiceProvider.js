'use strict';

// app/Providers/AppleProviderServiceProvider.js

/**
 * Service Provider.
 *
 * Providers are responsible for:
 *  - binding services into the container
 *  - performing boot-time setup
 *
 * This provider can be auto-discovered if placed under app/Providers.
 */
export class AppleProviderServiceProvider {
  static dependencies = ['app'];
  static priority = 0;

  constructor(app) {
    this.app = app;
  }

  /**
   * Register bindings into the container.
   * This method should be synchronous.
   */
  register() {
    // Example:
    // this.app.bind('example', () => new ExampleService());
  }

  /**
   * Boot logic after all providers are registered.
   */
  async boot() {
    // Optional boot logic
  }
}
