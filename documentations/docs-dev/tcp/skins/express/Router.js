// src/submodules/tcp/skins/express/Router.js

class Node {
    constructor() {
        this.children = new Map(); // Static segments (e.g., "users")
        this.paramChild = null;    // Dynamic segment (e.g., ":id")
        this.wildcardChild = null; // Wildcard "*"
        this.handlers = {};        // Map<Method, Function>
        this.paramName = null;     // Stores "id" for ":id"
    }
}

export default class RadixRouter {
    constructor() {
        this.root = new Node();
    }

    /**
     * Register a route
     * @param {string} method - 'GET', 'POST', etc.
     * @param {string} path - '/users/:id'
     * @param {Function} handler
     */
    insert(method, path, handler) {
        let node = this.root;
        // Split path, filtering empty strings (handles leading/trailing slash)
        const segments = path.split('/').filter(s => s.length > 0);

        for (const segment of segments) {
            if (segment.startsWith(':')) {
                // Handle Parameter
                if (!node.paramChild) {
                    node.paramChild = new Node();
                    node.paramChild.paramName = segment.slice(1); // remove ':'
                }
                node = node.paramChild;
            } else if (segment === '*') {
                // Handle Wildcard
                if (!node.wildcardChild) {
                    node.wildcardChild = new Node();
                }
                node = node.wildcardChild;
                // Wildcards usually capture the rest, so we might stop here
                // depending on specific implementation requirements.
            } else {
                // Handle Static
                if (!node.children.has(segment)) {
                    node.children.set(segment, new Node());
                }
                node = node.children.get(segment);
            }
        }

        node.handlers[method] = handler;
    }

    /**
     * Find a match
     * @returns {Object|null} { handler, params }
     */
    lookup(method, path) {
        let node = this.root;
        const segments = path.split('/').filter(s => s.length > 0);
        const params = {};

        for (const segment of segments) {
            // 1. Try exact match
            if (node.children.has(segment)) {
                node = node.children.get(segment);
            }
            // 2. Try parameter match
            else if (node.paramChild) {
                node = node.paramChild;
                params[node.paramName] = segment;
            }
            // 3. Try wildcard (if we implemented it fully)
            else if (node.wildcardChild) {
                node = node.wildcardChild;
            }
            else {
                return null; // No match found
            }
        }

        const handler = node.handlers[method];
        if (!handler) return null;

        return { handler, params };
    }
}
