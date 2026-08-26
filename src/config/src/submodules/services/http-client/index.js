"use strict";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import osMod from "os";
import { URL } from "node:url";
import { Worker } from "node:worker_threads";
import { EventEmitter } from "node:events";
import { extname } from "node:path";
import { contentTypes, mainWorkerScript } from "./constant.js";


//src/submodules/services/http-client/index.js
// moved import for http// moved import for https// moved import for { URL }// moved import for { Worker }// moved import for { EventEmitter }
// moved import for { extname }// moved import for os
// moved import for { contentTypes, mainWorkerScript }

class HTTPClient extends EventEmitter {
    constructor(options = {}) {
        super();
        // 🎯 Performance-optimized configuration
        this.config = {
            //maxWorkers: options.maxWorkers || Math.max(2, os.cpus().length - 1),
            maxWorkers: options.maxWorkers !== undefined ? options.maxWorkers : 0,

            timeout: options.timeout || 10000,
            maxRedirects: options.maxRedirects || 5,
            connectionPool: options.connectionPool || 100,
            keepAlive: options.keepAlive !== false,
            autoContentType: options.autoContentType !== false,
            ...options,
        };

        // 🎯 Integrated Content-Type handling
        this.contentTypes = contentTypes(); // this._initializeContentTypes();

        // 🎯 Non-blocking architecture
        this.workerPool = new Set();
        this.pendingRequests = new Map();
        this._workerIndex = 0; // round-robin index for workers

        this._initializeWorkerPool();
        this._initializeConnectionPool();
    }

    // 🎯 CONTENT-TYPE CATEGORIZATION
    _getContentTypeCategory(mimeType) {
        if (!mimeType) return "unknown";

        if (mimeType.includes("application/json") || mimeType.includes("application/ld+json")) return "json";
        if (mimeType.includes("text/") || mimeType.includes("application/xml") || mimeType.includes("application/xhtml+xml")) return "text";
        if (mimeType.includes("image/")) return "image";
        if (mimeType.includes("audio/")) return "audio";
        if (mimeType.includes("video/")) return "video";
        if (mimeType.includes("font/")) return "font";
        if (mimeType.includes("application/octet-stream") || mimeType.includes("application/zip") || mimeType.includes("application/x-")) return "binary";
        return "other";
    }

    // 🎯 OPTIMIZED RESPONSE PROCESSING

    _processResponseByContentType(buffer, contentType, url = "") {
        if (this.config.autoContentType !== true) return buffer;
        // 🎯 If header missing, infer from URL extension before categorizing
        let ct = contentType;
        if (!ct && url) {
            const extension = extname(new URL(url).pathname).toLowerCase();
            ct = this.contentTypes[extension] || "";
        }
        const category = this._getContentTypeCategory(ct);

        switch (category) {
            case "json":
                try {
                    const text = buffer.toString();
                    if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
                        return JSON.parse(text);
                    }
                    return text;
                } catch {
                    return buffer.toString();
                }

            case "text":
                return buffer.toString();

            case "image":
            case "audio":
            case "video":
            case "font":
            case "binary":
                return buffer;

            default:
                const text = buffer.toString().trim();
                if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
                    try {
                        return JSON.parse(text);
                    } catch {
                        return text;
                    }
                }
                return text;
        }
    }

    // 🎯 WORKER POOL INITIALIZATION
    _initializeWorkerPool() {
        if (this.config.maxWorkers > 0) {
            for (let i = 0; i < this.config.maxWorkers; i++) {
                const worker = new Worker(mainWorkerScript(), { eval: true });

                worker.on("message", (message) => {
                    this._handleWorkerResponse(message);
                });

                worker.on("error", (error) => {
                    console.error("Worker error:", error);
                });

                this.workerPool.add(worker);
            }
        }
    }

    // 🎯 CONNECTION POOL INITIALIZATION
    _initializeConnectionPool() {
        if (this.config.keepAlive === true) {
            this._httpAgent = new http.Agent({ keepAlive: true, maxSockets: this.config.connectionPool });
            this._httpsAgent = new https.Agent({ keepAlive: true, maxSockets: this.config.connectionPool });
        } else {
            this._httpAgent = undefined;
            this._httpsAgent = undefined;
        }
    }

    // 🎯 CORE REQUEST METHOD
    async request(method, url, data = null, options = {}) {
        const requestId = this._generateRequestId();
        return new Promise((resolve, reject) => {
            this.pendingRequests.set(requestId, { resolve, reject });

            // Abort: short-circuit immediately
            if (options.signal && options.signal.aborted === true) {
                this.pendingRequests.delete(requestId);
                return reject(new Error("Aborted"));
            }

            // If AbortSignal present or no workers, use main thread (workers can't observe the signal)
            const mustMain = !!options.signal || this.workerPool.size === 0;
            if (mustMain) {
                process.nextTick(() => {
                    this._executeInMainThread(requestId, method, url, data, options).catch((err) => this.pendingRequests.get(requestId)?.reject(err));
                });
                return;
            }

            // Worker path
            try {
                this._dispatchToWorker(requestId, method, url, data, options);
            } catch (e) {
                this.pendingRequests.delete(requestId);
                reject(e);
            }
        });
    }

    // 🎯 WORKER DISPATCH
    _dispatchToWorker(requestId, method, url, data, options) {
        const worker = this._getAvailableWorker();
        const task = {
            id: requestId,
            url,
            method,
            headers: { "User-Agent": "ZeroDependencyHTTP/1.0", ...options.headers },
            timeout: options.timeout || this.config.timeout,
            body: data ? (typeof data === "object" && !Buffer.isBuffer(data) ? JSON.stringify(data) : data) : null,
        };

        worker.postMessage(task);
    }

    // 🎯 MAIN THREAD EXECUTION
    async _executeInMainThread(requestId, method, url, data, options) {
        try {
            const result = await this._rawRequest(method, url, data, options);
            this.pendingRequests.get(requestId)?.resolve(result);
        } catch (error) {
            this.pendingRequests.get(requestId)?.reject(error);
        } finally {
            this.pendingRequests.delete(requestId);
        }
    }

    // 🎯 RAW HTTP REQUEST
    async _rawRequest(method, url, data, options) {
        const followLimit = Number.isFinite(options.maxRedirects) ? options.maxRedirects : this.config.maxRedirects;
        const maxBytes = options.maxBytes || options.maxSize || 0;
        let currentUrl = url;
        let currentMethod = method;
        let currentBody = data;
        let redirects = 0;

        // Loop to handle redirects
        while (true) {
            const urlObj = new URL(currentUrl);
            const isHttps = urlObj.protocol === "https:";
            const protocol = isHttps ? https : http;

            const requestOptions = {
                hostname: urlObj.hostname,
                port: urlObj.port || (isHttps ? 443 : 80),
                path: urlObj.pathname + urlObj.search,
                method: currentMethod,
                headers: { "User-Agent": "ZeroDependencyHTTP/1.0", ...options.headers },
            };

            const timeoutMs = options.timeout || this.config.timeout;
            if (this.config.keepAlive === true) {
                requestOptions.agent = isHttps ? this._httpsAgent : this._httpAgent;
            }

            let requestSizeBytes = 0; // [FIX] accurate request size regardless of type
            const resObj = await new Promise((resolve, reject) => {
                const req = protocol.request(requestOptions, (res) => {
                    const chunks = [];
                    let responseSize = 0;

                    res.on("data", (chunk) => {
                        chunks.push(chunk);
                        responseSize += chunk.length;
                        if (maxBytes && responseSize > maxBytes) {
                            req.destroy();
                            reject(new Error(`Response too large: ${responseSize} > ${maxBytes}`));
                        }
                    });

                    res.on("end", () => {
                        const buffer = Buffer.concat(chunks);
                        const processedData = this._processResponseByContentType(buffer, res.headers["content-type"], currentUrl);
                        resolve({
                            data: processedData,
                            status: res.statusCode | 0,
                            ok: (res.statusCode | 0) >= 200 && (res.statusCode | 0) < 300,
                            headers: res.headers,
                            size: responseSize,
                            contentType: res.headers["content-type"] || null,
                            isJSON: typeof processedData === "object" && processedData !== null && !Buffer.isBuffer(processedData),
                            isText: typeof processedData === "string",
                            isBinary: Buffer.isBuffer(processedData),
                            url: currentUrl,
                            redirected: redirects > 0,
                            statusMessage: res.statusMessage,
                            requestUrl: url,
                            requestMethod: method,
                            requestHeaders: requestOptions.headers,
                            requestBody: currentBody,
                            // requestSize: currentBody ? Buffer.byteLength(currentBody) : 0,
                            requestSize: requestSizeBytes,
                            requestContentType: typeof currentBody === "object" && !Buffer.isBuffer(currentBody) ? "application/json" : null,
                            requestIsJSON: typeof currentBody === "object" && currentBody !== null && !Buffer.isBuffer(currentBody),
                            requestIsText: typeof currentBody === "string",
                            requestIsBinary: Buffer.isBuffer(currentBody),
                        });
                    });
                });

                req.on("error", reject);

                if (timeoutMs && timeoutMs > 0) {
                    req.setTimeout(timeoutMs, () => {
                        req.destroy(new Error(`Request timeout after ${timeoutMs}ms`));
                    });
                }

                // Abort support
                let abortHandler = null;
                if (options.signal) {
                    abortHandler = () => {
                        req.destroy(new Error("Aborted"));
                    };
                    options.signal.addEventListener("abort", abortHandler, { once: true });
                    req.on("close", () => {
                        try {
                            options.signal.removeEventListener("abort", abortHandler);
                        } catch (_) {}
                    });
                }

                // Write body if provided
                if (currentBody) {
                    const bodyIsBuffer = Buffer.isBuffer(currentBody);
                    const bodyIsString = typeof currentBody === "string";
                    if (!bodyIsBuffer && !bodyIsString) {
                        // auto-JSON
                        if (!requestOptions.headers["Content-Type"] && !requestOptions.headers["content-type"]) {
                            requestOptions.headers["Content-Type"] = "application/json";
                        }

                        const encoded = Buffer.from(JSON.stringify(currentBody));
                        requestSizeBytes = encoded.length;
                        req.setHeader("Content-Length", String(encoded.length));
                        req.write(encoded);
                    } else {
                        const buf = bodyIsBuffer ? currentBody : Buffer.from(currentBody, "utf8");
                        requestSizeBytes = buf.length;
                        if (!req.getHeader("Content-Length")) req.setHeader("Content-Length", String(buf.length));
                        req.write(buf);
                    }
                }

                req.end();
            });

            // Handle redirects
            const code = resObj.status;
            if ((code === 301 || code === 302 || code === 303 || code === 307 || code === 308) && resObj.headers && resObj.headers.location && redirects < followLimit) {
                redirects++;
                const loc = resObj.headers.location;
                currentUrl = new URL(loc, currentUrl).toString();

                // 303 → GET with no body; 301/302/307/308 keep method unless you prefer safety
                if (code === 303) {
                    currentMethod = "GET";
                    currentBody = null;
                }
                continue; // next loop iteration follows redirect
            }

            return resObj; // final response (non-redirect or limit reached)
        }
    }

    // 🎯 CONVENIENCE METHODS
    async get(url, options = {}) {
        return this.request("GET", url, null, options);
    }

    async post(url, data, options = {}) {
        return this.request("POST", url, data, options);
    }

    async put(url, data, options = {}) {
        return this.request("PUT", url, data, options);
    }

    async delete(url, options = {}) {
        return this.request("DELETE", url, null, options);
    }

    // 🎯 CONTENT-TYPE SPECIFIC METHODS
    async getJSON(url, options = {}) {
        const response = await this.get(url, {
            ...options,
            headers: { ...options.headers, Accept: "application/json" },
        });

        if (response.isJSON !== true) {
            throw new Error(`Expected JSON response but got contentType=${String(response.contentType || "unknown")}`);
        }

        return response;
    }

    async getText(url, options = {}) {
        const response = await this.get(url, {
            ...options,
            headers: { ...options.headers, Accept: "text/plain, text/html, text/*" },
        });

        if (response.isText !== true) {
            throw new Error(`Expected text response but got contentType=${String(response.contentType || "unknown")}`);
        }

        return response;
    }

    async postJSON(url, data, options = {}) {
        return this.request("POST", url, data, {
            ...options,
            headers: {
                ...options.headers,
                "Content-Type": "application/json",
                Accept: "application/json",
            },
        });
    }

    async postForm(url, formData, options = {}) {
        const formBody = new URLSearchParams(formData).toString();
        return this.request("POST", url, formBody, {
            ...options,
            headers: {
                ...options.headers,
                "Content-Type": "application/x-www-form-urlencoded",
            },
        });
    }

    // 🎯 BATCH PROCESSING
    async batch(requests, strategy = "parallel") {
        if (strategy === "parallel") {
            return Promise.all(requests.map((req) => this.request(req.method, req.url, req.data, req.options)));
        } else {
            const results = [];
            for (const req of requests) {
                results.push(await this.request(req.method, req.url, req.data, req.options));
            }
            return results;
        }
    }

    // 🎯 STREAMING
    async stream(url, writableStream, options = {}) {
        return new Promise((resolve, reject) => {
            const urlObj = new URL(url);
            const isHttps = urlObj.protocol === "https:";
            const protocol = isHttps ? https : http;

            const req = protocol.get(
                {
                    hostname: urlObj.hostname,
                    port: urlObj.port || (isHttps ? 443 : 80),
                    path: urlObj.pathname + urlObj.search,
                },
                (res) => {
                    const code = res.statusCode | 0;
                    if (code < 200 || code >= 300) {
                        res.resume(); // drain
                        return reject(new Error(`HTTP ${code} while streaming`));
                    }
                    res.once("error", reject);
                    writableStream.once("error", (e) => {
                        try {
                            req.destroy(e);
                        } catch (_) {}
                        reject(e);
                    });
                    res.pipe(writableStream);
                    res.on("end", resolve);
                }
            );

            if (options.timeout || this.config.timeout) {
                const t = options.timeout || this.config.timeout;
                req.setTimeout(t, () => {
                    req.destroy(new Error(`Request timeout after ${t}ms`));
                });
            }
            req.on("error", reject);
        });
    }

    // Introspection
    isWorkerEnabled() {
        return !!this.workerPool && this.workerPool.size > 0;
    }
    activeWorkers() {
        return this.workerPool ? this.workerPool.size : 0;
    }

    // Heuristic recommender
    recommendMaxWorkers({ workload = "io", max = 8 } = {}) {
       // moved import for osMod
        const cores = typeof osMod.availableParallelism === "function" ? osMod.availableParallelism() : osMod.cpus().length;

        switch (workload) {
            case "cpu":
                return Math.max(1, Math.min(max, cores - 1));
            case "mixed":
                return Math.max(1, Math.min(max, Math.floor(cores / 2)));
            case "io":
            default:
                return 0;
        }
    }

    // Resize pool at runtime (create/terminate workers as needed)
    async resizeWorkers(target = 0) {
        const n = Math.max(0, target | 0);
        const curr = this.workerPool.size;

        if (n === curr) {
            this.config.maxWorkers = n;
            return n;
        }

        if (n < curr) {
            const toStop = curr - n;
            const it = this.workerPool.values();
            for (let i = 0; i < toStop; i++) {
                const w = it.next().value;
                try {
                    await w.terminate();
                } catch (_) {}
                this.workerPool.delete(w);
            }
            this.config.maxWorkers = n;
            this._workerIndex = 0;
            return n;
        }

        // add workers
        const add = n - curr;
        for (let i = 0; i < add; i++) {
            const worker = new Worker(mainWorkerScript(), { eval: true });
            worker.on("message", (m) => this._handleWorkerResponse(m));
            worker.on("error", () => {
                /* optionally log */
            });
            this.workerPool.add(worker);
        }
        this.config.maxWorkers = n;
        this._workerIndex = 0;
        return n;
    }

    setMaxWorkers(n) {
        return this.resizeWorkers(n);
    }

    // 🎯 UTILITY METHODS
    _generateRequestId() {
        return Date.now() + "-" + Math.random().toString(36).substr(2, 9);
    }

    _getAvailableWorker() {
        const workers = Array.from(this.workerPool);
        if (workers.length === 0) return null;
        const w = workers[this._workerIndex % workers.length];
        this._workerIndex++;
        return w;
    }

    _handleWorkerResponse(message) {
        const { id, result, error } = message;
        const pending = this.pendingRequests.get(id);

        if (pending) {
            if (error) {
                pending.reject(new Error(error));
            } else {
                pending.resolve(result);
            }
            this.pendingRequests.delete(id);
        }
    }

    detectContentTypeFromExtension(filename) {
        const extension = extname(filename).toLowerCase();
        return this.contentTypes[extension] || "application/octet-stream";
    }

    detectContentTypeFromBuffer(buffer) {
        if (buffer.length >= 4) {
            const header = buffer.slice(0, 4).toString("hex");
            if (header === "89504e47") return "image/png";
            if (header === "ffd8ffe0" || header === "ffd8ffe1") return "image/jpeg";
            if (header === "47494638") return "image/gif";
            if (header === "25504446") return "application/pdf";
            if (header === "504b0304") return "application/zip";
            if (header.startsWith("7b") || header.startsWith("5b")) {
                try {
                    JSON.parse(buffer.toString());
                    return "application/json";
                } catch {
                    return "text/plain";
                }
            }
        }
        return "application/octet-stream";
    }

    // 🎯 CLEANUP
    async destroy() {
        for (const worker of this.workerPool) {
            await worker.terminate();
        }
        this.workerPool.clear();
        this.pendingRequests.clear();
    }
}

// 🎯 GLOBAL INSTANCE
let globalClientInstance = null;

function getGlobalHTTPClient(options = {}) {
    if (!globalClientInstance) {
        globalClientInstance = new HTTPClient(options);
        process.on("beforeExit", () => globalClientInstance.destroy().catch(() => {}));
    }
    return globalClientInstance;
}

// 🎯 CONVENIENCE EXPORTS
export default {
    HTTPClient,
    getGlobalHTTPClient,
    get: (url, options) => getGlobalHTTPClient().get(url, options),
    getJSON: (url, options) => getGlobalHTTPClient().getJSON(url, options),
    getText: (url, options) => getGlobalHTTPClient().getText(url, options),
    post: (url, data, options) => getGlobalHTTPClient().post(url, data, options),
    postJSON: (url, data, options) => getGlobalHTTPClient().postJSON(url, data, options),
    postForm: (url, formData, options) => getGlobalHTTPClient().postForm(url, formData, options),
    put: (url, data, options) => getGlobalHTTPClient().put(url, data, options),
    delete: (url, options) => getGlobalHTTPClient().delete(url, options),
    batch: (requests, strategy) => getGlobalHTTPClient().batch(requests, strategy),
    stream: (url, writableStream, options) => getGlobalHTTPClient().stream(url, writableStream, options),
    // ⬇️ optional introspection wrappers
    isWorkerEnabled: () => getGlobalHTTPClient().isWorkerEnabled(),
    activeWorkers: () => getGlobalHTTPClient().activeWorkers(),
    setMaxWorkers: (n) => getGlobalHTTPClient().setMaxWorkers(n),
    recommendMaxWorkers: (opts) => getGlobalHTTPClient().recommendMaxWorkers(opts),
};


