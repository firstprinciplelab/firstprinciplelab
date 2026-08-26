"use strict";

// src/submodules/router/radix.js

const KIND_STATIC = 1;
const KIND_PARAM = 2;
const KIND_WILDCARD = 3;

class Node {
  constructor() {
    this.statics = new Map();
    this.param = null;
    this.wild = null;
    this.handlers = null;
    this.constraints = null;
    this.meta = null;
  }
}

function parseSeg(seg) {
  if (seg === "*") return { kind: KIND_WILDCARD };
  if (seg[0] !== ":") return { kind: KIND_STATIC, value: seg };
  const m = /^:([A-Za-z_][A-Za-z0-9_]*)(?:\((.+)\))?$/.exec(seg);
  if (!m) return { kind: KIND_PARAM, name: seg.slice(1) };
  return { kind: KIND_PARAM, name: m[1], re: m[2] ? new RegExp("^" + m[2] + "$") : null };
}

function matchConstraint(cHost, cVer, reqHost, reqVer, versionMatcher) {
  let score = 0;
  if (cHost !== "*") {
    if (cHost !== reqHost) return -1;
    score += 2;
  } else {
    score += 1;
  }
  if (cVer !== "*") {
    if (!reqVer || !versionMatcher(cVer, reqVer)) return -1;
    score += 2;
  } else {
    score += 1;
  }
  return score;
}

class Radix {
  constructor({
    caseSensitive = false,
    strictRouting = false,
    versionMatcher = null,
    ignoreDuplicateSlashes = false,
    maxParamLength = 0,
  } = {}) {
    this.caseSensitive = !!caseSensitive;
    this.strictRouting = !!strictRouting;
    this.versionMatcher = typeof versionMatcher === "function" ? versionMatcher : ((a, b) => a === b);
    this.ignoreDuplicateSlashes = !!ignoreDuplicateSlashes;
    this.maxParamLength = Number(maxParamLength) || 0;
    this.trees = Object.create(null);
  }

  add(method, path, compiledHandler, opts = {}) {
    method = method.toUpperCase();
    if (path === "" || path[0] !== "/") throw new Error('Paths must start with "/"');

    let cleanPath = path;
    if (this.ignoreDuplicateSlashes) cleanPath = cleanPath.replace(/\/{2,}/g, "/");
    // Only strip trailing slash if it's NOT the root path "/"
    if (!this.strictRouting && cleanPath.length > 1 && cleanPath.endsWith("/")) {
      cleanPath = cleanPath.slice(0, -1);
    }

    // Proper splitting
    const segsRaw = cleanPath.split("/").slice(1);

    if (!this.trees[method]) this.trees[method] = new Node();
    let cur = this.trees[method];
    const paramNames = [];

    for (let i = 0; i < segsRaw.length; i++) {
      const raw = segsRaw[i];
      const seg = parseSeg(raw);

      if (seg.kind === KIND_STATIC) {
        const key = this.caseSensitive ? seg.value : seg.value.toLowerCase();
        let nxt = cur.statics.get(key);
        if (!nxt) {
          nxt = new Node();
          cur.statics.set(key, nxt);
        }
        cur = nxt;
        continue;
      }

      if (seg.kind === KIND_PARAM) {
        if (!cur.param) cur.param = { name: seg.name, re: seg.re, node: new Node() };
        cur = cur.param.node;
        paramNames.push(seg.name);
        continue;
      }

      if (!cur.wild) cur.wild = new Node();
      cur = cur.wild;
      break;
    }

    const cons = opts && opts.constraints;
    if (cons && (cons.host || cons.version)) {
      if (!cur.constraints) cur.constraints = [];
      cur.constraints.push({
        handler: compiledHandler,
        host: cons.host ? String(cons.host).toLowerCase() : "*",
        version: cons.version != null ? String(cons.version) : "*"
      });
    } else {
      cur.handlers = compiledHandler;
    }

    cur.meta = cur.meta || { methods: new Set(), options: opts };
    cur.meta.methods.add(method);
    if (!cur.meta.paramNames) cur.meta.paramNames = paramNames.slice();
  }

  lookup(method, path, constraints) {
    const t = this.trees[method];
    if (!t) return null;

    const len = path.length;
    let i = 0;
    // FIX: Only skip leading slash if path is longer than 0
    if (len > 0 && path.charCodeAt(0) === 47) i = 1;

    let cur = t;
    const params = Object.create(null);

    while (i <= len) {
      let end = path.indexOf('/', i);
      if (end === -1) end = len;

      if (end === i) {
        if (this.ignoreDuplicateSlashes) {
          if (i >= len) break;
          i = end + 1;
          continue;
        }
      }

      // FIX: Only break for trailing slash if path is NOT root ('/')
      // This ensures '/' correctly matches the "" child node.
      if (!this.strictRouting && i >= len && len > 1) break;

      const rawSeg = path.substring(i, end);
      const searchSeg = this.caseSensitive ? rawSeg : rawSeg.toLowerCase();

      const nxt = cur.statics.get(searchSeg);
      if (nxt) {
        cur = nxt;
        i = end + 1;
        continue;
      }

      if (cur.param) {
        const { name, re, node } = cur.param;
        if (this.maxParamLength > 0 && rawSeg.length > this.maxParamLength) return null;
        if (!re || re.test(rawSeg)) {
          params[name] = rawSeg;
          cur = node;
          i = end + 1;
          continue;
        }
      }

      if (cur.wild) {
        params["*"] = path.substring(i);
        cur = cur.wild;
        break;
      }

      return null;
    }

    if (!cur) return null;

    let handler = cur.handlers;
    if (cur.constraints) {
      const reqHost = constraints && constraints.host ? constraints.host.toLowerCase() : null;
      const reqVer = constraints ? constraints.version : null;
      let best = null, bestScore = -1;
      for (let j = 0; j < cur.constraints.length; j++) {
        const c = cur.constraints[j];
        const score = matchConstraint(c.host, c.version, reqHost, reqVer, this.versionMatcher);
        if (score > bestScore) { bestScore = score; best = c.handler; }
      }
      if (best) handler = best;
    }

    if (handler) {
      return { handler, params, paramNames: (cur.meta && cur.meta.paramNames) ? cur.meta.paramNames : [] };
    }
    return null;
  }

  allowedFor(path) {
    const methods = Object.keys(this.trees);
    if (methods.length === 0) return null;
    const allowed = [];
    const dummyCons = { host: "*", version: "*" };
    for (let i = 0; i < methods.length; i++) {
      if (this.lookup(methods[i], path, dummyCons)) allowed.push(methods[i]);
    }
    return allowed.length ? allowed.sort() : null;
  }
}

export default Radix;
export { Radix };
