"use strict";
import path from "path";
import ConfigManager from "../config-manager/index.js";
import { deepMerge, substituteEnvVariables, validateConfig } from "../utils/index.js";


// src/submodules/config-provider/index.js
// moved import for path// moved import for { log, deepMerge, substituteEnvVariables, validateConfig }// moved import for ConfigManager // Adjust path to your ConfigManager class

// Determine configuration directory.
const defaultConfigDir = process.env.CONFIG_DIR || path.join(process.cwd(), "config");

// Create an instance of ConfigManager.
const configManagerInstance = new ConfigManager(defaultConfigDir);

// Log function (either import from utils or define/use one here for this file's own logging)
const log = (message, level = "info") => {
    // Simple logger for this file
    console.log(`[${new Date().toISOString()}] [ConfigProvider] [${level.toUpperCase()}] ${message}`);
};

// log(`Attempting to initialize ConfigManager for directory: ${defaultConfigDir}`, "info");

// Initialize the ConfigManager and export a promise that resolves with the initialized instance.
const readyManagerPromise = configManagerInstance
    .initialize()
    .then((initResult) => {
        // Assuming initialize() returns { status, configs, errors }
        if (initResult) {
            // Check if initResult is defined
            if (initResult.status === "success") {
                // log('ConfigManager initialized successfully.', "info");
            } else if (initResult.status === "completed_with_errors") {
                // log(`ConfigManager initialized with ${initResult.errors.length} error(s).`, "warn");
                // Optionally log the actual errors:
                // initResult.errors.forEach(err => log(`  - Error for ${err.configName}: ${err.message}`, "warn"));
            } else if (initResult.status === "already_initialized") {
                // log('ConfigManager was already initialized.', "info");
            }
        } else {
            // This case might occur if initialize() was modified and doesn't return an object
            // but still resolves successfully. We rely on managerInstance._isInitialized.
            if (configManagerInstance._isInitialized) {
                //  log('ConfigManager considered initialized (no detailed status returned).', "info");
            } else {
                //  log('ConfigManager initialization finished but status is unclear and not marked as initialized.', 'warn');
            }
        }
        return configManagerInstance; // Resolve the promise with the manager instance
    })
    .catch((error) => {
        log(`CRITICAL: ConfigManager failed to initialize: ${error.message}`, "error");
        // Re-throw the error. This will cause the promise exported by this module
        // to be rejected, and any await on it in the main application will catch this.
        // This makes application startup failure explicit if config initialization is critical.
        throw error;
    });

// Export the promise. Consumers will await this promise to get the ready manager.
export default readyManagerPromise;


