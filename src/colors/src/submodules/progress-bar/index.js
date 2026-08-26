
'use strict';
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import fs from "fs";
import path from "path";
import https from "https";
import http from "http";
import core from "./progress/index.js";
import { Transform, Readable, Writable } from "stream";
import { URL } from "url";
import { createWriteStream, createReadStream } from "fs";


// src/submodules/progress-bar/index.js
// moved import for fs// moved import for path// moved import for { Transform, Readable, Writable }
// moved import for https// moved import for http// moved import for { URL }// moved import for { createWriteStream, createReadStream }

class ProgressBar extends Transform {
    constructor(...args) {
        super({ objectMode: true, encoding: "utf-8", autoDestroy: true });
        // Assign additional options to the Transformer class
        args.forEach((option) => {
            if (Object.keys(option).length > 0) {
                Object.keys(option).forEach((key) => {
                    if (!this[key] && Object.prototype.toString.call(option) === "[object Object]") this[key] = option[key];
                });
            }
        });
        if (!this.total) this.total = 100; // Default total value
        if (!this.width) this.width = 30; // Default width
        if (!this.gradient || typeof this.gradient !== "object") {
            this.gradient = { start: { R: 0, G: 255, B: 0 }, end: { R: 255, G: 0, B: 0 } }; // Default gradient
        }
        if (!this.fillChar || typeof this.fillChar !== "string") this.fillChar = "█"; // Default fill character
        if (!this.emptyChar || typeof this.emptyChar !== "string") this.emptyChar = " "; // Default empty character
        if (!this.showPercentage) this.showPercentage = true; // Default to show percentage
        if (!this.indeterminate) this.indeterminate = false; // Default indeterminate to false
        if (!this.label || typeof this.label !== "string") this.label = ""; // Default label to an empty string
        if (!this.interval) this.interval = null; // Default interval to null
        if (!this.useColors) this.useColors = process.env.USE_COLORS !== "false"; // Default to using colors based on environment variable

        this.middlewareStack = [];
        this.retryDelay = 500;
        this.maxRetries = 3;
        this.requestTimeout = 5000; // Default timeout for network requests
        this.cacheCondition = null; // Conditional caching rule
        this.eventThrottleTimers = new Map();
        this.requestQueue = [];
        this.logEvents = false;
        this.monitorProgress = false;
        this.rateLimitDelay = 0;
        this.globalMiddlewares = []; // Holds global middlewares
        this.routeMiddlewares = {}; // Holds route-specific middlewares
        this.context = {}; // Context object to pass through middleware
        this.errorRecoveryMiddlewares = []; // Error-handling middlewares
        this.errorLog = []; // Centralized error log
        this.thisOnEvents();
        this.setMaxListeners(Infinity);
    }

    thisOnEvents() {
        this.on("data", (chunk) => {
            this.render(chunk);
        });
        this.on("end", () => {
            clearInterval(this.interval);
        });
        this.on("error", (err) => {
            console.error("Error in ProgressBar Transformer:", err);
        });
        this.on("finish", () => {
            // console.log("ProgressBar Transformer finished rendering");
        });
        this.on("readable", () => {
            // console.log("ProgressBar Transformer is readable");
        });
        this.on("unpipe", () => {
            // console.log("ProgressBar Transformer is unpiped");
        });
        this.on("pipe", () => {
            // console.log("ProgressBar Transformer is piped");
        });
        this.on("close", () => {
            // console.log("ProgressBar Transformer is piped");
        });
        this.on("drain", () => {
            // console.log("ProgressBar Transformer is piped");
        });
    }

    applyDefaults(R, G, B) {
        return {
            R: R !== undefined ? R : defaultRGBConfig.R,
            G: G !== undefined ? G : defaultRGBConfig.G,
            B: B !== undefined ? B : defaultRGBConfig.B,
        };
    }

    rgb(R, G, B) {
        return function (string) {
            const { R: r, G: g, B: b } = this.applyDefaults(R, G, B);
            return this.useColors ? `\x1b[38;2;${r};${g};${b}m${string}\x1b[0m` : string;
        };
    }

    horizontalGradient(startColor, endColor, text = "") {
        // console.log("Running horizontal gradient"); // Check function execution
        if (!text.length) return text;

        const { length } = text;
        const gradientText = Array.from(text).map((char, i) => {
            const ratio = i / (length - 1);
            const r = Math.round(startColor.R * (1 - ratio) + endColor.R * ratio);
            const g = Math.round(startColor.G * (1 - ratio) + endColor.G * ratio);
            const b = Math.round(startColor.B * (1 - ratio) + endColor.B * ratio);
            return `\x1b[38;2;${r};${g};${b}m${char}\x1b[0m`;
        });

        // console.log("Gradient Text Array (Horizontal):", gradientText); // Debug output
        return gradientText.join("");
    }

    render(progress) {
        const percent = Math.min(Math.max(progress / this.total, 0), 1);
        const filledWidth = Math.round(this.width * percent);
        const emptyWidth = this.width - filledWidth;

        // Gradient Fill
        const filledBar = this.gradient ? this.horizontalGradient(this.fillChar.repeat(filledWidth), this.gradient.start, this.gradient.end) : this.fillChar.repeat(filledWidth);

        const emptyBar = this.emptyChar.repeat(emptyWidth);

        // Progress Label and Percentage
        const percentText = this.showPercentage ? ` ${Math.round(percent * 100)}%` : "";
        const labelText = this.label ? ` ${this.label}` : "";

        process.stdout.write(`\r[${filledBar}${emptyBar}]${percentText}${labelText}`);
    }

    startIndeterminate(speed = 100) {
        if (this.indeterminate) {
            let pos = 0;
            this.interval = setInterval(() => {
                process.stdout.write("\r");
                const emptyLeft = this.emptyChar.repeat(pos);
                const movingChar = this.rgb(255, 255, 255)(this.fillChar);
                const emptyRight = this.emptyChar.repeat(this.width - pos - 1);
                process.stdout.write(`[${emptyLeft}${movingChar}${emptyRight}]`);
                pos = (pos + 1) % this.width;
            }, speed);
        }
    }

    stopIndeterminate() {
        if (this.indeterminate && this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
    }

    finish() {
        this.render(this.total); // render the full bar
        process.stdout.write("\n"); // move to the next line after finishing
        this.stopIndeterminate();
    }

    // Enhanced Error Logging
    logError(err) {
        const errorLogEntry = {
            message: err.message,
            stack: err.stack,
            timestamp: new Date().toISOString(),
        };
        this.errorLog.push(errorLogEntry);
        console.error(`[ERROR]: ${err.message}`);
    }

    /**
     * Add middleware function to intercept data during transformations.
     * @param {Function} middlewareFn - Middleware function to apply.
     */
    use(middlewareFn) {
        this.middlewareStack.push(middlewareFn);
    }
    /**
     * Registers a middleware for the global pipeline.
     * @param {Function} middleware - Global middleware function.
     */
    useGlobal(middleware) {
        this.globalMiddlewares.push(middleware);
    }

    /**
     * Registers route-specific middleware.
     * @param {String} path - The route path.
     * @param {...Function} middlewares - Middleware functions for the route.
     */
    useRoute(path, ...middlewares) {
        this.routeMiddlewares[path] = this.routeMiddlewares[path] || [];
        this.routeMiddlewares[path].push(...middlewares);
    }

    inspectMiddlewares() {
        return this.middlewareStack.map((fn, index) => ({
            index,
            name: fn.name || `Middleware ${index}`,
        }));
    }

    // Middleware Execution with Performance Tracking
    async executeMiddlewareQueueWithTiming(middlewares, context, done) {
        let index = -1;
        const timings = [];

        const next = async (error) => {
            if (error) return done(error);
            index++;
            if (index < middlewares.length) {
                const start = Date.now();
                try {
                    await middlewares[index](context.req, context.res, next);
                } catch (err) {
                    next(err);
                }
                const end = Date.now();
                timings.push({ middleware: middlewares[index].name || `Middleware ${index}`, duration: end - start });
            } else {
                console.log("Middleware timings:", timings);
                done();
            }
        };

        next();
    }

    async handleRequest(req, res, routePath, routeHandler) {
        const globalMiddlewares = this.globalMiddlewares || [];
        const routeSpecificMiddlewares = this.routeMiddlewares[routePath] || [];
        const allMiddlewares = [...globalMiddlewares, ...routeSpecificMiddlewares];
        const context = { req, res };

        this.executeMiddlewareQueueWithTiming(allMiddlewares, context, () => {
            routeHandler(req, res);
        });
    }

    // Async Initialization
    async init() {
        console.log("Initializing Transformer...");
        // Perform any setup operations here
    }

    // Stream Debugging Hooks
    enableDebugging() {
        this.on("data", (chunk) => console.log("Data chunk:", chunk));
        this.on("error", (err) => console.error("Stream error:", err));
        this.on("end", () => console.log("Stream ended."));
    }

    /**
     * Executes the middleware chain, passing modified req and res.
     * @param {Array} middlewares - The array of middleware functions.
     * @param {Object} context - The shared context, including req and res.
     * @param {Function} done - Callback to execute once the middleware chain finishes.
     */
    async executeMiddlewareQueue(middlewares, context, done) {
        let index = -1;

        const next = async (error) => {
            if (error) {
                return done(error); // Short-circuit on error
            }

            index++;
            if (index < middlewares.length) {
                try {
                    await middlewares[index](context.req, context.res, next); // Pass modified req and res
                } catch (err) {
                    next(err); // Pass the error to next middleware
                }
            } else {
                done(); // All middlewares executed
            }
        };

        next(); // Start the middleware execution
    }

    /**
     * Handle the request with route-specific middleware and global middleware.
     * @param {Object} req - Request object.
     * @param {Object} res - Response object.
     * @param {String} routePath - Path to match route middleware.
     * @param {Function} routeHandler - Final handler after middleware execution.
     */
    handleRequest(req, res, routePath, routeHandler) {
        const globalMiddlewares = this.globalMiddlewares || [];
        const routeSpecificMiddlewares = this.routeMiddlewares[routePath] || [];
        const allMiddlewares = [...globalMiddlewares, ...routeSpecificMiddlewares];

        const context = { req, res }; // Shared context between middlewares

        this.executeMiddlewareQueue(allMiddlewares, context, () => {
            // Once middleware is done, execute the route handler
            routeHandler(req, res);
        });
    }

    /**
     * Registers a middleware that will handle errors and retries.
     * @param {Function} middleware - Error recovery middleware.
     */
    useErrorRecovery(middleware) {
        this.errorRecoveryMiddlewares.push(middleware);
    }

    /**
     * Executes error recovery middleware in case of errors.
     * @param {Object} context - Contains the request, response, and error information.
     * @param {Function} done - Final callback after error handling completes.
     */
    async executeErrorRecovery(context, done) {
        let index = -1;
        const next = async (err) => {
            index++;
            if (index < this.errorRecoveryMiddlewares.length) {
                try {
                    await this.errorRecoveryMiddlewares[index](err, context.req, context.res, next);
                } catch (error) {
                    done(error); // Pass the error if recovery fails
                }
            } else {
                done(err); // All recovery middlewares exhausted
            }
        };
        next(context.error); // Start error recovery
    }

    /**
     * Process middleware for a specific route
     * @param {Object} req - Request object
     * @param {Object} res - Response object
     * @param {String} routePath - Path to match route middleware
     * @param {Function} routeHandler - Final handler after middleware
     */
    handleRequestWithMiddleware(req, res, routePath, routeHandler) {
        const globalMiddlewares = this.globalMiddlewares || [];
        const routeSpecificMiddlewares = this.routeMiddlewares[routePath] || [];
        const allMiddlewares = [...globalMiddlewares, ...routeSpecificMiddlewares];

        const context = { req, res }; // Context object for middleware
        this.executeMiddlewareQueue(allMiddlewares, context, () => {
            // Once middleware is done, execute the route handler
            routeHandler(req, res);
        });
    }

    /**
     * Execute middleware queue (global + route) with retry mechanism.
     * @param {Array} middlewares - Array of middleware functions.
     * @param {Object} context - Context object containing request, response, and retry info.
     * @param {Function} done - Final callback when all middlewares are done.
     * @param {Number} retryCount - The current retry attempt.
     * @param {Number} maxRetries - The maximum number of retry attempts.
     */
    async executeMiddlewareQueueWithRetry(middlewares, context, done, retryCount = 0, maxRetries = 3) {
        let index = -1;
        const next = async (error) => {
            if (error) {
                // Retry if max retries not reached
                if (retryCount < maxRetries) {
                    this.log("warn", `Retrying middleware... (${retryCount + 1}/${maxRetries})`);
                    return this.executeMiddlewareQueueWithRetry(middlewares, context, done, retryCount + 1, maxRetries);
                } else {
                    // Max retries reached, start error recovery
                    this.log("error", "Max retries reached. Starting error recovery...");
                    context.error = error; // Attach error to context
                    return this.executeErrorRecovery(context, done);
                }
            }
            index++;
            if (index < middlewares.length) {
                try {
                    await middlewares[index](context.req, context.res, next);
                } catch (err) {
                    next(err); // Pass the error to retry handler
                }
            } else {
                done(); // All middlewares finished successfully
            }
        };
        next();
    }
    /**
     * Middleware queue with error recovery.
     * @param {Array} middlewares - Array of middleware functions.
     * @param {Object} context - Context object containing request, response, and retry info.
     * @param {Function} done - Final callback when all middlewares are done.
     */
    async executeMiddlewareQueueWithRetry(middlewares, context, done) {
        this.executeMiddlewareQueue(middlewares, context, done); // Simplified without retry logic for this example
    }

    // Logging, autobinding, and autoinvoking (unchanged)
    log(type = "info", message = "") {
        const types = {
            info: "\x1b[36m%s\x1b[0m", // Cyan
            warn: "\x1b[33m%s\x1b[0m", // Yellow
            error: "\x1b[31m%s\x1b[0m", // Red
        };
        console.log(types[type] || types["info"], `[${type.toUpperCase()}] ${message}`);
    }
    /**
     * Register global error logger middleware
     */
    useErrorLogger(middleware) {
        this.errorRecoveryMiddlewares.push(middleware);
    }

    /**
     * Global error handler middleware to log errors
     */
    globalErrorHandler(err, req, res, next) {
        if (err) {
            const errorLogEntry = {
                message: err.message,
                stack: err.stack,
                time: new Date().toISOString(),
                url: req.url,
                method: req.method,
            };
            this.errorLog.push(errorLogEntry); // Save error log

            console.error(`[ERROR] ${err.message} at ${req.url}`);
            res.statusCode = 500;
            res.end("Internal Server Error");
        } else {
            next();
        }
    }

    /**
     * Executes the middleware chain with error recovery
     */
    async executeMiddlewareQueueWithErrorRecovery(middlewares, context, done) {
        let index = -1;

        const next = async (error) => {
            if (error) {
                this.executeErrorRecovery(context, done); // Error recovery flow
                return;
            }

            index++;
            if (index < middlewares.length) {
                try {
                    await middlewares[index](context.req, context.res, next); // Pass req/res with middleware chain
                } catch (err) {
                    next(err); // Pass error to next middleware
                }
            } else {
                done(); // All middlewares executed
            }
        };

        next(); // Start middleware execution
    }

    /**
     * Error recovery middleware execution
     */
    async executeErrorRecovery(context, done) {
        let index = -1;
        const next = async (err) => {
            index++;
            if (index < this.errorRecoveryMiddlewares.length) {
                try {
                    await this.errorRecoveryMiddlewares[index](err, context.req, context.res, next);
                } catch (error) {
                    done(error); // If recovery fails, pass it back
                }
            } else {
                done(err); // If no recovery middleware can handle it
            }
        };
        next(context.error); // Start error recovery with the captured error
    }

    /**
     * Fetches the error logs
     */
    getErrorLogs() {
        return this.errorLog;
    }

    // Logging, autobinding, and autoinvoking (unchanged)
    log(type = "info", message = "") {
        const types = {
            info: "\x1b[36m%s\x1b[0m", // Cyan
            warn: "\x1b[33m%s\x1b[0m", // Yellow
            error: "\x1b[31m%s\x1b[0m", // Red
        };
        console.log(types[type] || types["info"], `[${type.toUpperCase()}] ${message}`);
    }

    /**
     * Apply middleware functions to a given data chunk.
     * @param {any} chunk - The data chunk to process.
     * @returns {Promise<any>} - The transformed chunk.
     */
    async applyMiddleware(chunk) {
        for (let middlewareFn of this.middlewareStack) {
            chunk = await middlewareFn(chunk);
        }
        return chunk;
    }

    /**
     * Set custom error handling policy.
     * @param {Function} onError - Callback function for handling errors.
     */
    setErrorHandler(onError) {
        this.onError = onError;
    }

    /**
     * Retry request with configurable delay and attempts.
     * @param {Function} requestFn - The function to retry.
     * @param {number} attempts - The number of retry attempts.
     * @param {number} delay - Delay between retries.
     */
    async retryRequestWithDelay(requestFn, attempts = this.maxRetries, delay = this.retryDelay) {
        try {
            return await requestFn();
        } catch (error) {
            if (attempts <= 1) {
                if (this.onError) this.onError(error);
                throw error;
            }
            await new Promise((res) => setTimeout(res, delay));
            return this.retryRequestWithDelay(requestFn, attempts - 1, delay * 2);
        }
    }

    /**
     * Set custom timeout for network requests.
     * @param {number} timeout - Timeout in milliseconds.
     */
    setRequestTimeout(timeout) {
        this.requestTimeout = timeout;
    }

    /**
     * Perform a GET request with timeout.
     * @param {string} url - The URL to send the GET request to.
     * @param {Object} options - Additional options for the request.
     * @returns {Promise<any>} - The response data.
     */
    async getWithTimeout(url, options = {}) {
        return new Promise((resolve, reject) => {
            const request = https.get(url, options, (response) => {
                let data = [];
                response.on("data", (chunk) => data.push(chunk));
                response.on("end", () => resolve(Buffer.concat(data).toString()));
            });
            request.setTimeout(this.requestTimeout, () => {
                request.destroy();
                reject(new Error(`Request timed out after ${this.requestTimeout} ms`));
            });
            request.on("error", reject);
        });
    }

    /**
     * Define a caching rule for conditional caching.
     * @param {Function} conditionFn - A function that takes data and returns a boolean.
     */
    setCacheCondition(conditionFn) {
        this.cacheCondition = conditionFn;
    }

    /**
     * Cache response conditionally based on user-defined rule.
     * @param {string} url - The URL to cache.
     * @param {number} duration - Cache duration in milliseconds.
     */
    async conditionalCache(url, duration = 60000) {
        if (!this.cache) this.cache = new Map();
        if (this.cache.has(url)) {
            const { data, expiry } = this.cache.get(url);
            if (Date.now() < expiry) return data;
            this.cache.delete(url);
        }
        const responseData = await this.getWithTimeout(url);
        if (!this.cacheCondition || this.cacheCondition(responseData)) {
            this.cache.set(url, { data: responseData, expiry: Date.now() + duration });
        }
        return responseData;
    }

    /**
     * Throttle events to limit their frequency.
     * @param {string} event - Event name to throttle.
     * @param {number} delay - Throttle delay in milliseconds.
     * @param {Function} listener - The event listener function.
     */
    throttleEvent(event, delay, listener) {
        this.on(event, (...args) => {
            if (this.eventThrottleTimers.has(event)) return;
            listener(...args);
            this.eventThrottleTimers.set(
                event,
                setTimeout(() => {
                    this.eventThrottleTimers.delete(event);
                }, delay)
            );
        });
    }

    /**
     * Create a data processing pipeline with multiple transformations.
     * @param {...Function} transformFns - Transformation functions to apply in sequence.
     * @returns {Function} - A composed transformation function.
     */
    createPipeline(...transformFns) {
        return async (data) => {
            let transformedData = data;
            for (let transformFn of transformFns) {
                transformedData = await transformFn(transformedData);
            }
            return transformedData;
        };
    }

    /**
     * Batch process chunks of data for optimized transformation.
     * @param {Array} dataBatch - An array of data to process in batches.
     * @param {Function} transformFn - The transformation function to apply.
     * @param {number} batchSize - Number of items per batch.
     */
    async processInBatches(dataBatch, transformFn, batchSize = 10) {
        for (let i = 0; i < dataBatch.length; i += batchSize) {
            const batch = dataBatch.slice(i, i + batchSize);
            await transformFn(batch);
        }
    }

    /**
     * Log events with detailed information.
     * @param {string} eventType - The type of event to log.
     * @param {any} data - Data associated with the event.
     */
    logEvent(eventType, data) {
        if (this.logEvents) {
            console.log(`[${new Date().toISOString()}] Event: ${eventType}`, data);
            this.emit(eventType, data);
        }
    }

    /**
     * Caches HTTP response data for specified URLs.
     * @param {string} url - The URL to cache.
     * @param {number} duration - Cache duration in milliseconds.
     */
    async cacheResponse(url, duration = 60000) {
        if (!this.cache) this.cache = new Map();
        if (this.cache.has(url)) {
            const { data, expiry } = this.cache.get(url);
            if (Date.now() < expiry) return data;
            this.cache.delete(url);
        }
        const responseData = await this.get(url);
        this.cache.set(url, { data: responseData, expiry: Date.now() + duration });
        return responseData;
    }

    /**
     * Perform a GET request with retry and rate limiting.
     * @param {string} url - The URL to send the GET request to.
     */
    async getWithRetryAndRateLimit(url) {
        this.queueRequest(() => {
            this.retryRequest(() => this.get(url))
                .then((response) => {
                    this.emit("getWithRetryAndRateLimit", response);
                })
                .catch((error) => {
                    this.emit("getWithRetryAndRateLimit-error", error);
                });
        });
    }

    // ---- New Features ----

    /**
     * Enable event logging for specific events.
     * @param {boolean} enable - Set to true to enable logging.
     */
    enableEventLogging(enable = true) {
        this.logEvents = enable;
    }

    /**
     * Enable or disable real-time monitoring for transformation progress.
     * @param {boolean} enable - Set to true to enable monitoring.
     */
    enableProgressMonitoring(enable = true) {
        this.monitorProgress = enable;
    }

    /**
     * Track transformation progress and invoke the provided callback on each chunk.
     * @param {any} chunk - The data chunk to process.
     * @param {Function} callback - Callback function to invoke with progress data.
     */
    trackProgress(chunk, callback) {
        if (this.monitorProgress && typeof callback === "function") {
            callback(chunk);
        }
    }

    /**
     * Apply schema validation on incoming data before transformation.
     * @param {Function} validationFn - Function to validate incoming data.
     */
    validateSchema(validationFn) {
        this.schemaValidator = validationFn;
    }

    /**
     * Transform data with schema validation and middleware.
     * @param {any} chunk - Data chunk to transform.
     * @returns {any} - Validated and transformed data.
     */
    async validateAndTransform(chunk) {
        if (this.schemaValidator && !this.schemaValidator(chunk)) {
            throw new Error("Data validation failed");
        }
        return this.applyMiddleware(chunk);
    }

    /**
     * Enable stream compression (gzip).
     * @param {boolean} enable - Enable or disable compression.
     */
    enableCompression(enable = true) {
        if (enable) this.gzipStream = zlib.createGzip();
    }

    /**
     * Compress data using gzip compression.
     * @param {Buffer} data - The data to compress.
     * @returns {Promise<Buffer>} - The compressed data.
     */
    async compressData(data) {
        if (!this.gzipStream) return data;
        return new Promise((resolve, reject) => {
            this.gzipStream.write(data, (err, compressed) => {
                if (err) reject(err);
                resolve(compressed);
            });
        });
    }

    /**
     * Decompress gzip data.
     * @param {Buffer} data - The data to decompress.
     * @returns {Promise<Buffer>} - The decompressed data.
     */
    async decompressData(data) {
        if (!this.gzipStream) return data;
        return new Promise((resolve, reject) => {
            zlib.gunzip(data, (err, decompressed) => {
                if (err) reject(err);
                resolve(decompressed);
            });
        });
    }

    /**
     * Apply rate limiting to HTTP requests.
     * @param {number} delay - Delay in milliseconds between requests.
     */
    setRateLimit(delay) {
        this.rateLimitDelay = delay;
    }

    /**
     * Make a rate-limited HTTP request.
     * @param {Function} requestFn - The request function to rate-limit.
     * @returns {Promise<any>} - The result of the HTTP request.
     */
    async rateLimitedRequest(requestFn) {
        if (this.rateLimitDelay > 0) {
            await new Promise((resolve) => setTimeout(resolve, this.rateLimitDelay));
        }
        return requestFn();
    }

    /**
     * Encrypt data using AES-256 encryption.
     * @param {string} data - The data to encrypt.
     * @param {string} key - The encryption key.
     * @returns {Buffer} - The encrypted data.
     */
    encryptData(data, key) {
        const cipher = crypto.createCipher("aes-256-cbc", key);
        let encrypted = cipher.update(data, "utf8", "hex");
        encrypted += cipher.final("hex");
        return encrypted;
    }

    /**
     * Decrypt data encrypted with AES-256 encryption.
     * @param {string} encryptedData - The encrypted data.
     * @param {string} key - The decryption key.
     * @returns {string} - The decrypted data.
     */
    decryptData(encryptedData, key) {
        const decipher = crypto.createDecipher("aes-256-cbc", key);
        let decrypted = decipher.update(encryptedData, "hex", "utf8");
        decrypted += decipher.final("utf8");
        return decrypted;
    }

    /**
     * Apply exponential backoff strategy for failed requests.
     * @param {Function} requestFn - The request function to retry.
     * @param {number} maxAttempts - Maximum retry attempts.
     * @returns {Promise<any>} - The result of the HTTP request.
     */
    async exponentialBackoff(requestFn, maxAttempts = this.maxRetries) {
        let delay = this.retryDelay;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                return await requestFn();
            } catch (error) {
                if (attempt === maxAttempts) throw error;
                await new Promise((resolve) => setTimeout(resolve, delay));
                delay *= 2;
            }
        }
    }

    /**
     * Joins the specified path with the Transformer path.
     *
     * @param {string} [path=''] - The path to be joined.
     * @param {string} [Transformer=process.cwd()] - The Transformer path.
     * @returns {string} - The joined path.
     */
    path(path = "", Transformer = process.cwd()) {
        // Use the 'path' module's join function to join the path with the Transformer path
        return require("path").join(Transformer, path);
    }

    /**
     * Creates a writable stream for the specified path.
     *
     * @param {string} [path='./'] - The path for the writable stream.
     * @param {object} [options={ objectMode: true, encoding: 'utf-8', autoDestroy: true }] - The options for the writable stream.
     * @returns {WritableStream} - The writable stream.
     */
    writable(path = this.path("./"), options = { objectMode: true, encoding: "utf-8", autoDestroy: true }) {
        // Use the 'createWriteStream' function to create a writable stream with the specified path and options
        return createWriteStream(path, options);
    }

    /**
     * Creates a readable stream for the specified path.
     *
     * @param {string} [path='.'] - The path for the readable stream.
     * @param {object} [options={ objectMode: true, encoding: 'utf-8', autoDestroy: true }] - The options for the readable stream.
     * @returns {ReadableStream} - The readable stream.
     */
    readable(path = this.path("."), options = { objectMode: true, encoding: "utf-8", autoDestroy: true }) {
        // Use the 'createReadStream' function to create a readable stream with the specified path and options
        return createReadStream(path, options);
    }

    /**
     * Retrieves data from an iterable and returns a readable stream.
     *
     * @param {object|[]} [iterable={}] - The iterable object or array containing the data.
     * @param {object} [options={ objectMode: true, encoding: 'utf-8', autoDestroy: true }] - The options for the readable stream.
     * @returns {ReadableStream} - The readable stream.
     */
    getFromIterable(iterable = {} | [], options = { objectMode: true, encoding: "utf-8", autoDestroy: true }) {
        // Convert the iterable to a JSON string and use the 'Transformer.from' method to create a readable stream
        return Transformer.from(JSON.stringify(iterable), options);
    }

    /**
     * Removes duplicate listeners for the specified event.
     *
     * @param {string} event - The event for which duplicate listeners will be removed.
     */
    removeDuplicateListeners(event) {
        if (this.rawListeners(event).length > 1) {
            for (let i = 1; i < this.rawListeners(event).length; i++) {
                this.removeListener(event, this.rawListeners(event)[i]);
            }
        }
    }
    searchFileInDirectory(directoryPath, targetFileName) {
        try {
            const files = fs.readdirSync(directoryPath);
            for (const file of files) {
                const filePath = path.join(directoryPath, file);
                const stats = fs.statSync(filePath);

                if (stats.isDirectory()) {
                    const foundFilePath = searchFileInDirectory(filePath, targetFileName);
                    if (foundFilePath) {
                        return foundFilePath; // Return early if file is found
                    }
                } else if (file === targetFileName) {
                    return filePath; // Return the path of the found file
                }
            }
            return null; // File not found in this directory
        } catch (error) {
            console.error("Error searching for file:", error);
            return null;
        }
    }

    recursivelyCreateFile(filePath) {
        try {
            // Check if the file already exists
            if (fs.existsSync(filePath)) {
                console.log(`File '${filePath}' already exists.`);
                return;
            }

            // Extract the directory path from the file path
            const directoryPath = path.dirname(filePath);

            // Recursively create the parent directories if they don't exist
            recursivelyCreateDirectory(directoryPath);

            // Create the file
            fs.writeFileSync(filePath, "");

            console.log(`File '${filePath}' created.`);
        } catch (error) {
            console.error("Error creating file:", error);
        }
    }

    recursivelyCreateDirectory(directoryPath) {
        if (!fs.existsSync(directoryPath)) {
            recursivelyCreateDirectory(path.dirname(directoryPath));
            fs.mkdirSync(directoryPath);
        }
    }

    searchFileInDirectoryStream(directoryPath, targetFileName, callback) {
        const fileStream = new Transform({
            transform(chunk, encoding, done) {
                const fileNames = chunk.toString().split("\n");
                for (const fileName of fileNames) {
                    if (fileName === targetFileName) {
                        this.push(path.join(directoryPath, fileName));
                    }
                }
                done();
            },
        });

        const dirStream = fs.createReadStream(path.join(directoryPath, "files.txt"));

        dirStream.on("error", (error) => {
            console.error("Error reading directory:", error);
            callback(null);
        });

        fileStream.on("data", (filePath) => {
            callback(filePath);
        });

        fileStream.on("end", () => {
            callback(null); // File not found
        });

        dirStream.pipe(fileStream);
    }

    recursivelyCreateFileStream(filePath, callback) {
        const directoryPath = path.dirname(filePath);

        createDirectoryRecursiveStream(directoryPath, () => {
            const writable = fs.createWriteStream(filePath);

            writable.on("finish", () => {
                callback();
            });

            const readable = Readable.from([""]); // Creating an empty readable stream

            readable.pipe(writable);
        });
    }

    createDirectoryRecursiveStream(directoryPath, callback) {
        if (!fs.existsSync(directoryPath)) {
            createDirectoryRecursiveStream(path.dirname(directoryPath), () => {
                fs.mkdirSync(directoryPath);
                callback();
            });
        } else {
            callback();
        }
    }

    /**
     * @name _transform
     * @function
     *
     * @param {Buffer|String|Any} chunk The Buffer to be transformed, converted from the string passed to stream. write(). * If the stream's decode strings option is false or the stream is operating in object mode,
     * the chunk will not be converted & will be whatever was passed to stream. write().
     *
     * @param {String} encoding If the chunk is a string, then this is the encoding type.
     * If the chunk is a buffer, then this is the special value 'buffer'. Ignore it in that case.
     * @param {Function} fn A callback function (optionally with an error argument and data)
     *  to be called after the supplied chunk has been processed.
     *
     * @description This function MUST NOT be called by application code directly.
     *  It should be implemented by child classes and called by the internal Readable class methods only.
     *
     * @return does not return anything
     *
     */

    _transform(chunk, encoding = "utf-8", fn) {
        this.push(JSON.stringify(chunk));
        fn();
    }

    /**
     * @name _flush
     * @function
     *
     * @param {Function} fn A callback function (optionally with an error argument and data)
     *  to be called after the supplied chunk has been processed.
     *
     * @description This function MUST NOT be called by application code directly.
     *  It should be implemented by child classes and called by the internal Readable class methods only.
     *
     * @return does not return anything
     *
     */

    _flush(fn) {
        fn();
    }

    /**
     * @name _final
     * @function
     *
     * @param {Function} fn A callback function (optionally with an error argument and data)
     *  to be called after the supplied chunk has been processed.
     *
     * @description This function MUST NOT be called by application code directly.
     *  It should be implemented by child classes and called by the internal Readable class methods only.
     *
     * @return does not return anything
     *
     */

    _final(fn) {
        fn();
    }

    /**
       * @name _read
       * @function
       *
       * @param {Number} size Number of bytes to read asynchronously
       *


       * @description This function MUST NOT be called by application code directly. It should be implemented by child classes and called by the internal Readable class methods only.
       *
       *All Readable stream implementations must provide an implementation of the readable._read() method to fetch data from the underlying resource.

      When readable._read() is called, if data is available from the resource, the implementation should begin pushing that data into the read queue using the this.push(data chunk) method. _read() should continue reading from the resource and pushing data until readable.push() returns false. Only when _read() is called again after it has stopped should it resume pushing additional data onto the queue.

      Once the readable._read() method has been called, it will not be called again until more data is pushed through the readable.push() method. Empty data such as empty buffers and strings will not cause readable._read() to be called.

      The size argument is advisory. For implementations where a "read" is a single operation, returns data can use the size argument to determine how much data to fetch. Other implementations may ignore this argument and simply provide data whenever it becomes available. There is no need to "wait" until size bytes are available before calling stream.push(chunk).

      The readable._read() method is prefixed with an underscore because it is internal to the class that defines it, and should never be called directly by user programs.



       * @return does not return anything
       *
       */

    _read(size) {}

    /**
      * @name _destroy
      * @function
      *
      * @param {Error} error A possible error..
      *

      * @param {Function} fn  A callback function that takes an optional error  argument.
      *
      *  to be called after the supplied chunk has been processed.
      *
      * @description The _destroy() method is called by writable.destroy(). It can be overridden by child classes but it must not be called directly.
      *
      * @return does not return anything
      *
      */

    _destroy(error, fn = () => {}) {}
}
export default ProgressBar;


// === Added: expose the new core ProgressBar without breaking legacy default export ===
Object.defineProperty(module.exports, 'NextProgressBar', {
    enumerable: true,

    get: function () {
        try {
            // Prefer the new engine if available
           // moved import for core
            if (core && typeof core.ProgressBar === 'function') return core.ProgressBar;
        } catch (e) { /* ignore and fall back */ }
        // Fallback to legacy class if core module is not present
        return ProgressBar;
    }
});
