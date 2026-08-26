'use strict';
import HttpService from "../../services/http-service/index.js";
import { EventEmitter } from "node:events";


// src/submodules/providers/http-source-provider/index.js
// moved import for { EventEmitter }
// moved import for HttpService

class HttpSourceProvider extends EventEmitter {
    constructor(options, logger, configManager) { // Options for this specific source instance
        super();
        this.options = options; // e.g., { url, method, headers, timeout }
        this.logger = logger;
        this.configManager = configManager; // Access to the main manager if needed

        // It's good practice for the plugin to use the utilities provided by the core system
        // or have its own minimal dependencies. For HTTP, it would use your HttpService.
        // For this example, assume HttpService is either passed in options or required by plugin.
        this.httpService = options.httpServiceInstance || new HttpService({}, logger);
    }

    async load() {
        this.logger.info(`HTTP Provider: Fetching from ${this.options.url}`, "info");
        if (!this.options.url) {
            throw new Error("HTTP provider 'url' option is missing.");
        }
        try {
            // Using a generic request method; HttpService should have get/post/etc.
            // We'll assume HttpService.get() or a generic .request()
            const responseData = await this.httpService.get(this.options.url, {
                headers: this.options.headers,
                timeout: this.options.timeout
                // HttpService's get method should handle parsing to an object
            });
            return responseData; // Expecting an object
        } catch (error) {
            this.logger.error(`HTTP Provider: Failed to fetch from ${this.options.url}: ${error.message}`, "error");
            throw error; // Re-throw to be caught by ConfigManager
        }
    }
}

// Plugin registration (would be in a separate plugin file)
class MyHttpConfigPlugin {
    install(manager, pluginOptions = {}) { // pluginOptions for the plugin itself
        // manager is ConfigManager instance
        // pluginOptions could specify HttpService instance if not newed up in provider
        manager.registerSourceProviderType('http', HttpSourceProvider);
        manager.logger.info("HttpSourceProviderType registered by MyHttpConfigPlugin.");
    }
}
export default MyHttpConfigPlugin;

