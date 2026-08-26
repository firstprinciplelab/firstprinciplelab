// src/plugins/server-schema-core-plugin.js
'use strict';import { SchemaManager } from "../../submodules/config/schema/index.js";

// moved import for { SchemaManager } // re-export or direct path

export default {
  name: 'server-schema-core-plugin',
  hooks: [{
    async afterCompile({ snapshot }) {
      const sm = new SchemaManager();
      sm.define('server', {
        port: { type: 'port', default: 8080, required: true }, // coerces & checks 0..65535
        tls:  { type: 'bool', default: false }
      }, { strict: true });

      const res = sm.validate(snapshot);  // -> { ok, errors, normalized }
      if (res.ok === false) {
        // Fail-closed if you like:
        throw Object.assign(new Error('server schema invalid'), { errors: res.errors });
      }
    }
  }]
};


