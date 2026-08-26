// plugins/my-new-plugin.js
'use strict';
import { SchemaManager } from "../../submodules/config/schema/index.js";


// Optional: use SchemaManager to validate normalized config// moved import for { SchemaManager } // or your local path if not yet re-exported

class MyNewPlugin {
  install(ctx) {
    // ctx.api  -> the core ConfigService (read methods: get/has/keys/snapshot, hooks, etc.)
    // ctx.hooks(fnMap) -> register lifecycle hooks (beforeDiscover, afterCompile, onReloadComplete, ...)
    // ctx.log   -> logger ({info,warn,error,debug}) if provided
    // ctx.name  -> plugin name (optional)

    // (A) Optional schema (per-namespace) with friendly types
    const sm = new SchemaManager();
    sm.define('server', {
      port: { type: 'port', default: 8080, required: true },
      tls:  { type: 'bool', default: false }
    }, { strict: true }); // strict rejects extra keys under 'server' 

    // (B) Lifecycle hooks — zero cost if you register none
    ctx.hooks({
      // After the engine compiled refs/env/etc., we can validate and nudge defaults.
      async afterCompile({ snapshot }) {
        const res = sm.validate(snapshot);
        if (res.ok !== true) {
          const err = new Error('Schema validation failed (MyNewPlugin)');
          err.errors = res.errors;
          throw err; // fail-closed if your config runs in strict mode
        }

        // Example tweak: ensure db.driver default if missing
        snapshot.db = snapshot.db || {};
        if (!snapshot.db.driver) snapshot.db.driver = 'pg';

        // You can also record metrics/log here if you like
        if (ctx.log && typeof ctx.log.info === 'function') {
          ctx.log.info('[MyNewPlugin] afterCompile applied, server port=%s', snapshot.server?.port);
        }
      },

      // Called after an atomic reload/apply; you can observe the diff
      onReloadComplete({ diff }) {
        if (ctx.log && typeof ctx.log.debug === 'function') {
          ctx.log.debug('[MyNewPlugin] reload diff keys = %s', Object.keys(diff).length);
        }
      }
    });
  }
}

export default MyNewPlugin;


