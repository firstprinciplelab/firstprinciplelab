'use strict';

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

import net from "node:net";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import fs from "node:fs/promises";
import cluster from "node:cluster";
import os from "node:os";
import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";

import Router from "../router/index.js";
import { createStaticMiddleware } from "../middlewares/static-middleware/index.js";

// --- Native Classes ---
import { Request } from "../request/index.js";
import { Response } from "../response/index.js";

// --- Ecosystem Imports ---
import Logger from "../logger/index.js";
// import NativeCache from "../cache/native.js";
import { RawNodeCache } from "../../../../cache/index.js";
import TaskQueue from "../queue/index.js";
import { createClient as createRedisClient } from "../../../../redis/index.js";
import { WebSocketServer } from "../../../../ws/index.js";

// --- SKINS ---
import { EventSocket } from "../../../../ws/skins/events/socket.js";
import { RoomManager } from "../../../../ws/skins/events/room-manager.js";
import { App as UdpApp } from "../../../../udp/index.js";

// --- ORM, Auth & Session ---
import { MongoClient, Model } from "../../../../rawmongo/index.js";
import { AuthManager } from "../../../../auth/auth-manager.js"; 
import { SessionManager, NativeStore } from "../../../../session/index.js";
import { MongoUserProvider } from "../../../../auth/providers/mongo-provider.js";

const DEFAULTS = {
    cluster: false,
    http2: false,
    tls: null,
    trustProxy: false,
    caseSensitive: false,
    strictRouting: false,
    requestTimeout: 300_000,
    keepAliveTimeout: 5_000,
    maxHeaderSize: 16 * 1024,
    bodyLimits: { maxBytes: 1024 * 1024, enforceContentType: false },
    logging: false,
    redis: null,
    cacheMode: 'memory',
    tcpSkin: null,
    udp: {},
    security: {
        hsts: false,
        xfo: "SAMEORIGIN",
        nosniff: true,
        referrerPolicy: "strict-origin-when-cross-origin",
        corp: "same-origin",
        csp: null,
        xssFilter: "0",
        dnsPrefetchControl: "off"
    },
    // 🔥 NEW: Native CORS Configuration
    cors: {
        enabled: false,
        origin: "*",
        methods: "GET,HEAD,PUT,PATCH,POST,DELETE",
        allowedHeaders: "Content-Type,Authorization,X-Requested-With",
        credentials: false,
        maxAge: 86400
    }
};

class HTTPServer extends EventEmitter {
    constructor(options = {}) {
        super();
        this.config = { ...DEFAULTS, ...options };

        // 1. Core Managers
        this.rooms = new RoomManager();
        this._namespaces = new Map();

        // 2. HTTP Router
        this.router = new Router({
            caseSensitive: this.config.caseSensitive,
            strictRouting: this.config.strictRouting,
            ignoreDuplicateSlashes: this.config.ignoreDuplicateSlashes,
            trustProxy: this.config.trustProxy,
            metrics: this.config.metrics,
            serverTiming: this.config.serverTiming
        });
        this.router.app = this;

        // 3. UDP Engine
        this.udp = new UdpApp(this.config.udp);

        // 4. TCP Skin
        this.tcpSkin = this.config.tcpSkin;

        // 5. Redis
        if (this.config.redis) {
            try {
                this.redis = createRedisClient(this.config.redis);
                this.redis.on('error', (err) => this.emit('error', err));
                this.redis.on('ready', () => this.emit('redis:ready'));
            } catch (err) { console.error("Failed to initialize RawNodeRedis:", err); }
        }

        // 6. Cache
      // ============================================================
        // 6. HIGH-PERF CACHE (L1 Memory + L2 Redis)
        // ============================================================
        // We use RawNodeCache which handles Min-Heap TTL, Stampede Protection, 
        // and automatic L2 synchronization with Redis if available.
        
        this.cache = new RawNodeCache({
            stdTTL: this.config.cacheTTL || 0,
            checkperiod: 600,
            maxItems: this.config.cacheSize || 50000,
            // If Redis is configured, pass it to enable L2 caching automatically
            redis: this.config.redis 
        });

        // Forward cache errors to the main server
        this.cache.on('error', (err) => this.emit('error', err));

        // 7. Logger
        if (this.config.logging) {
            this.logger = new Logger(this.config.logging);
        } else {
            this.logger = { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, log: () => {}, flushSync: () => {} };
        }

        // 8. Session Manager (Fix for "undefined" error)
        if (this.config.session) {
            this.sessionManager = new SessionManager({
                secret: this.config.session.secret,
                cookieName: this.config.session.cookieName || 'sid',
                cookieOptions: {
                    secure: false,
                    httpOnly: true,
                    maxAge: 86400,
                    ...this.config.session.cookie
                },
                store: new NativeStore({ 
                    ttl: 86400000,
                    redis: this.config.redis 
                })
            });
        }

        // 9. Auth Manager & ORM
        if (this.config.mongo) {
            this.mongo = new MongoClient(this.config.mongo.url, {
                minPoolSize: this.config.mongo.minPoolSize || 1,
                maxPoolSize: this.config.mongo.maxPoolSize || 10,
                ...this.config.mongo.options
            });
            Model.setClient(this.mongo);
            if (this.cache) Model.setCache(this.cache);

            this.mongo.connect().then(() => {
                this.emit('mongo:ready');
                console.log('🔌 RawMongo ORM Connected');
            }).catch(err => {
                console.error('❌ RawMongo Connection Failed:', err);
            });

            // Initialize Auth only if Mongo + Auth Config exists
            if (this.config.auth) {
                 this.auth = new AuthManager({
                    defaults: { guard: 'web', provider: 'users' },
                    hashing: { cost: 16384 },
                    guards: {
                        web: { driver: 'session', provider: 'users' },
                        api: { driver: 'token', provider: 'users' }
                    },
                    providers: {
                        users: { driver: 'mongo' }
                    }
                });

                this.auth.provider('mongo', (config, hasher) => {
                    return new MongoUserProvider(hasher, this.config.auth.userModel);
                });
            }
        }

        // 10. Plugins & Views
        this._pluginQueue = [];
        this._ready = Promise.resolve();
        this._engines = new Map();
        this._settings = new Map();
        this._locals = Object.create(null);

        this.set("views", path.join(process.cwd(), "views"));
        this.set("view engine", "html");

        this.engine("html", async (filePath, locals, cb) => {
            try {
                const content = await fs.readFile(filePath, "utf8");
                const rendered = content.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) =>
                    locals[key] !== undefined ? String(locals[key]) : ""
                );
                cb(null, rendered);
            } catch (err) { cb(err); }
        });

        // 11. Global Hooks (CORS is applied here)
        this.router._hooks.preMatch.push((req, res) => this._applyDefaultHeaders(req, res));
        if (this.config.bodyLimits) this.router._hooks.preMatch.push((req, res) => this._earlyBodyGuard(req, res));
        if (this.config.hooks) {
            if (this.config.hooks.onRequest) this.config.hooks.onRequest.forEach(fn => this.router._hooks.beforeDispatch.push(fn));
            if (this.config.hooks.onResponse) this.config.hooks.onResponse.forEach(fn => this.router._hooks.afterDispatch.push(fn));
        }
    }

    createQueue(worker, concurrency = 1) { return new TaskQueue(worker, concurrency); }

    register(pluginFn, opts = {}) {
        this._ready = this._ready.then(() => {
            return new Promise((resolve, reject) => {
                const done = (err) => err ? reject(err) : resolve();
                try {
                    const result = pluginFn(this, opts, done);
                    if (result && typeof result.then === 'function') result.then(resolve).catch(reject);
                    else if (pluginFn.length < 3) resolve();
                } catch (err) { reject(err); }
            });
        });
        return this;
    }

    decorate(target, prop, value) {
        if (target === 'app') { this[prop] = value; return this; }
        return this;
    }

    of(path) {
        if (!path.startsWith('/')) path = '/' + path;
        if (!this._namespaces.has(path)) {
            this._namespaces.set(path, {
                rooms: new RoomManager(),
                events: new EventEmitter()
            });
        }
        return this._namespaces.get(path).events;
    }

    listen(port = 3000, host = "0.0.0.0") {
        return this._ready.then(() => {
            return new Promise((resolve, reject) => {
                if (this.config.cluster && cluster.isPrimary) {
                    const numCPUs = typeof this.config.cluster === 'number' ? this.config.cluster : os.cpus().length;
                    console.log(`[Master] Forking ${numCPUs} workers on PID ${process.pid}...`);
                    for (let i = 0; i < numCPUs; i++) cluster.fork();
                    cluster.on('exit', (worker) => {
                        console.log(`[Master] Worker ${worker.process.pid} died. Restarting...`);
                        cluster.fork();
                    });
                    return resolve(this);
                }

                const serverOptions = {
                    IncomingMessage: Request,
                    ServerResponse: Response
                };

                let httpServer;
                if (this.config.tls) {
                    httpServer = https.createServer({ ...this.config.tls, ...serverOptions });
                } else {
                    httpServer = http.createServer(serverOptions);
                }

                this.server = httpServer;
                this.router.compile();

                httpServer.on("request", (req, res) => {
                    req.app = this;
                    res.app = this;
                    req.res = res;
                    res.req = req;
                    this.router.dispatch(req, res);
                });

                httpServer.on("error", (err) => {
                    if (this.listenerCount("error") > 0) this.emit("error", err);
                    reject(err);
                });

                this.ws = new WebSocketServer({ server: httpServer });
                this._attachWsListeners();

                const useSniffer = this.tcpSkin !== null;

                if (!useSniffer) {
                    httpServer.listen(port, host, () => {
                        const info = {
                            port,
                            address: host,
                            pid: process.pid,
                            mode: 'Bare Metal (Direct HTTP)'
                        };
                        if (this.config.udp) this.udp.listen(port).catch(e => console.error("UDP Error", e));
                        this.emit("listening", info);
                        resolve(this);
                    });
                } else {
                    this.netServer = net.createServer((socket) => {
                        socket.once('data', (chunk) => {
                            socket.pause();
                            const firstByte = chunk[0];
                            if (firstByte === 22 || (firstByte > 32 && firstByte < 127)) {
                                socket.unshift(chunk);
                                httpServer.emit('connection', socket);
                            } else if (this.tcpSkin) {
                                this.tcpSkin.onConnection(socket);
                                this.tcpSkin.onData(socket, chunk);
                                socket.on('data', (c) => this.tcpSkin.onData(socket, c));
                                socket.on('end', () => this.tcpSkin.onDisconnect(socket));
                                socket.on('error', (e) => console.error("TCP Error", e));
                            } else {
                                socket.destroy();
                            }
                            socket.resume();
                        });
                    });
                    this.udp.listen(port).catch(e => {});
                    this.netServer.listen(port, host, () => {
                        const info = {
                            port,
                            address: host,
                            mode: 'Universal (TCP/HTTP Mux)'
                        };
                        this.emit("listening", info);
                        resolve(this);
                    });
                }
            });
        });
    }

    _attachWsListeners() {
        this.ws.on('connection', (coreWs, req) => {
            if (this.listenerCount('websocket') > 0) {
                this.emit('websocket', coreWs, req);
            }
            if (this.listenerCount('connection') > 0) {
                if (!coreWs.id) coreWs.id = randomUUID();
                const socket = new EventSocket(coreWs, this.rooms);
                this.emit('connection', socket, req);
            }
            const pathname = req.url.split('?')[0];
            if (this._namespaces.has(pathname)) {
                const ns = this._namespaces.get(pathname);
                if (!coreWs.id) coreWs.id = randomUUID();
                const socket = new EventSocket(coreWs, ns.rooms);
                ns.events.emit('connection', socket, req);
            }
        });
    }

    // --- Routes ---
    usePreRouting(fn) { this.router._hooks.preMatch.push(fn); return this; }
    useGlobal(fn) { return this.use('/', fn); }
    useAfterRoutes(fn) { this.router._hooks.afterDispatch.push(fn); return this; }
    usePost(fn) { return this.useAfterRoutes(fn); }
    useFinally(fn) { this.router._hooks.finally.push(fn); return this; }
    use(base, ...fns) { this.router.use(base, ...fns); return this; }
    get(path, ...fns) { this.router.get(path, ...fns); return this; }
    post(path, ...fns) { this.router.post(path, ...fns); return this; }
    put(path, ...fns) { this.router.put(path, ...fns); return this; }
    delete(path, ...fns) { this.router.delete(path, ...fns); return this; }
    patch(path, ...fns) { this.router.patch(path, ...fns); return this; }
    head(path, ...fns) { this.router.head(path, ...fns); return this; }
    options(path, ...fns) { this.router.options(path, ...fns); return this; }
    all(path, ...fns) { this.router.all(path, ...fns); return this; }
    group(prefix, options, fn) { this.router.group(prefix, options, fn); return this; }
    static(prefix, opts = {}) { return this.use(prefix, createStaticMiddleware(opts.root || opts.dir || prefix, opts)); }
    set(key, val) { this._settings.set(key, val); return this; }
    enabled(key) { return !!this._settings.get(key); }
    disabled(key) { return !this._settings.get(key); }

    engine(ext, fn) {
        if (!ext.startsWith(".")) ext = "." + ext;
        this._engines.set(ext, fn);
        return this;
    }

    render(view, options, callback) {
        const done = callback || ((err, html) => { if (err) throw err; return html; });
        let ext = path.extname(view);
        if (!ext) {
            ext = this._settings.get("view engine") || ".html";
            if (!ext.startsWith(".")) ext = "." + ext;
            view += ext;
        }
        const engine = this._engines.get(ext);
        if (!engine) return done(new Error(`No engine registered for ${ext}`));
        const viewDir = this._settings.get("views");
        const filePath = path.resolve(viewDir, view);
        const merged = Object.assign({}, this._locals, options);
        try {
            engine(filePath, merged, (err, str) => {
                if (err) done(err); else done(null, str);
            });
        } catch (syncErr) { done(syncErr); }
    }

    _applyDefaultHeaders(req, res) {
        // 1. Security Headers
        const sec = this.config.security;
        if (sec) {
            if (sec.nosniff) res.setHeader("X-Content-Type-Options", "nosniff");
            if (sec.xfo) res.setHeader("X-Frame-Options", sec.xfo);
            if (sec.referrerPolicy) res.setHeader("Referrer-Policy", sec.referrerPolicy);
            if (sec.hsts && (this.config.tls || this.config.http2)) {
                const val = typeof sec.hsts === 'string' ? sec.hsts : "max-age=31536000; includeSubDomains";
                res.setHeader("Strict-Transport-Security", val);
            }
            if (sec.corp) res.setHeader("Cross-Origin-Resource-Policy", sec.corp);
            if (sec.csp) res.setHeader("Content-Security-Policy", sec.csp);
            if (sec.xssFilter) res.setHeader("X-XSS-Protection", sec.xssFilter);
            if (sec.dnsPrefetchControl) res.setHeader("X-DNS-Prefetch-Control", sec.dnsPrefetchControl);
        }

        // 2. Native CORS Injection
        const cors = this.config.cors;
        if (cors && cors.enabled) {
            if (cors.origin === "*") {
                res.setHeader("Access-Control-Allow-Origin", "*");
            } else if (cors.origin === true) {
                const reqOrigin = req.headers.origin;
                if (reqOrigin) res.setHeader("Access-Control-Allow-Origin", reqOrigin);
            } else {
                res.setHeader("Access-Control-Allow-Origin", cors.origin);
            }

            if (cors.credentials) {
                res.setHeader("Access-Control-Allow-Credentials", "true");
            }

            if (req.method === "OPTIONS") {
                if (cors.methods) res.setHeader("Access-Control-Allow-Methods", cors.methods);
                if (cors.allowedHeaders) res.setHeader("Access-Control-Allow-Headers", cors.allowedHeaders);
                if (cors.maxAge) res.setHeader("Access-Control-Max-Age", cors.maxAge);
            }
        }
    }

    _earlyBodyGuard(req, res) {
        const limit = this.config.bodyLimits.maxBytes;
        if (limit > 0) {
            const cl = req.headers['content-length'];
            if (cl && !isNaN(cl) && parseInt(cl, 10) > limit) {
                res.statusCode = 413;
                res.end("Payload Too Large");
                this.emit("payloadBlocked", { ip: req.socket.remoteAddress, length: cl });
                return Promise.resolve(false);
            }
        }
        return Promise.resolve(true);
    }

    async close() {
        if (this.udp && this.udp.server) {
            try { this.udp.server.close(); } catch (e) {}
        }
        const shutdownPromise = new Promise(async (resolve) => {
            const finalize = () => {
                if (this.logger && typeof this.logger.flushSync === 'function') this.logger.flushSync();
                this.emit("close");
                resolve();
            };
            try {
                if (this.mongo) await this.mongo.close();
                if (this.redis) await this.redis.quit();
            } catch (err) { console.error("Shutdown Error:", err); }

            if (this.netServer) this.netServer.close(finalize);
            else if (this.server) this.server.close(finalize);
            else finalize();
        });
        return shutdownPromise;
    }
}
HTTPServer.prototype.useStatic = HTTPServer.prototype.static;
export default HTTPServer;
export { HTTPServer };