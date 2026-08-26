'use strict';
import { EventEmitter } from "node:events";



//  src/submodules/plugins/secret-resolver-plugin/index.js
// moved import for { EventEmitter }



class SecretResolverPlugin extends EventEmitter {
    constructor(pluginOptions = {}, logger = console) {
        super();
        this.logger = logger;
        this.pluginConfig = pluginOptions; // { vault: { address, token }, aws: { region, credentials }, azure: {...}, cacheTTL: 300000, failOnMissingSecret: false }
        this.secretCache = new Map(); // Simple in-memory cache for resolved secrets

        // Initialize backend clients based on pluginConfig
        // For example, if using Vault:
        // if (this.pluginConfig.vault) {
        //     this.vaultClient = vault({ endpoint: this.pluginConfig.vault.address, token: this.pluginConfig.vault.token });
        //     this.logger.info("SecretResolverPlugin: Vault client configured.");
        // }
        // if (this.pluginConfig.aws) {
        //     this.awsSmClient = new SecretsManagerClient({ region: this.pluginConfig.aws.region, credentials: this.pluginConfig.aws.credentials });
        //     this.logger.info("SecretResolverPlugin: AWS Secrets Manager client configured.");
        // }
        this.logger.info("SecretResolverPlugin instance created.");
    }

    async _fetchSecretFromBackend(backend, identifier, options = {}) {
        // This is where you'd implement the actual fetching logic for each backend
        this.logger.debug(`Workspaceing secret from backend "${backend}" for identifier "${identifier}"`);
        switch (backend) {
            case 'vault':
                // return await this.vaultClient.read(identifier).then(s => s.data.data[options.field || Object.keys(s.data.data)[0]]);
                return `resolved_vault_secret_for[${identifier}${options.field ? '?field=' + options.field : ''}]`; // Placeholder
            case 'aws-sm':
                // const command = new GetSecretValueCommand({ SecretId: identifier });
                // const response = await this.awsSmClient.send(command);
                // let secret = response.SecretString;
                // if (!secret && response.SecretBinary) secret = Buffer.from(response.SecretBinary).toString('utf8');
                // if (options.field && typeof secret === 'string') secret = JSON.parse(secret)[options.field];
                // return secret;
                return `resolved_aws_sm_secret_for[${identifier}${options.field ? '?field=' + options.field : ''}]`; // Placeholder
            case 'azure-kv':
                // ... logic for Azure Key Vault ...
                return `resolved_azure_kv_secret_for[${identifier}${options.field ? '?field=' + options.field : ''}]`; // Placeholder
            default:
                throw new Error(`Unsupported secret backend: ${backend}`);
        }
    }

    async _resolveValue(valueString) {
        if (this.secretCache.has(valueString) && this.secretCache.get(valueString).expiry > Date.now()) {
            this.logger.debug(`Cache hit for secret placeholder: ${valueString}`);
            return this.secretCache.get(valueString).value;
        }

        const parts = valueString.substring("secretsmanager:".length).split('?')[0].split(':');
        const queryParamsString = valueString.includes('?') ? valueString.substring(valueString.indexOf('?') + 1) : '';
        const queryOptions = Object.fromEntries(new URLSearchParams(queryParamsString));


        const backend = parts[0];
        const identifier = parts.slice(1).join(':'); // Handle identifiers that might contain ':'

        try {
            const resolvedSecret = await this._fetchSecretFromBackend(backend, identifier, queryOptions);
            if (resolvedSecret !== undefined) {
                this.secretCache.set(valueString, {
                    value: resolvedSecret,
                    expiry: Date.now() + (this.pluginConfig.cacheTTL || 300000) // Default 5 min cache
                });
            }
            return resolvedSecret;
        } catch (error) {
            this.logger.error(`Failed to resolve secret "${valueString}": ${error.message}`);
            if (this.pluginConfig.failOnMissingSecret === true) {
                throw error; // Propagate error to fail config loading for this key
            }
            return valueString; // Return the original placeholder if resolution fails and not failing hard
        }
    }

    async _traverseAndResolve(data) {
        if (typeof data === 'string' && data.startsWith('secretsmanager:')) {
            return await this._resolveValue(data);
        } else if (Array.isArray(data)) {
            // Important: process elements and return a NEW array
            // to respect immutability if the incoming data was frozen.
            const newArray = [];
            for (const item of data) {
                newArray.push(await this._traverseAndResolve(item));
            }
            return newArray;
        } else if (data && typeof data === 'object') {
            // Important: process properties and return a NEW object.
            const newObject = {};
            for (const key of Object.keys(data)) {
                newObject[key] = await this._traverseAndResolve(data[key]);
            }
            return newObject;
        }
        return data; // Return primitives or unhandled types as is
    }

    install(manager) { // manager is ConfigManager instance
        manager.registerHook('postLoad', async (configData, { configName }) => {
            this.logger.info(`SecretResolverPlugin: postLoad hook for "${configName}" - resolving secrets...`, "info");
            try {
                // _traverseAndResolve returns a new object/array if changes are made,
                // which is important if configData was frozen by ConfigManager's immutability option.
                const resolvedConfig = await this._traverseAndResolve(configData);
                return resolvedConfig;
            } catch (error) {
                this.logger.error(`SecretResolverPlugin: Error during secret resolution for "${configName}": ${error.message}. Config data might be incomplete or contain unresolved placeholders.`, "error");
                // If failOnMissingSecret was true and an error was thrown from _resolveValue, it will be caught by ConfigManager's hook error handling.
                // If it wasn't re-thrown, we return the configData as is (with placeholders).
                throw error; // Or, decide to return configData to not fail the whole config key load
            }
        });
        this.logger.info('SecretResolverPlugin installed. Will scan for "secretsmanager:<backend>:<path>" placeholders in the postLoad hook.');
    }
}
export default SecretResolverPlugin;

