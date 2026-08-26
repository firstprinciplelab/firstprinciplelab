'use strict';

import http from 'node:http'; // Import native http
import mime from "../../../../mime/index.js";

const RE_NEWLINE = /[\r\n]+/g;
function fastSanitize(v) {
    if (typeof v !== "string") return String(v);
    return v.replace(RE_NEWLINE, " ").trim();
}

// 🔥 FIX: Extend native class directly
export class Response extends http.ServerResponse {
    
    status(code) {
        this.statusCode = code;
        return this;
    }

    set(field, value) {
        this.setHeader(field.toLowerCase(), fastSanitize(value));
        return this;
    }

    // ... inside Response class

    // Optimized JSON Helper
    json(data) {
        if (!this.headersSent) {
            // Optimization: Use setHeader directly avoids prototype lookup overhead of getHeader
            this.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        
        // 1. Null handling (Fastest)
        if (data === null) {
            this.end('null');
            return this;
        }

        // 2. String handling (Already serialized?)
        if (typeof data === 'string') {
            this.end(JSON.stringify(data)); // Double encode string to valid JSON string "val"
            return this;
        }

        // 3. Buffer handling (Send raw)
        if (Buffer.isBuffer(data)) {
            this.end(data);
            return this;
        }

        // 4. Standard Object (The Hot Path)
        // We trust V8's JSON.stringify. It's fast enough for 99% of use cases.
        const json = JSON.stringify(data);
        
        // Content-Length helps clients reuse connections (Keep-Alive) efficiently
        // avoiding chunked transfer encoding overhead for small payloads
        if (!this.headersSent) {
            this.setHeader('Content-Length', Buffer.byteLength(json));
        }
        
        this.end(json);
        return this;
    }

    // json(data) {
    //     if (!this.headersSent) {
    //         this.setHeader('Content-Type', 'application/json; charset=utf-8');
    //     }
    //     if (data === null) return this.end('null');
    //     if (typeof data === 'string') return this.end(JSON.stringify(data)); 
    //     this.end(JSON.stringify(data));
    //     return this;
    // }

    send(body) {
        if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
            return this.json(body);
        }
        if (typeof body === 'string' && !this.getHeader('Content-Type')) {
            this.setHeader('Content-Type', 'text/html; charset=utf-8');
        }
        this.end(body);
        return this;
    }

    render(view, options, callback) {
        if (!this.app) { // 'app' will be injected in server.js
            this.statusCode = 500;
            this.end("Internal Server Error");
            return;
        }
        this.app.render(view, options, (err, html) => {
            if (err) {
                if (callback) return callback(err);
                if (!this.headersSent) {
                    this.statusCode = 500;
                    this.end("Internal Server Error");
                }
                return;
            }
            this.send(html);
            if (callback) callback(null, html);
        });
        return this;
    }

    redirect(url) {
        this.statusCode = 302;
        this.setHeader('Location', url);
        this.end();
        return this;
    }
}

// No decorate function needed anymore!
export default { Response };