'use strict';

function mask(str, patterns) {
  const s = String(str);
  if (Array.isArray(patterns) === true) {
    let out = s;
    for (let i = 0; i < patterns.length; i += 1) {
      const p = patterns[i];
      if (typeof p === 'string' && p.length > 0) {
        out = out.split(p).join('***');
      } else if (p && typeof p.test === 'function') {
        out = out.replace(p, '***');
      }
    }
    return out;
  }
  return '***';
}

function redactObject(obj, predicate) {
  const pred = typeof predicate === 'function' ? predicate : () => false;
  function walk(node, path) {
    if (node && typeof node === 'object') {
      if (Array.isArray(node) === true) {
        return node.map((v, i) => walk(v, path.concat([`[${i}]`])));
      }
      const out = {};
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const p = path.length ? path.join('.') + '.' + k : k;
        const v = node[k];
        out[k] = pred(v, k, p) ? '***' : walk(v, path.concat([k]));
      }
      return out;
    }
    return node;
  }
  return walk(obj, []);
}

function rateLimitLogger(consoleLike, opts) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const burst = Number.isInteger(options.burst) && options.burst > 0 ? options.burst : 10;
  const perMs = Number.isInteger(options.perMs) && options.perMs > 0 ? options.perMs : 1000;

  let tokens = burst;
  let last = Date.now();

  function allow() {
    const now = Date.now();
    const refill = Math.floor((now - last) / perMs);
    if (refill > 0) {
      tokens = Math.min(burst, tokens + refill);
      last = now;
    }
    if (tokens > 0) { tokens -= 1; return true; }
    return false;
  }

  function wrap(method) {
    return function () {
      if (allow() === true) {
        try { return consoleLike[method].apply(consoleLike, arguments); } catch (_) {}
      }
    };
  }

  return {
    log: wrap('log'),
    info: wrap('info'),
    warn: wrap('warn'),
    error: wrap('error'),
    debug: wrap('debug')
  };
}

export default { mask, redactObject, rateLimitLogger };
export  { mask, redactObject, rateLimitLogger };


