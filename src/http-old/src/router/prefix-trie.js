// src/router/prefix-trie.js
// Prefix trie for .use() middleware paths.
// Supports static segments, params (":id"), and terminal wildcards ("*").
// Collects all matching middleware layers in global registration order.

function createNode() {
  return {
    static: null,    // Map<string, node>
    param: null,     // node (param edge)
    wildcard: null,  // node
    // Array<{ layer: MiddlewareLayer, keys: string[] }>
    layers: null,
  };
}

function pushLayer(node, layer, keys) {
  if (!node.layers) node.layers = [];
  // Store param keys per layer to preserve correct names when multiple patterns
  // share the same shape (e.g. /:id vs /:name).
  node.layers.push({ layer, keys });
}

// export class PrefixTrie {
//   constructor() {
//     this.root = createNode();
//   }

export class PrefixTrie {
  constructor() {
    this.root = createNode();

    // Fast path: only "/" mounts exist (common in big middleware stacks).
    // If true, match() can return a cached array without any traversal/merge.
    this._onlyRoot = true;
    this._rootOut = null; // Array<{ layer, params:null, matchLen:0 }>
  }


   add(path, layer) {
    let node = this.root;
    const keys = [];

    if (path === "/" || path === "") {
      pushLayer(node, layer, keys);

      // Maintain cached output for the root-only fast path.
      if (this._onlyRoot) {
        if (!this._rootOut) this._rootOut = [];
        this._rootOut.push({ layer, params: null, matchLen: 0 });
      }
      return;
    }

    // Any non-root mount disables the root-only fast path.
    this._onlyRoot = false;
    this._rootOut = null;


    let i = 0;
    while (i < path.length) {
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

    pushLayer(node, layer, keys);
  }

  /**
   * Return matches in registration order.
   * Output: Array<{ layer, params|null, matchLen:number }>
   */
   match(pathname) {
    if (this._onlyRoot) return this._rootOut || [];

    const lists = [];


    if (this.root.layers && this.root.layers.length) {
      lists.push({ arr: this.root.layers, vals: [], matchLen: 0 });
    }

    const vals = [];
    this._walk(this.root, pathname, 0, vals, 0, lists);

    if (lists.length === 0) return [];

    // k-way merge lists by layer.order (each list is ordered by insertion)
    const idx = new Array(lists.length).fill(0);
    const out = [];

    while (true) {
      let bestList = -1;
      let bestOrder = Infinity;

      for (let li = 0; li < lists.length; li++) {
        const arr = lists[li].arr;
        const pi = idx[li];
        if (pi >= arr.length) continue;
        const ord = arr[pi].layer.order;
        if (ord < bestOrder) {
          bestOrder = ord;
          bestList = li;
        }
      }

      if (bestList === -1) break;

      const list = lists[bestList];
      const rec = list.arr[idx[bestList]++];
      const keys = rec.keys;

          let params = null;

      // Default: mounted routers do NOT receive mount params unless mergeParams is enabled.
      // Avoid allocating params objects for router layers.
      if ((!rec.layer.isRouter || rec.layer.mergeParams) && keys && keys.length) {
        params = Object.create(null);
        for (let k = 0; k < keys.length; k++) params[keys[k]] = list.vals[k];
      }

      out.push({ layer: rec.layer, params, matchLen: list.matchLen });

    }

    return out;
  }

  _walk(node, path, idx, vals, matchLen, lists) {
    // consume '/'
    while (idx < path.length && path.charCodeAt(idx) === 47) idx++;

    if (idx >= path.length) {
      // wildcard can match empty remainder
      if (node.wildcard && node.wildcard.layers && node.wildcard.layers.length) {
        vals.push("");
        lists.push({ arr: node.wildcard.layers, vals: vals.slice(), matchLen: path.length });
        vals.pop();
      }
      return;
    }

    let end = idx;
    while (end < path.length && path.charCodeAt(end) !== 47) end++;
    const seg = path.slice(idx, end);

    // static
    if (node.static) {
      const next = node.static.get(seg);
      if (next) {
        if (next.layers && next.layers.length) {
          lists.push({ arr: next.layers, vals: vals.slice(), matchLen: end });
        }
        this._walk(next, path, end, vals, end, lists);
      }
    }

    // param
    if (node.param) {
      vals.push(seg);
      const next = node.param;
      if (next.layers && next.layers.length) {
        lists.push({ arr: next.layers, vals: vals.slice(), matchLen: end });
      }
      this._walk(next, path, end, vals, end, lists);
      vals.pop();
    }

    // wildcard (terminal)
    if (node.wildcard && node.wildcard.layers && node.wildcard.layers.length) {
      vals.push(path.slice(idx));
      lists.push({ arr: node.wildcard.layers, vals: vals.slice(), matchLen: path.length });
      vals.pop();
    }
  }
}
