import adapters from "./express.js/index.js";

"use strict";

// Attaches app.expressCompat() to the HTTPServer prototype (CJS).
// Compiles Express-style middleware stacks into a single fast handler.// moved import for adapters

function compileExpressStack(stack) {
  // Returns (req, res, next) that executes the compiled chain.
  const fns = stack.slice(); // stable copy
  return function run(req, res, next) {
    let idx = 0;

    function done(err) {
      if (err) return next(err);
      // Only continue the rawnode pipeline if the response hasn't ended.
      if (!res.writableEnded) return next();
      // If already ended (e.g., CORS preflight 204), do nothing.
    }

    function dispatch(i, err) {
      for (let k = i; k < fns.length; k++) {
        const fn = fns[k];
        try {
          if (err) {
            // Seek error handlers (4-arity)
            if (fn.length === 4) {
              return fn(err, req, res, (e) => dispatch(k + 1, e));
            }
            // Skip non-error MW while recovering
          } else {
            // Normal flow: skip 4-arity error middleware
            if (fn.length < 4) {
              return fn(req, res, (e) => dispatch(k + 1, e));
            }
          }
        } catch (e) {
          return dispatch(k + 1, e);
        }
      }
      return done(err);
    }

    dispatch(0, null);
  };
}

export default function attachExpressCompat(HTTPServerProto) {
  if (HTTPServerProto.expressCompat) return; // idempotent
  HTTPServerProto.expressCompat = function expressCompat({ mount = "/", stage = "preHandler" } = {}) {
    const app = this;
    const stack = [];
    const add = (fn) => { if (typeof fn === "function") stack.push(fn); return api; };

    const api = {
      // Generic registration
      use: (...mws) => {
        for (let i = 0; i < mws.length; i++) {
          const m = mws[i];
          if (!m) continue;
          if (Array.isArray(m)) { for (let j=0;j<m.length;j++) add(m[j]); }
          else add(m);
        }
        return api;
      },
      adapt: (mw) => add(mw),

      // Built-ins from compat/express.js
      logger: (opts) => add(adapters.logger(opts)),
      json: (opts) => add(adapters.jsonParser(opts)),
      urlencoded: (opts) => add(adapters.urlencodedParser(opts)),
      cookieParser: (secret) => add(adapters.cookieParser(secret)),
      cors: (opts) => add(adapters.simpleCors(opts)),
      conditionalGet: (opts) => add(adapters.conditionalGet(opts)),

      // Finalize: compile once and insert into the app pipeline.
      install: () => {
        const compiled = compileExpressStack(stack);
        // Insert as a single middleware; rawnode-http's app.use mirrors Express.
        app.use(mount, function __expressCompat(req, res, next) { compiled(req, res, next); });
        return app;
      },
    };

    return api;
  };
};
module.exports.default = module.exports
export const default = module.exports;
