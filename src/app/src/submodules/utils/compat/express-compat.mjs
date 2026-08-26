// Attaches app.expressCompat() to the HTTPServer prototype (ESM).
import adapters from "./express.js";

function compileExpressStack(stack) {
  const fns = stack.slice();
  return function run(req, res, next) {
    let idx = 0;
    function done(err) {
      if (err) return next(err);
      if (!res.writableEnded) return next();
    }
    function dispatch(i, err) {
      for (let k = i; k < fns.length; k++) {
        const fn = fns[k];
        try {
          if (err) {
            if (fn.length === 4) return fn(err, req, res, (e) => dispatch(k + 1, e));
          } else {
            if (fn.length < 4) return fn(req, res, (e) => dispatch(k + 1, e));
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
      logger: (opts) => add(adapters.logger(opts)),
      json: (opts) => add(adapters.jsonParser(opts)),
      urlencoded: (opts) => add(adapters.urlencodedParser(opts)),
      cookieParser: (secret) => add(adapters.cookieParser(secret)),
      cors: (opts) => add(adapters.simpleCors(opts)),
      conditionalGet: (opts) => add(adapters.conditionalGet(opts)),
      install: () => {
        const compiled = compileExpressStack(stack);
        app.use(mount, function __expressCompat(req, res, next) { compiled(req, res, next); });
        return app;
      },
    };
    return api;
  };
}
