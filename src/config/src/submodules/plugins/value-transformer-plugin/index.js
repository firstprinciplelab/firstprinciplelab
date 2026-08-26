
'use strict';
import crypto from "node:crypto";
import { EventEmitter } from "node:events";


// src/submodules/plugins/value-transformer-plugin/index.js
// moved import for crypto // For the decryption example// moved import for { EventEmitter }

class ValueTransformerPlugin extends EventEmitter {
    /**
     * Constructor for ValueTransformerPlugin.
     * @param {object} pluginOptions - Configuration for the plugin.
     * Example: {
     * decryption: {
     * envKeyForSecretKey: 'YOUR_ENV_VAR_FOR_AES_KEY', // e.g., MY_APP_ENCRYPTION_KEY
     * envKeyForIv: 'YOUR_ENV_VAR_FOR_AES_IV'        // e.g., MY_APP_ENCRYPTION_IV
     * },
     * failOnTransformError: false, // If true, an error during transformation will fail the config key load
     * defaultAlgorithm: 'aes-256-cbc-envkey' // Default algorithm if not specified in placeholder
     * }
     * @param {object} [logger=console] - A logger instance (e.g., passed from ConfigManager).
     */
    constructor(pluginOptions = {}, logger = console) {
        super();
        this.logger = logger;
        this.pluginOptions = {
            failOnTransformError: false,
            defaultAlgorithm: 'aes-256-cbc-envkey',
            ...pluginOptions,
        };

        // Validate necessary decryption config if any decryption scheme is expected
        if (this.pluginOptions.decryption) {
            if (!this.pluginOptions.decryption.envKeyForSecretKey || !this.pluginOptions.decryption.envKeyForIv) {
                this.logger.warn('ValueTransformerPlugin: Decryption options are partially configured. envKeyForSecretKey and envKeyForIv are needed for aes-256-cbc-envkey.');
            }
        }
        this.logger.info('ValueTransformerPlugin initialized.');
    }

    /**
     * Decrypts a value using AES-256-CBC. Key and IV are sourced from environment variables
     * specified in plugin options.
     * @param {string} encryptedBase64Text - The base64 encoded text to decrypt.
     * @returns {string} The decrypted string.
     * @throws {Error} If decryption fails or keys are missing.
     */
    _decryptAes256CbcEnvKey(encryptedBase64Text) {
        const keyEnvVarName = this.pluginOptions.decryption?.envKeyForSecretKey;
        const ivEnvVarName = this.pluginOptions.decryption?.envKeyForIv;

        if (!keyEnvVarName || !ivEnvVarName) {
            throw new Error('AES decryption keys (envKeyForSecretKey, envKeyForIv) not configured in ValueTransformerPlugin options.');
        }

        const keyHex = process.env[keyEnvVarName];
        const ivHex = process.env[ivEnvVarName];

        if (!keyHex || !ivHex) {
            throw new Error(`Missing environment variable for AES key ("${keyEnvVarName}") or IV ("${ivEnvVarName}").`);
        }
        if (keyHex.length !== 64 || ivHex.length !== 32) { // 32 bytes for key, 16 bytes for IV, hex encoded
             this.logger.warn(`AES key or IV length is incorrect. Key should be 64 hex chars, IV 32 hex chars. KeyEnv: ${keyEnvVarName}, IVEnv: ${ivEnvVarName}`);
             // Potentially throw error here depending on strictness
        }


        const key = Buffer.from(keyHex, 'hex');
        const iv = Buffer.from(ivHex, 'hex');
        const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
        let decrypted = decipher.update(encryptedBase64Text, 'base64', 'utf8');
        decrypted += decipher.final('utf8');
        this.logger.debug('Value successfully decrypted using aes-256-cbc-envkey.');
        return decrypted;
    }

    /**
     * Identifies if a string value is a placeholder for transformation and processes it.
     * @param {string} valueString - The string value to check and transform.
     * @returns {Promise<any>} The transformed value or the original string if no transformation applied.
     */
    async _transformValue(valueString) {
        if (typeof valueString !== 'string') {
            return valueString; // Only transform strings
        }

        if (valueString.startsWith('custom-decrypt:')) {
            this.logger.debug(`Found 'custom-decrypt:' placeholder: ${valueString}`);
            const parts = valueString.substring('custom-decrypt:'.length).split(':');
            let algorithm, encryptedData;

            if (parts.length === 1) { // Assumes default algorithm if only data is present
                algorithm = this.pluginOptions.defaultAlgorithm;
                encryptedData = parts[0];
            } else if (parts.length >= 2) {
                algorithm = parts[0];
                encryptedData = parts.slice(1).join(':'); // Re-join if data itself contained ':'
            } else {
                this.logger.warn(`Malformed 'custom-decrypt:' placeholder: "${valueString}". Returning as is.`);
                return valueString;
            }

            try {
                if (algorithm === 'aes-256-cbc-envkey') {
                    if (!this.pluginOptions.decryption || !this.pluginOptions.decryption.envKeyForSecretKey) {
                         this.logger.warn(`'custom-decrypt:aes-256-cbc-envkey' used but decryption keys not configured in plugin. Placeholder: ${valueString}`);
                         throw new Error('Decryption keys for aes-256-cbc-envkey not configured.');
                    }
                    return this._decryptAes256CbcEnvKey(encryptedData);
                }
                // Add other 'custom-decrypt' algorithms here
                // else if (algorithm === 'another-algo') { ... }
                else {
                    this.logger.warn(`Unsupported decryption algorithm "${algorithm}" in placeholder: "${valueString}".`);
                    throw new Error(`Unsupported decryption algorithm: ${algorithm}`);
                }
            } catch (error) {
                this.logger.error(`Failed to transform value for placeholder "${valueString}": ${error.message}`);
                if (this.pluginOptions.failOnTransformError === true) {
                    throw error; // Propagate error to fail the config key loading
                }
                return valueString; // Return original placeholder if not failing hard
            }
        }

        // Add other transformation prefixes here, e.g.:
        // if (valueString.startsWith('parse-json:')) {
        //     try {
        //         return JSON.parse(valueString.substring('parse-json:'.length));
        //     } catch (e) {
        //         this.logger.error(`Failed to parse JSON string "${valueString}": ${e.message}`);
        //         if (this.pluginOptions.failOnTransformError === true) throw e;
        //         return valueString;
        //     }
        // }

        return valueString; // No transformation applied for this string
    }

    /**
     * Recursively traverses data (object or array) and applies transformations to string values.
     * Returns new objects/arrays if transformations occur to respect immutability.
     * @param {any} data - The data to traverse.
     * @returns {Promise<any>} The traversed data with transformations applied.
     */
    async _traverseAndApplyTransform(data) {
        if (data === null || typeof data !== 'object') {
            // Apply transform to primitives (which will mainly affect strings)
            return await this._transformValue(data);
        }

        if (Array.isArray(data)) {
            // Process arrays: map to a new array with resolved values
            const newArray = [];
            for (let i = 0; i < data.length; i++) {
                newArray[i] = await this._traverseAndApplyTransform(data[i]);
            }
            return newArray;
        } else {
            // Process plain objects: map to a new object with resolved values
            const newObject = {};
            for (const key of Object.keys(data)) { // Iterate over own enumerable properties
                newObject[key] = await this._traverseAndApplyTransform(data[key]);
            }
            return newObject;
        }
    }

    /**
     * Install method called by ConfigManager.use()
     * @param {ConfigManager} manager - The ConfigManager instance.
     */
    install(manager) {
        manager.registerHook('postLoad', async (configData, { configName }) => {
            this.logger.info(`ValueTransformerPlugin: postLoad hook for "${configName}" - applying transformations...`, 'debug');
            try {
                return await this._traverseAndApplyTransform(configData);
            } catch (error) {
                this.logger.error(`ValueTransformerPlugin: Error during value transformation for "${configName}": ${error.message}. Config data may be partially transformed or contain original placeholders.`, "error");
                // If failOnTransformError was true and an error was thrown from _transformValue,
                // it will propagate and be caught by ConfigManager's hook error handling.
                throw error; // Re-throw to let ConfigManager handle it as a failed hook
            }
        });
        this.logger.info('ValueTransformerPlugin installed. It will process values in the "postLoad" hook.');
    }
}

export default ValueTransformerPlugin;

