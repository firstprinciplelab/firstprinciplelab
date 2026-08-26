"use strict";

// index.js
// The public face of RawNode. Zero Proxies. Zero magic (mostly).

// --- 1. Node Internal Setup (Requested) ---
import { createRequire as __createRequire } from "node:module";
const require = __createRequire(import.meta.url);

// --- Server Imports ---
import { HTTPServer } from "./src/submodules/server/index.js";
import Router from "./src/submodules/router/index.js";
import { Request } from "./src/submodules/request/index.js";
import { Response } from "./src/submodules/response/index.js";


// 1. Factory function for the Server
// 1. Factory function for the Server
function createServer(options, ...rest) {
    // Backwards-compat with the prior Proxy behavior:
    // - normal call: createServer(options, extra...) used only `options`
    // - new-call: new DefaultExport(a, b, ...) forwarded ALL args to HTTPServer(...args)
    if (new.target) {
        return new HTTPServer(options, ...rest);
    }
    return new HTTPServer(options);
}


// --- Unified API Object ---
const api = {
    HTTPServer,
    Router,
    Request,
    Response,
    createServer,

};

// 1. Named Exports
export {
    // Server
    HTTPServer,
    Router,
    Request,
    Response,
    createServer,
};

// Attach the unified API directly onto the callable function (Express-style).
// This avoids Proxy overhead while keeping the same ergonomics:
//   import http from '...'; http(); http.Router; http.HTTPServer; etc.
Object.assign(createServer, api);

// Default export is now the callable function-with-properties (no Proxy).
export default createServer;

