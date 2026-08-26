'use strict';

// src/http/routing/Node.js

export const NODE_TYPES = {
  STATIC: 0,
  PARAM: 1,     // :id
  WILDCARD: 2   // * or *path
};

/**
 * Ultra-optimized routing trie node.
 *
 * Intentional design:
 * - Keep the Node "shape" stable for V8 (fixed set of properties).
 * - Store static children in either:
 *   - `s`  : small Array<Node> (fast linear scan, avoids substring allocations)
 *   - `sm` : Map<hash:number, Node|Node[]> (large fan-out, O(1) average)
 */
export class Node {
  constructor(kind = NODE_TYPES.STATIC, segment = '') {
    this.kind = kind;

    // Segment label (STATIC nodes only; PARAM/WILDCARD use placeholders)
    this.segment = segment;
    this.len = segment.length;
    this.fc = this.len ? segment.charCodeAt(0) : 0; // first char code

    // Precomputed FNV-1a 32-bit hash for STATIC segments
    this.h = 0;

    // Static children representations
    this.s = null;   // Array<Node> | null
    this.sm = null;  // Map<number, Node | Array<Node>> | null

    // Dynamic children
    this.paramChild = null;     // Node | null
    this.wildcardChild = null;  // Node | null

    // Leaf handler
    this.handler = null;

    // PARAM: "id" from ":id"
    // WILDCARD: "*" from "*" or "path" from "*path"
    this.paramName = null;
  }
}


