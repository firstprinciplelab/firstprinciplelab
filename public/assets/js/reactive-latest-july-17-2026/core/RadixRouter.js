// resources/assets/js/reactive/core/RadixRouter.js
import { withBudget } from "../libs/helpers.js"; // Your scheduler!

class Node {
    constructor(part = "") {
        this.part = part;      // The path segment (e.g., "users")
        this.children = {};    // Static children: "settings" -> Node
        this.paramNode = null; // Dynamic child: ":id" -> Node
        this.wildcard = null;  // Wildcard: "*" -> Node
        this.handler = null;   // The data/controller for this route
        this.meta = null;      // Auth, middleware, etc.
    }
}

export class RadixRouter {
    constructor() {
        this.root = new Node();
    }

    add(method, path, handler, meta) {
        const parts = path.split("/").filter(Boolean);
        let current = this.root;

        for (const part of parts) {
            if (part.startsWith(":")) {
                if (!current.paramNode) {
                    current.paramNode = new Node(part.slice(1)); // Store param name "id"
                }
                current = current.paramNode;
            } else if (part === "*") {
                if (!current.wildcard) {
                    current.wildcard = new Node("*");
                }
                current = current.wildcard;
            } else {
                if (!current.children[part]) {
                    current.children[part] = new Node(part);
                }
                current = current.children[part];
            }
        }

        // Store handlers by method at the leaf
        if (!current.handler) current.handler = {};
        current.handler[method.toUpperCase()] = { fn: handler, meta };
    }

    /**
     * Non-Blocking Lookup
     * Yields to the event loop if traversal takes too long (deep trees).
     */
    async lookup(method, path) {
        return withBudget(() => {
            const parts = path.split("/").filter(Boolean);
            let current = this.root;
            const params = {};

            // Traversal Loop
            for (let i = 0; i < parts.length; i++) {
                const part = parts[i];

                // 1. Static Match
                if (current.children[part]) {
                    current = current.children[part];
                } 
                // 2. Param Match (:id)
                else if (current.paramNode) {
                    current = current.paramNode;
                    params[current.part] = part; // Capture param value
                } 
                // 3. Wildcard Match (*)
                else if (current.wildcard) {
                    current = current.wildcard;
                    params['wildcard'] = parts.slice(i).join('/'); // Capture rest
                    break; // Wildcard consumes everything
                } 
                // 4. No Match
                else {
                    return null;
                }
            }

            const match = current.handler && current.handler[method.toUpperCase()];
            if (!match) return null;

            return {
                handler: match.fn,
                meta: match.meta,
                params
            };
        });
    }
}
