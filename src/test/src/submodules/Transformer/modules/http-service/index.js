// http.service.js
const https = require("https");
const http = require("http");
const { URL } = require("url");
const EventEmitter = require("events"); // If emitting its own events, or pass emitter
const { Readable } = require("stream"); // For checking if data is a stream

class HttpService extends EventEmitter {
    constructor(options = {}, logger = console) {
        super();
        this.logger = logger;
        this.maxRetries = options.maxRetries || 3;
        this.retryDelay = options.retryDelay || 500; // Initial retry delay
        this.requestTimeout = options.requestTimeout || 5000;

        // Cache specific options
        const cacheOpts = options.cache || {};
        this.cacheEnabled = cacheOpts.enabled !== undefined ? cacheOpts.enabled : true; // Cache enabled by default
        this.cacheMaxSize = cacheOpts.maxSize || 100; // Default max 100 items
        this.defaultCacheDuration = cacheOpts.defaultDuration || 60000; // 1 minute
        this.cacheCondition = cacheOpts.condition || null; // Function (responseData) => boolean

        this.cache = new Map(); // Simple in-memory cache
        this.cacheCondition = options.cacheCondition || null; // Function (data) => boolean
        // Potentially add more sophisticated cache (e.g., LRU) or allow passing one in
        // this.cacheCondition = options.cacheCondition || null; // Function (data) => boolean
        this.defaultCacheDuration = options.defaultCacheDuration || 60000; // 1 minute

        // this.logger.info(`HttpService cache initialized. Enabled: ${this.cacheEnabled}, MaxSize: ${this.cacheMaxSize}, DefaultDuration: ${this.defaultCacheDuration}ms`);
    }

    _setCache(key, dataToCache, duration) {
        if (!this.cacheEnabled || duration <= 0) {
            return;
        }

        // Apply cache condition if it exists
        if (this.cacheCondition && !this.cacheCondition(dataToCache)) {
            this.logger.info(`Cache condition not met for key: ${key}. Not caching.`);
            return;
        }

        // LRU: Evict oldest if cache is full
        // (Only evict if the key doesn't already exist, otherwise we're just updating it)
        if (this.cache.size >= this.cacheMaxSize && !this.cache.has(key)) {
            const oldestKey = this.cache.keys().next().value; // First key is the oldest
            this.cache.delete(oldestKey);
            this.logger.info(`Cache full, evicted oldest item (key: ${oldestKey}) to make space for key: ${key}`);
        }

        // If updating an existing key, remove it first to ensure it moves to MRU position
        if (this.cache.has(key)) {
            this.cache.delete(key);
        }

        const newEntry = {
            data: dataToCache,
            expiry: Date.now() + duration,
            originalDuration: duration, // Store original duration if needed for refresh logic later
        };
        this.cache.set(key, newEntry);
        this.logger.info(`Cached data for key: ${key} for ${duration}ms. Cache size: ${this.cache.size}`);
    }

    clearCache() {
        this.cache.clear();
        this.logger.info("HttpService cache cleared.");
    }

    _getRequestModule(protocol) {
        if (protocol === "https:") {
            return https;
        } else if (protocol === "http:") {
            return http;
        }
        throw new Error(`Unsupported protocol: ${protocol}`);
    }

    _parseUrlAndPrepareRequestOptions(urlString, method = "GET", customHeaders = {}, perRequestTimeout) {
        let urlObj;
        try {
            urlObj = new URL(urlString); // Enforce absolute URLs
        } catch (e) {
            this.logger.error(`Invalid URL string provided: ${urlString}`, e);
            throw new Error(`Invalid URL: ${urlString}. Please provide an absolute URL.`);
        }

        return {
            protocol: urlObj.protocol, // Used by _getRequestModule
            hostname: urlObj.hostname,
            port: urlObj.port || (urlObj.protocol === "https:" ? 443 : 80),
            path: `${urlObj.pathname}${urlObj.search}`,
            method: method.toUpperCase(),
            headers: {
                Accept: "application/json, */*", // Common default
                ...customHeaders,
            },
            timeout: perRequestTimeout !== undefined ? perRequestTimeout : this.requestTimeout,
        };
    }

    _parseUrlAndPrepareOptions(urlString, method = "GET", customHeaders = {}) {
        const urlObj = new URL(urlString);
        const DUMMY_BASE_URL_FOR_RELATIVE_PATHS = "http://dummybase"; // Or handle relative paths differently
        const resolvedUrl = new URL(urlString, urlString.startsWith("/") ? DUMMY_BASE_URL_FOR_RELATIVE_PATHS : undefined);

        return {
            protocol: resolvedUrl.protocol,
            hostname: resolvedUrl.hostname,
            port: resolvedUrl.port || (resolvedUrl.protocol === "https:" ? 443 : 80),
            path: `${resolvedUrl.pathname}${resolvedUrl.search}`,
            method: method,
            headers: { ...customHeaders }, // Allow overriding default headers
            timeout: this.requestTimeout,
        };
    }

    async requestOLD(method, urlString, data = null, requestSpecificOptions = {}) {
        const { headers = {}, timeout: perRequestTimeout, ...otherHttpOptions } = requestSpecificOptions;
        const reqOptions = this._parseUrlAndPrepareRequestOptions(urlString, method, headers, perRequestTimeout);

        // Allow overriding any specific Node.js http.request options
        Object.assign(reqOptions, otherHttpOptions);

        const httpModule = this._getRequestModule(reqOptions.protocol);

        this.logger.info(`HTTP Request: ${reqOptions.method} ${urlString}`, { headers: reqOptions.headers, timeout: reqOptions.timeout });

        return new Promise((resolve, reject) => {
            const req = httpModule.request(reqOptions, (res) => {
                const responseBodyChunks = [];
                res.on("data", (chunk) => responseBodyChunks.push(chunk));

                res.on("error", (err) => {
                    this.logger.error(`Error on response stream for ${reqOptions.method} ${urlString}: ${err.message}`);
                    reject(err);
                });

                res.on("end", () => {
                    const bodyBuffer = Buffer.concat(responseBodyChunks);
                    const response = {
                        statusCode: res.statusCode,
                        headers: res.headers,
                        body: bodyBuffer, // Keep as buffer for flexibility
                    };
                    this.logger.info(`HTTP Response: ${res.statusCode} for ${reqOptions.method} ${urlString}`);
                    if (res.statusCode >= 200 && res.statusCode < 300) {
                        resolve(response);
                    } else {
                        const error = new Error(`Request failed with status code ${res.statusCode} for ${reqOptions.method} ${urlString}`);
                        error.response = response; // Attach full response to error object
                        this.logger.warn(`HTTP Error Response: ${res.statusCode}`, { body: bodyBuffer.toString("utf8", 0, 500) }); // Log part of body
                        reject(error);
                    }
                });
            });

            req.on("error", (err) => {
                this.logger.error(`Error on request for ${reqOptions.method} ${urlString}: ${err.message}`);
                reject(err);
            });

            req.on("timeout", () => {
                this.logger.warn(`Request timed out for ${reqOptions.method} ${urlString} after ${reqOptions.timeout} ms`);
                req.destroy(new Error(`Request timed out after ${reqOptions.timeout} ms`)); // req.destroy() emits 'error' with the arg
            });

            // Handle request body
            if (data instanceof Readable) {
                this.logger.info(`Piping stream data for ${reqOptions.method} ${urlString}`);
                data.pipe(req);
                // Note: data.pipe(req) typically handles req.end() automatically when the source stream ends.
                // If issues arise, manual handling of stream 'end' and 'error' to call req.end() or req.destroy() might be needed.
            } else if (data !== null && data !== undefined) {
                // data can be string, Buffer, or object to be JSON.stringified
                let payload;
                if (Buffer.isBuffer(data) || typeof data === "string") {
                    payload = data;
                } else if (typeof data === "object") {
                    try {
                        payload = JSON.stringify(data);
                        // Ensure Content-Type is set for JSON, if not already
                        if (!req.getHeader("Content-Type")) {
                            req.setHeader("Content-Type", "application/json");
                        }
                    } catch (jsonError) {
                        this.logger.error(`Failed to stringify JSON data for ${reqOptions.method} ${urlString}`, jsonError);
                        return reject(new Error("Invalid JSON data for request body."));
                    }
                }
                this.logger.info(`Writing payload for ${reqOptions.method} ${urlString}`, { type: typeof payload });
                req.write(payload);
                req.end();
            } else {
                // No data to write (e.g., for GET or DELETE without body)
                req.end();
            }
        });
    }

    async request(method, urlString, data = null, requestSpecificOptions = {}) {
        // ... (previous robust implementation of request method)
        // Ensure logger calls are like this.logger.info(...) etc.
        const { headers = {}, timeout: perRequestTimeout, responseType: perRequestResponseType, ...otherHttpOptions } = requestSpecificOptions;
        const reqOptions = this._parseUrlAndPrepareRequestOptions(urlString, method, headers, perRequestTimeout);

        Object.assign(reqOptions, otherHttpOptions);

        const httpModule = this._getRequestModule(reqOptions.protocol);

        this.logger.info(`HTTP Request: ${reqOptions.method} ${urlString}`, { headers: reqOptions.headers, timeout: reqOptions.timeout });

        return new Promise((resolve, reject) => {
            const req = httpModule.request(reqOptions, (res) => {
                const responseBodyChunks = [];
                res.on("data", (chunk) => responseBodyChunks.push(chunk));
                res.on("error", (err) => {
                    this.logger.error(`Error on response stream for ${reqOptions.method} ${urlString}: ${err.message}`);
                    reject(err);
                });
                res.on("end", () => {
                    const bodyBuffer = Buffer.concat(responseBodyChunks);
                    const response = { statusCode: res.statusCode, headers: res.headers, body: bodyBuffer };
                    this.logger.info(`HTTP Response: ${res.statusCode} for ${reqOptions.method} ${urlString}`);
                    if (res.statusCode >= 200 && res.statusCode < 300) {
                        resolve(response);
                    } else {
                        const error = new Error(`Request failed with status code ${res.statusCode} for ${reqOptions.method} ${urlString}`);
                        error.response = response;
                        this.logger.warn(`HTTP Error Response: ${res.statusCode}`, { bodyPreview: bodyBuffer.toString("utf8", 0, 200) });
                        reject(error);
                    }
                });
            });
            req.on("error", (err) => {
                this.logger.error(`Error on request for ${reqOptions.method} ${urlString}: ${err.message}`);
                reject(err);
            });
            req.on("timeout", () => {
                const timeoutMs = reqOptions.timeout;
                this.logger.warn(`Request timed out for ${reqOptions.method} ${urlString} after ${timeoutMs} ms`);
                req.destroy(new Error(`Request timed out after ${timeoutMs} ms`));
            });

            if (data instanceof Readable) {
                /* ... pipe stream ... */ data.pipe(req);
            } else if (data !== null && data !== undefined) {
                /* ... write payload and req.end() ... */
                let payload;
                if (Buffer.isBuffer(data) || typeof data === "string") {
                    payload = data;
                } else if (typeof data === "object") {
                    try {
                        payload = JSON.stringify(data);
                        if (!req.getHeader("Content-Type")) {
                            req.setHeader("Content-Type", "application/json");
                        }
                    } catch (jsonError) {
                        this.logger.error(`Failed to stringify JSON data: ${jsonError.message}`);
                        return reject(new Error("Invalid JSON data."));
                    }
                }
                req.write(payload);
                req.end();
            } else {
                req.end();
            }
        });
    }

    async _handleResponseParsing(response, options = {}) {
        const contentType = response.headers["content-type"] || "";
        const responseType = options.responseType || (contentType.includes("application/json") ? "json" : "text");

        if (responseType === "json") {
            try {
                return JSON.parse(response.body.toString("utf8"));
            } catch (e) {
                this.logger.warn(`Failed to parse JSON response, falling back to text. Content-Type: ${contentType}`, { error: e.message });
                return response.body.toString("utf8");
            }
        } else if (responseType === "buffer") {
            return response.body;
        } else {
            // 'text' or any other
            return response.body.toString("utf8");
        }
    }

    async get(urlString, options = {}) {
        // Options can include: headers, timeout, responseType, cacheDuration, disableCache
        if (!this.cacheEnabled || options.disableCache) {
            this.logger.info(`Cache bypassed for GET ${urlString} due to options or global setting.`);
            const response = await this.request("GET", urlString, null, options);
            return this._handleResponseParsing(response, options);
        }

        const cacheKey = `GET:${urlString}:${JSON.stringify(options.headers || {})}`; // Key depends on URL & relevant headers
        const cachedData = this._getCache(cacheKey);

        if (cachedData !== undefined) {
            return cachedData; // Already logged in _getCache
        }

        // Cache miss or expired, fetch new data
        this.logger.info(`Cache miss for GET ${urlString}. Fetching from origin.`);
        const response = await this.request("GET", urlString, null, options);
        const responseData = await this._handleResponseParsing(response, options);

        const cacheDuration = options.cacheDuration !== undefined ? options.cacheDuration : this.defaultCacheDuration;
        this._setCache(cacheKey, responseData, cacheDuration);

        return responseData;
    }

    async post(urlString, data, options = {}) {
        const response = await this.request("POST", urlString, data, options);
        return this._handleResponseParsing(response, options);
    }

    async put(urlString, data, options = {}) {
        const response = await this.request("PUT", urlString, data, options);
        return this._handleResponseParsing(response, options);
    }

    async delete(urlString, data = null, options = {}) {
        // data is optional for DELETE
        const response = await this.request("DELETE", urlString, data, options);
        return this._handleResponseParsing(response, options);
    }

    // retryRequest and exponentialBackoff can use the core `this.request`
    async retryRequestWithPolicy(requestFnToExecute, attempts = this.maxRetries, currentAttempt = 1, currentDelay = this.retryDelay) {
        try {
            return await requestFnToExecute();
        } catch (error) {
            // Check if error is retryable (e.g., network error, 5xx status codes)
            // For simplicity, we're retrying all errors here, but this could be more nuanced.
            const isRetryable = !error.response || (error.response.statusCode >= 500 && error.response.statusCode <= 599);

            this.logger.warn(`Request attempt ${currentAttempt}/${attempts} failed: ${error.message}`);
            if (!isRetryable || currentAttempt >= attempts) {
                this.logger.error(`Request failed after ${attempts} attempts or error not retryable.`);
                throw error;
            }
            await new Promise((res) => setTimeout(res, currentDelay));
            // Exponential backoff
            return this.retryRequestWithPolicy(requestFnToExecute, attempts, currentAttempt + 1, currentDelay * 2);
        }
    }

    async retryRequest(requestFn, attempts = this.maxRetries, currentAttempt = 1, currentDelay = this.retryDelay) {
        try {
            return await requestFn();
        } catch (error) {
            this.logger.warn(`Request attempt ${currentAttempt}/${attempts} failed: ${error.message}`);
            if (currentAttempt >= attempts) {
                this.logger.error(`Request failed after ${attempts} attempts.`);
                throw error;
            }
            await new Promise((res) => setTimeout(res, currentDelay));
            // Exponential backoff for delay can be added here: currentDelay * 2
            return this.retryRequest(requestFn, attempts, currentAttempt + 1, currentDelay * 2);
        }
    }
    // Add other methods: getWithTimeout (covered by request timeout), exponentialBackoff (integrated into retryRequest)
    // The rateLimitDelay and queueRequest logic would also fit here.
}
module.exports = HttpService;
