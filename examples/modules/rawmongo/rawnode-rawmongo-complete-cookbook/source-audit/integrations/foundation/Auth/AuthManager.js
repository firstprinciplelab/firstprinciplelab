import { AuthCrypto } from './Crypto.js';
import { MemoryUserProvider } from './Providers/MemoryUserProvider.js';
import { SessionGuard } from './Guards/SessionGuard.js';
import { TokenGuard } from './Guards/TokenGuard.js';
import { Gate } from './Gate.js';

export class AuthManager {
    constructor(config) {
        this.config = config;
        this.guards = {};
        this.providers = {};
        
        this.hasher = new AuthCrypto(config.hashing || {});
        this.accessGate = new Gate();

        this.customGuardCreators = {};
        this.customProviderCreators = {};
    }

    guard(name, context = {}) {
        name = name || this.getDefaultDriver();
        return this.resolve(name, context);
    }

    getDefaultDriver() {
        return this.config.defaults.guard;
    }

    resolve(name, context) {
        const config = this.config.guards[name];
        if (!config) {
            throw new Error(`Auth guard [${name}] is not defined.`);
        }

        let guardInstance;

        if (this.customGuardCreators[config.driver]) {
            guardInstance = this.customGuardCreators[config.driver](name, config, this.createUserProvider(config.provider), context);
        }
        else if (config.driver === 'session') {
            guardInstance = this.createSessionGuard(name, config, context);
        }
        else if (config.driver === 'token') {
            guardInstance = new TokenGuard(name, this.createUserProvider(config.provider), context.req);
        }
        else {
            throw new Error(`Auth driver [${config.driver}] is not supported.`);
        }

        if (guardInstance && typeof guardInstance.setGate === 'function') {
            guardInstance.setGate(this.accessGate);
        }

        return guardInstance;
    }

    gate() {
        return this.accessGate;
    }

    /**
     * Create a Session Guard instance.
     * Fixed to match SessionGuard constructor: (name, client, provider)
     */
    createSessionGuard(name, config, context) {
        const provider = this.createUserProvider(config.provider);
        
        // Context typically looks like { session: req.session }
        // We validate it exists, but we pass the whole context object
        // because SessionGuard expects 'client.session'.
        if (!context.session) {
             console.warn(`[AuthManager] Warning: Creating session guard [${name}] without an active session.`);
        }

        return new SessionGuard(name, context, provider);
    }

    createUserProvider(name) {
        name = name || this.config.defaults.provider;

        if (this.providers[name]) {
            return this.providers[name];
        }

        const config = this.config.providers[name];
        if (!config) {
            throw new Error(`Auth provider [${name}] is not defined.`);
        }

        if (this.customProviderCreators[config.driver]) {
            const provider = this.customProviderCreators[config.driver](config, this.hasher);
            this.providers[name] = provider;
            return provider;
        }

        if (config.driver === 'memory') {
            const provider = new MemoryUserProvider(this.hasher, config.users || []);
            this.providers[name] = provider;
            return provider;
        }

        // Support for MongoDB provider if you have it implemented
        if (config.driver === 'mongo' || config.driver === 'database') {
             // Ensure you import MongoUserProvider if you use it here
             // const provider = new MongoUserProvider(this.hasher, config.model);
             // this.providers[name] = provider;
             // return provider;
        }

        throw new Error(`Auth user provider driver [${config.driver}] is not supported.`);
    }

    extend(driver, callback) {
        this.customGuardCreators[driver] = callback;
        return this;
    }

    provider(name, callback) {
        this.customProviderCreators[name] = callback;
        return this;
    }
}
