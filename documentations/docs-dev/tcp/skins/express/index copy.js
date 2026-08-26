'use strict';

// src/submodules/tcp/skins/express/index.js


import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import { frameMessage, unframe } from '../../utils/Framer.js';
import RadixRouter from './Router.js';

// --- REQUEST OBJECT ---
class Request {
    constructor(socket, data, params) {
        this.socket = socket;
        this.body = data.body || {};
        this.path = data.path || '/';
        this.method = (data.method || 'GET').toUpperCase();
        this.headers = data.headers || {};
        this.params = params || {};
    }
}

// --- RESPONSE OBJECT (FIXED) ---
class Response {
    constructor(socket) {
        this.socket = socket;
        this.headersSent = false;
        this.statusCode = 200; // Default to 200 OK
    }

	sendFile(filepath) {
        if (this.headersSent) return;
        this.headersSent = true;

        // 1. Send Metadata (JSON) so client knows what's coming
        const stats = fs.statSync(filepath);
        this.json({
            type: 'file-start',
            name: filepath,
            size: stats.size
        });

        // 2. Create Stream
        const stream = fs.createReadStream(filepath, { highWaterMark: 16 * 1024 }); // 16KB chunks

        stream.on('data', (chunk) => {
            // Frame as BINARY (Type 2)
            // Note: You must update frameMessage usage to support Buffer passing
            const [header, body] = frameMessage(chunk);
            this.socket.write(Buffer.concat([header, body]));
        });

        stream.on('end', () => {
            // Optional: Send "File End" JSON signal
        });
    }

    /**
     * Set the status code (Chainable)
     * e.g., res.status(404).json(...)
     */
    status(code) {
        this.statusCode = code;
        return this;
    }

    json(data) {
        if (this.headersSent) return;
        this.headersSent = true;

        // FIX: Use this.statusCode instead of hardcoded 200
        const [header, body] = frameMessage({
            status: this.statusCode,
            body: data
        });

        this.socket.write(Buffer.concat([header, body]));
    }
}

// --- THE EXPRESS SKIN APP ---
export default class ExpressSkin extends EventEmitter {
    constructor() {
        super();
        this.buffers = new WeakMap();
        this.globalMiddleware = [];
        this.router = new RadixRouter();

        ['get', 'post', 'put', 'delete', 'patch'].forEach(verb => {
            this[verb] = (path, fn) => {
                this.router.insert(verb.toUpperCase(), path, fn);
            };
        });
    }

    use(fn) {
        this.globalMiddleware.push(fn);
    }

    onConnection(socket) {
        this.buffers.set(socket, Buffer.alloc(0));
    }

    onDisconnect(socket) {
        this.buffers.delete(socket);
    }

    onData(socket, chunk) {
        let prev = this.buffers.get(socket) || Buffer.alloc(0);
        let buffer = prev.length > 0 ? Buffer.concat([prev, chunk]) : chunk;
        let offset = 0;

        while (true) {
            const frame = unframe(buffer, offset);
            if (!frame) break;
            this._handlePacket(socket, frame.payload);
            offset += frame.length;
        }

        if (offset < buffer.length) {
            this.buffers.set(socket, buffer.subarray(offset));
        } else {
            this.buffers.set(socket, Buffer.alloc(0));
        }
    }

    _handlePacket(socket, payload) {
        try {
            const json = JSON.parse(payload.toString());
            const method = (json.method || 'GET').toUpperCase();
            const path = json.path || '/';

            const match = this.router.lookup(method, path);

            const req = new Request(socket, json, match ? match.params : {});
            const res = new Response(socket);

            const stack = [...this.globalMiddleware];
            if (match) {
                stack.push(match.handler);
            }

            this._runStack(req, res, stack, 0);

        } catch (e) {
            console.error('Request Error', e);
        }
    }

    _runStack(req, res, stack, index) {
        if (index >= stack.length) {
            // End of stack reached with no response sent
            if (!res.headersSent) {
                // FIX: Use .status(404) here
                res.status(404).json({ error: 'Not Found' });
            }
            return;
        }

        const fn = stack[index];
        try {
            fn(req, res, () => this._runStack(req, res, stack, index + 1));
        } catch (err) {
            console.error('Middleware Error:', err);
            // Optional: Send 500 if middleware crashes
            if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' });
        }
    }
}
