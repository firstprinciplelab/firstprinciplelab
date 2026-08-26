'use strict';

// ---------------------------------------------------------------------------
// Load ConfigCore (local override if exists, otherwise fallback to core path)
// ---------------------------------------------------------------------------
let ConfigCore;

try {
    // Local override, e.g. project-level ./config.js
    const mod = await import('./config.js');
    ConfigCore = mod.default || mod.ConfigCore || mod;
} catch (_e) {
    // Fallback to internal core implementation
    const mod = await import('./submodules/config/config/index.js');
    ConfigCore = mod.default || mod.ConfigCore || mod;
}

// ---------------------------------------------------------------------------
// Turn a core instance into a callable façade
// callable("db") → cfg.ns("db")
// callable.get(), callable.load(), callable.reload(), etc.
// ---------------------------------------------------------------------------
function toCallable(cfg) {
    function callable(ns) {
        return cfg.ns(String(ns || ''));
    }

    return new Proxy(callable, {
        apply(_t, _this, args) {
            const ns = (args && args[0] !== undefined) ? String(args[0]) : '';
            return cfg.ns(ns);
        },
        get(_t, prop) {
            const v = cfg[prop];
            return typeof v === 'function' ? v.bind(cfg) : v;
        },
        set(_t, prop, value) {
            cfg[prop] = value;
            return true;
        },
        has(_t, prop) {
            return prop in cfg;
        },
        ownKeys() {
            return Reflect.ownKeys(cfg);
        },
        getOwnPropertyDescriptor(_t, prop) {
            return Object.getOwnPropertyDescriptor(cfg, prop);
        }
    });
}

// ---------------------------------------------------------------------------
// Eager singleton instance (backward-compatible default behavior)
// ---------------------------------------------------------------------------
const __instanceCore = new ConfigCore({});
const __singleton = toCallable(__instanceCore);

// ---------------------------------------------------------------------------
// Dual-purpose Config export:
//   - new Config(opts) → new instance
//   - Config('db') → ns() on singleton
//   - Config({opts}) → factory for new instance
// ---------------------------------------------------------------------------
function Config(arg) {
    // new Config(opts)
    if (this instanceof Config) {
        const core = new ConfigCore(arg);
        return toCallable(core);
    }

    // Config("db")
    if (typeof arg === 'string') {
        return __singleton(arg);
    }

    // Config()
    if (arg === undefined) {
        return __singleton;
    }

    // Config({opts})
    const core = new ConfigCore(arg);
    return toCallable(core);
}

// ---------------------------------------------------------------------------
// Extra utility exports
// ---------------------------------------------------------------------------
Config.create = (opts) => toCallable(new ConfigCore(opts));
Config.ConfigCore = ConfigCore;
Config.instance = __singleton; // legacy compatibility

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------
export default Config;        // default import:  import Config from 'rawnode-config'
export { Config, ConfigCore, __singleton as instance, __singleton as config };


