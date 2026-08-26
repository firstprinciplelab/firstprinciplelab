'use strict';
// resources/assets/js/reactive/core/Router.js
import { RadixRouter } from "./RadixRouter.js";

export class Router {
    // constructor(engine, appContainer) {
    //     this.engine = engine;
    //     this.app = appContainer;
    //     this.trie = new RadixRouter();
    //     this.guards = [];
    constructor(engine, appContainer) {
        this.engine = engine;
        this.app = appContainer;
        this.trie = new RadixRouter(); // 🔥 The new engine
        this.guards = [];
        this.middlewareRegistry = new Map();
        
        // 🔥 NEW: Track the cleanup function of the current page
        this.currentCleanup = null; 

        // 1. Handle Navigation (GET)
        window.addEventListener("popstate", () => this.resolve(window.location.href, "GET"));

        // ... (Listeners for click/submit remain the same) ...
        // (Keep your existing click/submit listeners here)
        document.body.addEventListener("click", (e) => {
            const link = e.target.closest("a[href]");
            if (link && link.href.startsWith(window.location.origin)) {
                e.preventDefault();
                this.navigate(link.getAttribute("href"));
            }
        });
    }

    // --- Express API ---
    get(path, handler, meta) {
        this.trie.add("GET", path, handler, meta);
    }
    post(path, handler, meta) {
        this.trie.add("POST", path, handler, meta);
    }
    put(path, handler, meta) {
        this.trie.add("PUT", path, handler, meta);
    }
    delete(path, handler, meta) {
        this.trie.add("DELETE", path, handler, meta);
    }

    // Compatibility Wrapper (Maps 'add' to 'get' for your existing app.js)
    add(path, handler, meta) {
        this.get(path, handler, meta);
    }


    navigate(path) {
        window.history.pushState({}, "", path);
        this.resolve(window.location.href, "GET");
    }

    resolve(url, method) {
        const req = new Request(url, { method });
        this.resolveRequest(req);
    }

    async resolveRequest(req) {
        const url = new URL(req.url);
        const path = url.pathname;
        const method = req.method;

        // 1. Cleanup previous page (Stop WebSockets, Video Streams, etc.)
        if (this.currentCleanup && typeof this.currentCleanup === 'function') {
            this.currentCleanup();
            this.currentCleanup = null;
        }

        // 2. Lookup Route
        const match = await this.trie.lookup(method, path);
        if (!match) {
            this.app.innerHTML = `<h1>404 - Not Found</h1>`;
            return;
        }

        req.params = match.params || {};
        req.query = Object.fromEntries(url.searchParams.entries());

        // 3. Create Response with Globals
        const res = this._createResponse(req);

        // 4. Middleware
        // for (const guard of this.guards) {
        //     const result = await guard(req, res, match.meta);
        //     if (result === false) return;
        // }
        // 4. Middleware Pipeline (Global + Route-Specific)
        
        // A. Resolve Route-Specific Middleware
        const routeMiddlewareNames = (match.meta && match.meta.middleware) || [];
        const routeMiddleware = routeMiddlewareNames.map(name => {
            const fn = this.middlewareRegistry.get(name);
            if (!fn) console.warn(`Router: Middleware '${name}' not found.`);
            return fn;
        }).filter(Boolean);

        // B. Build Full Pipeline (Global + Route)
        const pipeline = [...this.guards, ...routeMiddleware];

        // C. Execute Pipeline
        for (const fn of pipeline) {
            const result = await fn(req, res, match.meta);
            
            // False = Cancel Request
            if (result === false) return;
            
            // String = Redirect Path
            if (typeof result === 'string') {
                res.redirect(result);
                return;
            }
        }

        // 5. Execute Handler & Capture Cleanup
        // If controller returns a function (closure), save it for next route change
        const cleanup = await match.handler(req, res);
        if (typeof cleanup === 'function') {
            this.currentCleanup = cleanup;
        }
    }

    /**
     * Register named middleware
     * @param {string} name 
     * @param {Function} handler (req, res, meta) => Promise<boolean|string|void>
     */
    alias(name, handler) {
        this.middlewareRegistry.set(name, handler);
    }

    beforeEach(fn) {
        this.guards.push(fn);
    }

    _createResponse(req) {
        return {
            // 🔥 NEW: Shared data for all views (like Express)
            locals: {},

            render: async (viewName, data = {}) => {
                let template = viewName;
                if (!viewName.includes("<") && !viewName.includes(" ")) {
                    const { loadView } = await import("../core/ViewLoader.js");
                    template = await loadView(viewName);
                }

                // Merge: Specific Data + Global Locals
                const finalData = { ...this._createResponse(req).locals, ...this.locals, ...data };

                const element = await this.engine.render(template, finalData);
                this.app.innerHTML = "";
                this.app.appendChild(element);
            },
            redirect: (toPath) => {
                this.navigate(toPath);
            },
            json: (data) => {
                this.app.textContent = JSON.stringify(data, null, 2);
            }
        };
    }
}
