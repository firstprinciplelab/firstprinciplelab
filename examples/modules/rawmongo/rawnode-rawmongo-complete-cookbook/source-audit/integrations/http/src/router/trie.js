// src/router/trie.js
// Segment trie for Express-like route patterns with params and wildcard.
// NOTE: We do NOT impose "static > param" precedence. We collect *all* matches
// then order by registration order to match Express semantics.
//
// IMPORTANT:
// Param names are per-route (Express behavior). A common trie pitfall is storing a
// single param name on the node edge, which breaks when multiple routes share the
// same shape but use different param names (e.g. /users/:id vs /users/:name).
// We avoid that by storing the param key list per handler record.

function createNode() {
  return {
    static: null,     // Map<string, node>
    param: null,      // node (param edge)
    wildcard: null,   // node
    // terminalHandlers: Map<method, Array<{ layer, keys }>>
    handlers: null,
  };
}

export class RouteTrie {
  constructor() {
    this.root = createNode();
  }

  add(method, path, routeLayer) {
    const { node, keys } = this._insert(path);
    if (!node.handlers) node.handlers = new Map();
    let arr = node.handlers.get(method);
    if (!arr) node.handlers.set(method, (arr = []));
    arr.push({ layer: routeLayer, keys });
  }


    /**
   * Return all matching routes for (method, pathname).
   * Output: Array<{ layer, params, keys }>
   */
  matchAll(method, pathname) {
    const out = [];
    const vals = [];

    this._walk(this.root, pathname, 0, method, vals, out);

    // Express semantics are by registration order
    if (out.length > 1) out.sort((a, b) => a.layer.order - b.layer.order);
    return out;
  }


  // /**
  //  * Return all matching routes for (method, pathname).
  //  * Output: Array<{ layer, params }>
  //  */
  // matchAll(method, pathname) {
  //   const out = [];
  //   const vals = [];

  //   this._walk(this.root, pathname, 0, method, vals, out);

  //   // Express semantics are by registration order
  //   out.sort((a, b) => a.layer.order - b.layer.order);
  //   return out;
  // }

  _insert(path) {
    let node = this.root;
    let i = 0;
    const keys = [];

    while (i < path.length) {
      // skip '/'
      if (path.charCodeAt(i) === 47) { i++; continue; }

      let j = i;
      while (j < path.length && path.charCodeAt(j) !== 47) j++;
      const seg = path.slice(i, j);

      if (seg === "*") {
        keys.push("0");
        if (!node.wildcard) node.wildcard = createNode();
        node = node.wildcard;
        i = j;
        break;
      }

      if (seg.charCodeAt(0) === 58) { // ':'
        keys.push(seg.slice(1));
        if (!node.param) node.param = createNode();
        node = node.param;
        i = j;
        continue;
      }

      if (!node.static) node.static = new Map();
      let next = node.static.get(seg);
      if (!next) {
        next = createNode();
        node.static.set(seg, next);
      }
      node = next;
      i = j;
    }

    return { node, keys };
  }

  _walk(node, path, idx, method, vals, out) {
    // consume '/'
    while (idx < path.length && path.charCodeAt(idx) === 47) idx++;

    if (idx >= path.length) {
      this._collect(node, method, vals, out);
      // wildcard can match empty remainder
      if (node.wildcard) {
        vals.push("");
        this._collect(node.wildcard, method, vals, out);
        vals.pop();
      }
      return;
    }

    let end = idx;
    while (end < path.length && path.charCodeAt(end) !== 47) end++;
    const seg = path.slice(idx, end);

    // Explore all possible branches (static/param/wildcard)
    if (node.static) {
      const next = node.static.get(seg);
      if (next) this._walk(next, path, end, method, vals, out);
    }

    if (node.param) {
      vals.push(seg);
      this._walk(node.param, path, end, method, vals, out);
      vals.pop();
    }

    if (node.wildcard) {
      vals.push(path.slice(idx));
      this._collect(node.wildcard, method, vals, out);
      vals.pop();
    }
  }

   _collect(node, method, vals, out) {
    if (!node.handlers) return;

    const pushFrom = (arr) => {
      if (!arr || arr.length === 0) return;
      for (let i = 0; i < arr.length; i++) {
        const rec = arr[i];
        const keys = rec.keys;
        const params = Object.create(null);
        for (let k = 0; k < keys.length; k++) params[keys[k]] = vals[k];
        out.push({ layer: rec.layer, params, keys });
      }
    };


    // Express: HEAD also matches GET routes (fallback)
    if (method === "HEAD") {
      pushFrom(node.handlers.get("HEAD"));
      pushFrom(node.handlers.get("GET"));
      pushFrom(node.handlers.get("ALL"));
      return;
    }

    pushFrom(node.handlers.get(method));
    pushFrom(node.handlers.get("ALL"));
  }
}
