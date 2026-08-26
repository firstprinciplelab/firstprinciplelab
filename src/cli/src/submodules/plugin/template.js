module.exports = className => `/**
 * @typedef {import('@/../../#use').Application} Application
 */

/**
 * MyPlugin Service Provider
 *
 * This is the primary entry point for the plugin. The framework will
 * instantiate this class and call the "apply" method, providing the
 * application instance.
 *
 * This class-based structure is the recommended default for all plugins
 * as it provides a scalable and organized way to manage your plugin's
 * features, bindings, and lifecycle hooks.
 */
module.exports = class ${className} {
  /**
   * The "apply" method is the central entry point for the service provider.
   * It is called by the application during the bootstrapping process.
   *
   * This method is where you should register your services with the
   * application container, set up routes, listen to events, or perform
   * any other setup tasks your plugin requires.
   *
   * @param {Application} app The application instance, which is the service
   * container and provides access to the entire framework.
   * @returns {void}
   */
  apply(app) {
    // For example, binding a class to the service container:
    // app.singleton('MyPlugin/MyService', () => new MyService());

    // You can also register other providers from here:
    // app.register(new ViewServiceProvider());
  }
};
`