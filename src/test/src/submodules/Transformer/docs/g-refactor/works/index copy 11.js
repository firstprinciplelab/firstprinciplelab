// laboratorio entry point
// Copyright (c) 2025 Ericson S. Weah <ericson.weah@rawnodejs.com>
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the 'Software'), to
// deal in the Software without restriction, including without limitation the
// rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
// sell copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN
// ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
// WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

"use strict";
/**
 *
 * @module Transformer
 * @kind class
 *
 * @extends Transform
 * @requires Transform
 * @classdesc Transformer class
 */

const fs = require("fs");
const { promises: fsPromises } = fs;

const path = require("path");
const { Transform, Readable } = require("stream");
const zlib = require('zlib');
const crypto = require('crypto');

const https = require("https");
const http = require("http");
const { URL } = require("url");
const { createWriteStream, createReadStream } = require("fs");


const {deepMerge,deepMergeOptions}  = require('./modules/helpers')



const FileSystemUtils = require('./modules/file-system-utils'); // Adjust path as needed
const HttpService = require('./modules/http-service'); // Adjust path as needed

const MiddlewareManager = require('./modules/middleware-manager'); // Adjust path as needed
const PubSubService = require('./modules/pubsub-service'); // Adjust path as needed

/**
 * Represents a Transformer class that extends the Transform class from the stream module.
 */
class Transformer extends Transform {

    static getDefaultOptions() {
        return {
            // Transformer-specific defaults
            objectMode: true,
            encoding: "utf-8",
            autoDestroy: true,
            maxStreamListeners: 30, // Max listeners for the Transformer stream itself
            errorLogLimit: 100,
            outputAsJsonString: false, // New option: default to pushing objects/values as-is
            // Default configurations for services
            fs: {
                // basePath: process.cwd(), // Example: could be set here or in FileSystemUtils
            },
            http: {
                maxRetries: 3,
                retryDelay: 500,
                requestTimeout: 5000,
                // cacheCondition: null, // default in HttpService
                // cacheDuration: 60000, // default in HttpService
            },
            middleware: {
                maxRetries: 3, // For retrying middleware execution chain (if applicable)
            },
            pubsub: {
                historyLimit: 100,
                overrideMaxListeners: true, // Let PubSubService set its own listeners
                maxListeners: Infinity,    // For PubSubService event emitter
            },
            crypto: {
                // defaultAlgorithm: 'aes-256-cbc',
            },
            compression: {
                // defaultLevel: 6,
            },
            // ... other service defaults
        };
    }
    /**
     * Constructs a new instance of the Transformer class.
     *
     * @param {...Object} args - Additional objects containing options to be assigned to the Transformer class.
     */
    constructor(userOptions = {}, ...args) {
        const defaultTransformerStreamOptions = {
            objectMode: true, // Default for the stream itself
            encoding: "utf-8",
            autoDestroy: true
        };
        
        // Merge user options for stream constructor with defaults
        const streamConstructorOptions = {
            ...defaultTransformerStreamOptions,
            ...(userOptions.streamOptions || {}), // Allow overriding stream options via options.streamOptions
            objectMode: userOptions.objectMode !== undefined ? userOptions.objectMode : defaultTransformerStreamOptions.objectMode,
            encoding: userOptions.encoding !== undefined ? userOptions.encoding : defaultTransformerStreamOptions.encoding,
            autoDestroy: userOptions.autoDestroy !== undefined ? userOptions.autoDestroy : defaultTransformerStreamOptions.autoDestroy,
        };
        super(streamConstructorOptions);
         // Prepare the comprehensive options object by merging user options with defaults
         const baseOptions = Transformer.getDefaultOptions();
         this.options = deepMerge({}, baseOptions, userOptions); // Deep merge user options over defaults
        // super({ objectMode: true, encoding: "utf-8", autoDestroy: true });

        let options = {};
        args.forEach((optionArg) => {
            if (Object.prototype.toString.call(optionArg) === "[object Object]") {
                Object.assign(options, optionArg);
            }
        });

        // const boundLog = (type, message) => this.log(type, message); // Simple wrapper


         // Instantiate services
         const boundLog = (type, message, data) => this.log(type, message, data);

         this.fs = new FileSystemUtils(this.options.fs, boundLog);
         this.http = new HttpService(this.options.http, boundLog);
        //  this.fs = new FileSystemUtils(options.fsOptions, boundLog);
        //  this.http = new HttpService(options.httpOptions, boundLog);
         this.middlewareManager = new MiddlewareManager(this.options.middleware, boundLog);
        this.pubsub = new PubSubService(this.options.pubsub, boundLog);

        //  this.middlewareManager = new MiddlewareManager(options.middlewareOptions, boundLog, this);
        //  this.pubsub = new PubSubService(options.pubSubOptions, boundLog);




         // Initialize Transformer-specific properties based on merged options
        this.streamMiddlewareStack = [];
        this.schemaValidator = null; // Can be set via a method or an option if desired
        this.errorLog = [];
        this.errorLogLimit = this.options.errorLogLimit;



        //      // Properties that were for stream data transformation middleware
        // this.streamMiddlewareStack = []; 
        // this.schemaValidator = null; // From original validateSchema

        // // Error logging - can be centralized further if needed
        // this.errorLog = []; 


         // For HttpService:
        if (options.maxRetries) this.http.maxRetries = options.maxRetries;
        if (options.retryDelay) this.http.retryDelay = options.retryDelay;
        if (options.requestTimeout) this.http.requestTimeout = options.requestTimeout;
        // etc. Or better, HttpService constructor handles these from options.httpOptions.


        // Auto bind methods of the Transformer class
        this.autobind(Transformer);

        // Auto invoke methods of the Transformer class
        this.autoinvoker(Transformer);

        // Add methods from other classes if they do not already exist
        // Example: this.methodizer(...classList);

        // Set the maximum number of event listeners to infinity
        this.setMaxListeners(options.maxListeners !== undefined ? options.maxListeners : Infinity);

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
        this.eventHistory = new Map(); // Store event history
        this.channelHistory = new Map(); // Store channel history
    }



    usePlugin(plugin, options = {}) {
        if (typeof plugin.install === 'function') {
            plugin.install(this, options); // 'this' is the Transformer instance
            this.plugins.push(plugin);
            this.log('info', `Plugin installed: ${plugin.name || 'anonymous'}`);
        } else {
            this.log('error', 'Invalid plugin: missing install method.');
        }
    }



        // HTTP
    // The old 'get' method had a specific signature with 'items', 'fn', 'data'
    // The new HttpService.get is simpler (url, options).
    // You'll need to adapt or provide a new interface on Transformer.
    async getFromUrl(urlString, httpOptions = {}) { // New, clearer name
        try {
            const responseData = await this.http.get(urlString, httpOptions);
            this.emit('get', responseData); // Transformer can still emit its own events
            return responseData;
        } catch (error) {
            this.log('error', `Transformer.getFromUrl failed for ${urlString}: ${error.message}`);
            this.emit('get-error', error); // Emit specific error event
            throw error; // Re-throw for caller
        }
    }


       // ... other http methods, adapting signatures as needed.
    // For example, retry logic can be:
    async getWithRetry(urlString, attempts, httpOptions = {}) {
        return this.http.retryRequest(() => this.http.get(urlString, httpOptions), attempts);
    }


    async postToUrl(urlString, data, httpOptions = {}) { // New, clearer name
        try {
            const responseData = await this.http.post(urlString, data, httpOptions);
            this.emit('post', responseData);
            return responseData;
        } catch (error) {
            this.log('error', `Transformer.postToUrl failed for ${urlString}: ${error.message}`);
            this.emit('post-error', error);
            throw error;
        }
    }


     // File System
     resolvePath(subPath = "", basePath = process.cwd()) {
        return this.fs.resolvePath(subPath, basePath); // Delegate
    }

    message(data, message = "message") {
        // Perform some action...
        //console.log('Action performed with data:', data);

        // Emit an event
        this.emit(message, data);

        // Store the event in history
        this.storeEvent(message, data);
    }

    // Method to perform some action and emit an event
    performAction(data, actionPerformed = "actionPerformed") {
        // Perform some action...
        //console.log('Action performed with data:', data);

        // Emit an event
        this.emit(actionPerformed, data);

        // Store the event in history
        this.storeEvent(actionPerformed, data);
    }

    // Store emitted events in history
    storeEvent(eventName, data) {
        if (this.eventHistory && !this.eventHistory.has(eventName)) {
            this.eventHistory.set(eventName, []);
        }
        this.eventHistory.get(eventName).push(data);
    }

    // Replay stored events for a new listener
    on(eventName, listener) {
        super.on(eventName, listener); // Attach the listener

        // Replay stored events for this listener
        if (this.eventHistory && this.eventHistory.has(eventName)) {
            this.eventHistory.get(eventName).forEach((data) => {
                listener(data);
            });
        }
    }

    // Method to publish data to a channel // Method to publish data to a channel
    publish(channel, data) {
        //console.log(`Publishing to channel "${channel}":`, data);

        // Emit an event for the channel
        this.emit(channel, data);

        // Store the data in the channel's history
        this.storeChannelData(channel, data);
    }

    // Store published data in channel history
    storeChannelData(channel, data) {
        if (!this.channelHistory.has(channel)) {
            this.channelHistory.set(channel, []);
        }
        this.channelHistory.get(channel).push(data);
    }

    // Method to subscribe to a channel
    subscribe(channel, listener) {
        // Attach the listener to the channel
        this.on(channel, (data) => {
            // Pass both the channel name and data to the listener
            listener(channel, data);
        });

        // Replay stored data for this channel to the new listener
        if (this.channelHistory.has(channel)) {
            this.channelHistory.get(channel).forEach((data) => {
                listener(channel, data);
            });
        }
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
    async executeMiddlewareQueueWithTimingOLDER(middlewares, context, done) {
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
    
            // Uses the standard middleware execution queue
            this.executeMiddlewareQueue(allMiddlewares, context, (err) => {
                if (err) {
                    // If executeMiddlewareQueue passes an error to its final callback,
                    // you might want to handle it here, possibly by invoking error recovery
                    // or sending an error response.
                    // For now, assuming executeMiddlewareQueue handles its own errors via 'next(err)'
                    // or the error needs to be propagated to a global error handler.
                    // If error recovery is desired here, you could call:
                    // context.error = err;
                    // return this.executeErrorRecovery(context, (recoveryErr) => {
                    //     if (recoveryErr) {
                    //         // Handle failure of error recovery itself
                    //         console.error("Error recovery failed:", recoveryErr);
                    //         if (!res.headersSent) {
                    //             res.statusCode = 500;
                    //             res.end("Internal Server Error after recovery attempt");
                    //         }
                    //     }
                    // });
                    // Or, if executeMiddlewareQueue is expected to pass errors for the routeHandler to decide:
                    // For now, we assume if err is present, the response might have been handled by middleware.
                    // If not, the routeHandler might need to be aware or we need a more robust error step here.
                    // Simplest for now: if an error reaches here, it implies middleware chain failed before routeHandler.
                    // Depending on executeMiddlewareQueue's 'done' contract, error handling might need adjustment.
                    // Assuming 'done(error)' in executeMiddlewareQueue means error occurred and was handled or needs to be.
                    // Let's assume for now `executeMiddlewareQueue` handles sending error responses via `next(err)`
                    // and `done(err)` is primarily for signaling completion status.
                    // If `err` is present here, it means the chain was broken.
                    if (err && !res.headersSent) {
                        // A default error response if nothing has handled it yet.
                        res.statusCode = 500;
                        res.end('Middleware execution error');
                        return;
                    }
                    // If no error, or error already handled by middleware (response sent), proceed.
                    if (!err) {
                         routeHandler(req, res);
                    }
                    return; // Explicitly return
                }
                // Once middleware is done, execute the route handler
                routeHandler(req, res);
            });
        }

    async handleRequestOLD(req, res, routePath, routeHandler) {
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
    async executeMiddlewareQueueWithRetryREMOVED(middlewares, context, done, retryCount = 0, maxRetries = 3) {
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
    async executeMiddlewareQueueWithRetryOLD(middlewares, context, done) {
        this.executeMiddlewareQueue(middlewares, context, done); // Simplified without retry logic for this example
    }
        /**
     * Execute middleware queue (global + route) with retry mechanism.
     * @param {Array} middlewares - Array of middleware functions.
     * @param {Object} context - Context object containing request, response, and retry info.
     * @param {Function} done - Final callback when all middlewares are done.
     * @param {Number} [retryCount=0] - The current retry attempt.
     * @param {Number} [maxRetries=this.maxRetries] - The maximum number of retry attempts.
     */
        async executeMiddlewareQueueWithRetry(middlewares, context, done, retryCount = 0, maxRetries = this.maxRetries) {
            let index = -1;
            const next = async (error) => {
                if (error) {
                    // Retry if max retries not reached
                    if (retryCount < maxRetries) {
                        this.log("warn", `Retrying middleware execution... (Attempt ${retryCount + 1}/${maxRetries}) due to: ${error.message}`);
                        // Ensure the same set of middlewares is passed for retry
                        return this.executeMiddlewareQueueWithRetry(middlewares, context, done, retryCount + 1, maxRetries);
                    } else {
                        // Max retries reached, start error recovery
                        this.log("error", `Max retries reached for middleware execution. Error: ${error.message}. Starting error recovery...`);
                        context.error = error; // Attach error to context for recovery middleware
                        return this.executeErrorRecovery(context, done); // Pass the original 'done' callback
                    }
                }
                index++;
                if (index < middlewares.length) {
                    try {
                        // Ensure 'next' is passed correctly to the current middleware
                        await middlewares[index](context.req, context.res, next);
                    } catch (err) {
                        // Catch synchronous errors thrown by middleware and pass to next (which handles errors/retries)
                        next(err);
                    }
                } else {
                    done(); // All middlewares finished successfully
                }
            };
            next(); // Start the middleware execution
        }




          // --- Logging (remains on Transformer, passed to services) ---
    logOLDER1(type = "info", message = "", data = null) {
        const types = {
            info: "\x1b[36m%s\x1b[0m", // Cyan
            warn: "\x1b[33m%s\x1b[0m", // Yellow
            error: "\x1b[31m%s\x1b[0m", // Red
        };
        const FgGreen = "\x1b[32m%s\x1b[0m";
        let logMessage = `[Transformer] [${type.toUpperCase()}] ${message}`;
        if (data !== null && data !== undefined) {
             // Simple data logging; for complex objects, consider util.inspect or similar
            logMessage += ` ${typeof data === 'object' ? JSON.stringify(data, null, 2) : data}`;
        }
        console.log(FgGreen, types[type] || types["info"], logMessage);
    }


    log(type = "info", message = "", data = null) {
        const types = {
            info: "\x1b[36m%s\x1b[0m",
            warn: "\x1b[33m%s\x1b[0m",
            error: "\x1b[31m%s\x1b[0m",
        };
        const FgGreen = "\x1b[32m%s\x1b[0m";
        let logMessage = `[Transformer] [${type.toUpperCase()}] ${message}`;
         if (data !== null && data !== undefined) {
             try {
                logMessage += ` ${typeof data === 'object' ? JSON.stringify(data) : data}`; // Keep data on one line for console
             } catch (e) {
                logMessage += ` [UnserializableData]`;
             }
        }
        console.log(FgGreen, types[type] || types["info"], logMessage);
    }


       // Centralized error logging on Transformer
       logErrorToTransformerOLDER1(err, contextInfo = {}) {
        const errorLogEntry = {
            message: err.message,
            stack: err.stack,
            timestamp: new Date().toISOString(),
            context: contextInfo,
        };
        this.errorLog.push(errorLogEntry);
        this.log('error', `Logged error: ${err.message}`, { context: contextInfo }); // Also log via main logger
        if (this.errorLog.length > (options.errorLogLimit || 1000)) { // Limit error log size
            this.errorLog.shift();
        }
    }


    logErrorToTransformer(err, contextInfo = {}) {
        const errorLogEntry = {
            message: err.message,
            stack: err.stack, // Consider conditionally including stack (e.g., in dev mode)
            timestamp: new Date().toISOString(),
            context: contextInfo,
        };
        this.errorLog.push(errorLogEntry);
        if (this.errorLog.length > this.errorLogLimit) {
            this.errorLog.shift();
        }
        this.log('error', `Logged error: ${err.message}`, { context: contextInfo.operation || 'general' });
    }
    



          // log method (already present in your class)
    logOLD1(type = "info", message = "") {
        const types = {
            info: "\x1b[36m%s\x1b[0m",
            warn: "\x1b[33m%s\x1b[0m",
            error: "\x1b[31m%s\x1b[0m",
        };
        const FgGreen = "\x1b[32m%s\x1b[0m"; // For Transformer class logs
        console.log(FgGreen, `[Transformer]`, types[type] || types["info"], `[${type.toUpperCase()}] ${message}`);
    }

    // Logging, autobinding, and autoinvoking (unchanged)
    logOLD(type = "info", message = "") {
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


      // --- Middleware Methods (Delegated) ---
      useGlobalMiddleware(middleware) { // Renamed to avoid conflict if Transformer had its own 'use'
        return this.middlewareManager.useGlobal(middleware);
    }

    useRouteMiddleware(path, ...middlewares) { // Renamed
        return this.middlewareManager.useRoute(path, ...middlewares);
    }

    useErrorRecoveryMiddleware(middleware) { // Renamed
        return this.middlewareManager.useErrorRecovery(middleware);
    }
/**
     * Handles the request as middleware
     * @param {String} routePath
     * @param {Object} req
     * @param {Object} res
     * @param {Function} routeHandler
     * @param {Object} sharedContext
     */

    // In Transformer class - MODIFIED version
async handleRequestAsMiddleware(routePath, req, res, routeHandler) { // Remove sharedContext from parameters here
    // Transformer now prepares the shared context that its managed middleware functions might need
    const initialSharedContext = {
        fs: this.fs,
        http: this.http,
        pubsub: this.pubsub,
        // Provide a logging function for middleware that routes through Transformer's log
        log: (type, message, data) => this.log(type, `[Middleware] ${message}`, data),
        // You could add other utilities or config access from Transformer if needed
        // getTransformerOption: (key) => this.options[key], // Example
    };

    this.log('info', `Handling request via middleware for route '${routePath}'.`);
    // Pass the internally prepared initialSharedContext
    return this.middlewareManager.handleRequest(
        routePath,
        req,
        res,
        routeHandler,
        initialSharedContext // This is now always provided by Transformer
    );
}
    async handleRequestAsMiddlewareOLDER(routePath, req, res, routeHandler, sharedContext = {}) { // Renamed
        return this.middlewareManager.handleRequest(routePath, req, res, routeHandler, sharedContext);
    }


      // --- Pub/Sub Methods (Delegated) ---
      publishToChannel(channel, data) { // Renamed
        return this.pubsub.publish(channel, data);
    }


    subscribeToChannel(channel, listener) { // Renamed
        return this.pubsub.subscribe(channel, listener);
    }

    emitEvent(eventName, data) { // General event emission via PubSubService
        return this.pubsub.emitAndStore(eventName, data);
    }

     // For listening to events managed by PubSubService:
     listenToEvent(eventName, listener) { // Renamed 'on' for clarity
        return this.pubsub.on(eventName, listener);
    }


       // --- Stream Data Transformation Middleware (Remains on Transformer) ---
    /**
     * Adds a middleware function for transforming stream data chunks.
     * @param {Function} middlewareFn - Middleware function (chunk) => Promise<transformedChunk> or (chunk) => transformedChunk.
     */
    addStreamMiddleware(middlewareFn) {
        if (typeof middlewareFn !== 'function') {
            throw new Error("Stream middleware must be a function.");
        }
        this.streamMiddlewareStack.push(middlewareFn);
    }


    async applyStreamMiddleware(chunk) {
        let currentChunk = chunk;
        for (const middlewareFn of this.streamMiddlewareStack) {
            currentChunk = await Promise.resolve(middlewareFn(currentChunk));
        }
        return currentChunk;
    }


    /**
     * Fetches the error logs
     */
    getErrorLogs() {
        return [...this.errorLog];
    }
    getErrorLogsOLD() {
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



    // Inside your Transformer class:

/**
 * Asynchronously processes an array of data items in batches.
 *
 * This method iterates through the provided `dataBatchArray`, slicing it into smaller
 * batches of the specified `batchSize`. For each batch, it calls the provided
 * `transformFn`.
 *
 * Non-Blocking Behavior Considerations:
 * - If `transformFn` is an asynchronous function (i.e., returns a Promise, such as
 * an async function or a function performing I/O), `processInBatches` will
 * `await` its completion. This allows the Node.js event loop to continue
 * processing other tasks while `transformFn` is waiting for I/O or other
 * asynchronous operations.
 * - If `transformFn` is a synchronous function that performs significant CPU-bound
 * work, it will block the event loop for the duration of its execution on that
 * batch. The `async` nature of `processInBatches` itself does not convert
 * synchronous blocking code within `transformFn` into non-blocking code.
 * If you have CPU-intensive synchronous batch transformations, consider strategies
 * within `transformFn` itself (e.g., offloading to worker threads) to avoid
 * blocking the main event loop.
 *
 * Error Handling:
 * - If any invocation of `transformFn` throws an error or returns a rejected Promise,
 * `processInBatches` will stop processing further batches and will propagate
 * (re-throw) that error. The caller should use try/catch to handle potential errors.
 *
 * @param {Array<any>} dataBatchArray - The array of data items to be processed.
 * @param {Function} transformFn - An asynchronous or synchronous function that will be
 * called with each batch. It receives one argument:
 * `batch` (an array of items from `dataBatchArray`).
 * It can return a Promise or a direct value (which will
 * be wrapped in a Promise by `await`).
 * @param {number} [batchSize=10] - The number of items to include in each batch.
 * @returns {Promise<void>} A Promise that resolves when all batches have been
 * successfully processed, or rejects if `transformFn`
 * throws an error for any batch.
 */
async processInBatches(dataBatchArray, transformFn, batchSize = 10) {
    if (!Array.isArray(dataBatchArray)) {
        const err = new TypeError("dataBatchArray must be an array.");
        this.log('error', 'processInBatches: Invalid argument.', { error: err.message });
        throw err;
    }
    if (typeof transformFn !== 'function') {
        const err = new TypeError("transformFn must be a function.");
        this.log('error', 'processInBatches: Invalid argument.', { error: err.message });
        throw err;
    }
    if (typeof batchSize !== 'number' || batchSize <= 0 || !Number.isInteger(batchSize)) {
        const err = new TypeError("batchSize must be a positive integer.");
        this.log('error', 'processInBatches: Invalid argument.', { error: err.message });
        throw err;
    }

    const totalItems = dataBatchArray.length;
    if (totalItems === 0) {
        this.log('info', 'processInBatches: dataBatchArray is empty, nothing to process.');
        return;
    }

    this.log('info', `Starting batch processing. Total items: ${totalItems}, Batch size: ${batchSize}`);
    const numBatches = Math.ceil(totalItems / batchSize);

    for (let i = 0; i < totalItems; i += batchSize) {
        const batch = dataBatchArray.slice(i, i + batchSize);
        const currentBatchNumber = Math.floor(i / batchSize) + 1;
        
        this.log('debug', `Processing batch ${currentBatchNumber}/${numBatches} (items ${i + 1} to ${Math.min(i + batchSize, totalItems)})`);
        
        try {
            // `await` correctly handles if transformFn is sync or async (returns a Promise).
            // If transformFn is a long-running synchronous CPU-bound task,
            // this line will block the event loop for the duration of that task.
            await transformFn(batch);
            this.log('debug', `Batch ${currentBatchNumber}/${numBatches} processed successfully.`);
        } catch (error) {
            this.log('error', `Error processing batch ${currentBatchNumber}/${numBatches}: ${error.message}`, {
                // For security and log size, avoid logging entire batch content in production errors
                // batchPreview: batch.slice(0, Math.min(batch.length, 3)), // Example preview
                errorStack: error.stack
            });
            // Re-throw the error to stop processing and alert the caller.
            // If you wanted to continue with other batches, you would catch the error here,
            // log/store it, and not re-throw.
            throw error;
        }
    }
    this.log('info', `Batch processing completed for ${totalItems} items.`);
}

    /**
     * Batch process chunks of data for optimized transformation.
     * @param {Array} dataBatch - An array of data to process in batches.
     * @param {Function} transformFn - The transformation function to apply.
     * @param {number} batchSize - Number of items per batch.
     */
    async processInBatchesOLD(dataBatch, transformFn, batchSize = 10) {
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
        if (typeof validationFn !== 'function') {
            throw new Error("Schema validator must be a function.");
        }
        this.schemaValidator = validationFn;
    }
    validateSchemaOLD(validationFn) {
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
     * A class method that returns a function for making HTTP GET requests.
     *
     * @param {Function} resolve - The function to call when the request is successful.
     * @param {Function} reject - The function to call when the request encounters an error.
     * @returns {Function} - The function for making HTTP GET requests.
     */
    fns(resolve = () => {}, reject = () => {}) {
        /**
         * The function for making HTTP GET requests.
         *
         * @param {string} protocal - The protocol to use for the request (e.g., 'https').
         * @param {string} url - The URL to make the request to.
         * @param {Function} fn - The function to call after the request is completed.
         * @returns {Function} - The function for setting options and handling the response.
         */
        return (protocal = "https", url, fn = () => {}) => {
            /**
             * The function for setting options and handling the response.
             *
             * @param {Object} options - The options for the request.
             * @param {Array} data - The array to store response chunks.
             */
            return (options = {}, data = []) => {
                protocal["get"](url, options, (response) => {
                    response.on("data", (chunk) => {
                        data.push(chunk);
                    });
                    response.on("error", (error) => {
                        reject(error.message || error);
                        fn(error.message || error, null, null);
                        this.emit("get-error", error);
                    });
                    response.on("end", () => {
                        const responseData = JSON.parse(Buffer.concat(data).toString());
                        this.emit("get", responseData);
                        resolve(responseData);
                        fn(null, responseData, data);
                    });
                });
            };
        };
    }

    /**
     * Performs a GET request to the specified URL and retrieves the response data.
     *
     * @param {string} [url='https://jsonplaceholder.typicode.com/comments'] - The URL to perform the GET request.
     * @param {function} [fn=() => {}] - The callback function to be executed during the GET request.
     * @param {object} [options={}] - The options for the GET request.
     * @param {Array} [data=[]] - The array to store the response data chunks.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */

    async getRemove(items = "users", url = "https://dummyjson.com", fn = () => {}, options = {}, data = []) {
        return new Promise((resolve, reject) => {
            https.get(`${url}/${items}`, options, (response) => {
                response.on("data", (chunk) => {
                    data.push(chunk);
                });
                response.on("error", (error) => {
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                    this.emit("get-error", error);
                });
                response.on("end", () => {
                    const responseData = JSON.parse(Buffer.concat(data).toString());
                    this.emit("get", responseData);
                    resolve(responseData);
                    fn(null, responseData, data);
                });
            });
        });
    }
    // async get(url = "https://dummyjson.com/users", fn = () => {}, options = {}, data = []) {
    //     return new Promise((resolve, reject) => {
    //         https.get(url, options, (response) => {
    //             response.on("data", (chunk) => {
    //                 data.push(chunk);
    //             });
    //             response.on("error", (error) => {
    //                 reject(error.message || error);
    //                 fn(error.message || error, null, null);
    //                 this.emit("get-error", error);
    //             });
    //             response.on("end", () => {
    //                 const responseData = JSON.parse(Buffer.concat(data).toString());
    //                 this.emit("get", responseData);
    //                 resolve(responseData);
    //                 fn(null, responseData, data);
    //             });
    //         });
    //     });
    // }

    /**
     * Generates the options object for making HTTP requests.
     *
     * @param {string} url - The URL for the request.
     * @param {string} method - The HTTP method for the request (default: 'POST').
     * @param {number} port - The port for the request (default: 443).
     * @param {Object} headers - The headers for the request (default: {'Content-Type': 'application/json'}).
     * @returns {Object} - The options object.
     */
    options(url, method = "POST", port = 443, headers = { "Content-Type": "application/json" }) {
        const options = new URL(url);
        options.port = port;
        options.method = method;
        options.headers = headers;
        return options;
    }

    /**
     * Performs an API request to the specified URL using the provided options.
     *
     * @param {string} url - The URL to which the API request will be sent.
     * @param {object} options - The options for the API request.
     * @param {function} [fn=() => {}] - The callback function to be executed during the API request.
     * @param {Array} [data=[]] - The array to store the response data chunks.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async apiRequest(items = "users", url = "https://dummyjson.com", options, fn = () => {}, data = []) {
        return new Promise((resolve, reject) => {
            https.request(url, options, (response) => {
                response.on("data", (chunk) => {
                    data.push(chunk);
                });
                response.on("error", (error) => {
                    this.emit("apiRequest-error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
                response.on("end", () => {
                    const responseData = JSON.parse(Buffer.concat(data).toString());
                    this.emit("apiRequest", responseData);
                    resolve(responseData);
                    fn(null, responseData, data);
                });
            });
        });
    }

    /**
     * Sends a POST request to the specified URL with the provided data.
     *
     * @param {string} url - The URL to which the POST request will be sent.
     * @param {object|string} data - The data to be included in the request body.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {object} [headers={'Content-Type': 'application/json'}] - The headers for the request.
     * @param {string} [datum=''] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async postRemoved(url = "", data = {}, fn = () => {}, headers = { "Content-Type": "application/json" }, datum = "") {
        return new Promise((resolve, reject) => {
            const options = new URL(url);
            options.port = 443;
            options.method = "POST";
            options.headers = headers;

            const req = https.request(options, (response) => {
                response.on("data", (chunk) => {
                    datum += chunk;
                });
                response.on("end", () => {
                    const responseData = JSON.parse(datum);
                    this.emit("post", responseData);
                    resolve(responseData);
                    fn(null, responseData, datum);
                });
                response.on("error", (error) => {
                    this.emit("error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
            });
            req.write(JSON.stringify(data));
            req.end();
        });
    }

    /**
     * Sends a PUT request to the specified URL with the provided data.
     *
     * @param {string} url - The URL to which the PUT request will be sent.
     * @param {object|string} data - The data to be included in the request body.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {object} [headers={'Content-Type': 'application/json'}] - The headers for the request.
     * @param {string} [datum=''] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */

    async putRemoved(url = "", data = {}, fn = () => {}, headers = { "Content-Type": "application/json" }, datum = "") {
        return new Promise((resolve, reject) => {
            const options = new URL(url);
            options.port = 443;
            options.method = "PUT";
            options.headers = headers;

            const req = https.request(options, (response) => {
                response.on("data", (chunk) => {
                    datum += chunk;
                });
                response.on("end", () => {
                    const responseData = JSON.parse(datum);
                    this.emit("put", responseData);
                    resolve(responseData);
                    fn(null, responseData, datum);
                });
                response.on("error", (error) => {
                    this.emit("error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
            });

            req.write(JSON.stringify(data));
            req.end();
        });
    }

    /**
     * Sends a DELETE request to the specified URL.
     *
     * @param {string} url - The URL to which the DELETE request will be sent.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {object} [headers={'Content-Type': 'application/json'}] - The headers for the request.
     * @param {string} [datum=''] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async deleteREmove(url = "", fn = () => {}, headers = { "Content-Type": "application/json" }, datum = "") {
        return new Promise((resolve, reject) => {
            const options = new URL(url);
            options.port = 443;
            options.method = "DELETE";
            options.headers = headers;

            const req = https.request(options, (response) => {
                response.on("data", (chunk) => {
                    datum += chunk;
                });
                response.on("end", () => {
                    const responseData = JSON.parse(datum);
                    this.emit("delete", responseData);
                    resolve(responseData);
                    fn(null, responseData, datum);
                });
                response.on("error", (error) => {
                    this.emit("error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, error, null, null);
                });
            });

            req.write(datum);
            req.end();
        });
    }

    /**
     * Sends a GET request to the specified URL.
     *
     * @param {string} url - The URL to which the GET request will be sent.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {Array} [data=[]] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async GET(url, fn = () => {}, data = []) {
        return new Promise((resolve, reject) => {
            const options = new URL(url);
            options.method = "GET";

            http.get(url, options, (response) => {
                response.on("data", (chunk) => {
                    data.push(chunk);
                });
                response.on("error", (error) => {
                    this.emit("GET-error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
                response.on("end", () => {
                    const responseData = JSON.parse(Buffer.concat(data).toString());
                    this.emit("GET", responseData);
                    resolve(responseData);
                    fn(null, responseData, data);
                });
            });
        });
    }


        // --- HTTP Methods (Delegated to HttpService) ---

    /**
     * Performs a GET request using the configured HttpService.
     * @param {string} urlString - The absolute URL to fetch.
     * @param {object} [httpOptions={}] - Options for HttpService.get (e.g., headers, timeout, cache settings, responseType).
     * @returns {Promise<any>} The parsed response data (e.g., JSON object, text, or Buffer).
     * @throws Will throw an error if the request fails or the response status is not successful.
     */
    async getUrl(urlString, httpOptions = {}) { // Consistent lowercase name
        try {
            this.log('info', `Transformer: Delegating GET request to HttpService for URL: ${urlString}`);
            const responseData = await this.http.get(urlString, httpOptions);
            // Transformer can emit its own events based on the outcome
            this.emit('http:get:success', { url: urlString, data: responseData });
            return responseData;
        } catch (error) {
            this.log('error', `Transformer: HttpService GET failed for ${urlString}: ${error.message}`);
            this.emit('http:get:error', { url: urlString, error: error });
            // this.logErrorToTransformer(error, { operation: 'getUrl', url: urlString });
            throw error; // Re-throw to allow caller to handle
        }
    }

    /**
     * Performs a POST request using the configured HttpService.
     * @param {string} urlString - The absolute URL to post to.
     * @param {any} data - The data/payload for the request body.
     * @param {object} [httpOptions={}] - Options for HttpService.post.
     * @returns {Promise<any>} The parsed response data.
     */
    async postUrl(urlString, data, httpOptions = {}) { // Consistent lowercase name
        try {
            this.log('info', `Transformer: Delegating POST request to HttpService for URL: ${urlString}`);
            const responseData = await this.http.post(urlString, data, httpOptions);
            this.emit('http:post:success', { url: urlString, responseData: responseData });
            return responseData;
        } catch (error) {
            this.log('error', `Transformer: HttpService POST failed for ${urlString}: ${error.message}`);
            this.emit('http:post:error', { url: urlString, error: error });
            // this.logErrorToTransformer(error, { operation: 'postUrl', url: urlString });
            throw error;
        }
    }

    /**
     * Performs a PUT request using the configured HttpService.
     * @param {string} urlString - The absolute URL to put data to.
     * @param {any} data - The data/payload for the request body.
     * @param {object} [httpOptions={}] - Options for HttpService.put.
     * @returns {Promise<any>} The parsed response data.
     */
    async putUrl(urlString, data, httpOptions = {}) { // Consistent lowercase name
        try {
            this.log('info', `Transformer: Delegating PUT request to HttpService for URL: ${urlString}`);
            const responseData = await this.http.put(urlString, data, httpOptions);
            this.emit('http:put:success', { url: urlString, responseData: responseData });
            return responseData;
        } catch (error) {
            this.log('error', `Transformer: HttpService PUT failed for ${urlString}: ${error.message}`);
            this.emit('http:put:error', { url: urlString, error: error });
            // this.logErrorToTransformer(error, { operation: 'putUrl', url: urlString });
            throw error;
        }
    }

    /**
     * Performs a DELETE request using the configured HttpService.
     * @param {string} urlString - The absolute URL to send the DELETE request to.
     * @param {any} [data=null] - Optional data/payload for the request body (less common for DELETE).
     * @param {object} [httpOptions={}] - Options for HttpService.delete.
     * @returns {Promise<any>} The parsed response data.
     */
    async deleteUrl(urlString, data = null, httpOptions = {}) { // Consistent lowercase name
        try {
            this.log('info', `Transformer: Delegating DELETE request to HttpService for URL: ${urlString}`);
            const responseData = await this.http.delete(urlString, data, httpOptions);
            this.emit('http:delete:success', { url: urlString, responseData: responseData });
            return responseData;
        } catch (error) {
            this.log('error', `Transformer: HttpService DELETE failed for ${urlString}: ${error.message}`);
            this.emit('http:delete:error', { url: urlString, error: error });
            // this.logErrorToTransformer(error, { operation: 'deleteUrl', url: urlString });
            throw error;
        }
    }

    /**
     * Performs a generic HTTP request using the configured HttpService for more control.
     * @param {string} method - The HTTP method (e.g., 'GET', 'POST', 'PATCH').
     * @param {string} urlString - The absolute URL.
     * @param {any} [data=null] - The request body data.
     * @param {object} [requestSpecificOptions={}] - Options for HttpService.request (e.g., headers, timeout, responseType).
     * @returns {Promise<{statusCode: number, headers: object, body: Buffer}>} The raw response object.
     */
    async generalHttpRequest(method, urlString, data = null, requestSpecificOptions = {}) {
        try {
            this.log('info', `Transformer: Delegating general HTTP request (${method}) to HttpService for URL: ${urlString}`);
            // Calls the core `request` method of HttpService for full control over the raw response
            const rawResponse = await this.http.request(method, urlString, data, requestSpecificOptions);
            this.emit(`http:${method.toLowerCase()}:rawsuccess`, { url: urlString, response: rawResponse });
            return rawResponse; // Returns {statusCode, headers, body: Buffer}
        } catch (error) {
            this.log('error', `Transformer: HttpService general request (${method} ${urlString}) failed: ${error.message}`);
            this.emit(`http:${method.toLowerCase()}:rawerror`, { url: urlString, error: error });
            // this.logErrorToTransformer(error, { operation: 'generalHttpRequest', method, url: urlString });
            throw error;
        }
    }

    /**
     * Sends an API request using the specified URL and options.
     *
     * @param {string} url - The URL to which the API request will be sent.
     * @param {object} options - The options object for the request.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {Array} [data=[]] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async apiREQUEST(url, options, fn = () => {}, data = []) {
        return new Promise((resolve, reject) => {
            http.request(url, options, (response) => {
                response.on("data", (chunk) => {
                    data.push(chunk);
                });
                response.on("error", (error) => {
                    this.emit("apiREQUEST-error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
                response.on("end", () => {
                    const responseData = JSON.parse(Buffer.concat(data).toString());
                    this.emit("apiREQUEST", responseData);
                    resolve(responseData);
                    fn(null, responseData, data);
                });
            });
        });
    }

    /**
     * Sends a POST request to the specified URL with the provided data and options.
     *
     * @param {string} url - The URL to which the POST request will be sent.
     * @param {object} data - The data to be sent with the POST request.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {object} [headers={'Content-Type': 'application/json'}] - The headers for the request.
     * @param {string} [datum=[]] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async POST(url = "", data = {}, fn = () => {}, headers = { "Content-Type": "application/json" }, datum = []) {
        return new Promise((resolve, reject) => {
            const options = new URL(url);
            // options.port = 3000 || port;
            options.method = "POST";
            options.headers = headers || {};

            const req = http.request(options, (response) => {
                response.on("data", (chunk) => {
                    datum.push(chunk);
                });
                response.on("end", () => {
                    const responseData = JSON.parse(datum);
                    this.emit("POST", responseData);
                    resolve(responseData);
                    fn(null, responseData, datum);
                });
                response.on("error", (error) => {
                    this.emit("error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
            });
            req.write(JSON.stringify(data));
            req.end();
        });
    }

    /**
     * Sends a PUT request to the specified URL with the provided data and options.
     *
     * @param {string} url - The URL to which the PUT request will be sent.
     * @param {object} data - The data to be sent with the PUT request.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {object} [headers={'Content-Type': 'application/json'}] - The headers for the request.
     * @param {string} [datum=''] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async PUT(url = "", data = {}, fn = () => {}, headers = { "Content-Type": "application/json" }, datum = []) {
        return new Promise((resolve, reject) => {
            const options = new URL(url);
            options.method = "PUT";
            options.headers = headers;

            const req = http.request(options, (response) => {
                response.on("data", (chunk) => {
                    datum.push(chunk);
                });
                response.on("end", () => {
                    const responseData = JSON.parse(datum);
                    this.emit("PUT", responseData);
                    resolve(responseData);
                    fn(null, responseData, datum);
                });
                response.on("error", (error) => {
                    this.emit("error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
            });
            req.write(JSON.stringify(data));
            req.end();
        });
    }

    /**
     * Sends a DELETE request to the specified URL with the provided options.
     *
     * @param {string} url - The URL to which the DELETE request will be sent.
     * @param {function} [fn=() => {}] - The callback function to be executed during the request.
     * @param {object} [headers={'Content-Type': 'application/json'}] - The headers for the request.
     * @param {string} [datum=''] - The accumulated response data.
     * @returns {Promise<object>} - A promise that resolves with the parsed response data.
     */
    async DELETE(url = "", fn = () => {}, headers = { "Content-Type": "application/json" }, datum = "") {
        return new Promise((resolve, reject) => {
            const options = new URL(url);
            options.method = "DELETE";
            options.headers = headers;

            const req = http.request(options, (response) => {
                response.on("data", (chunk) => {
                    datum += chunk;
                });
                response.on("end", () => {
                    const responseData = JSON.parse(datum);
                    this.emit("DELETE", responseData);
                    resolve(responseData);
                    fn(null, responseData, datum);
                });
                response.on("error", (error) => {
                    this.emit("error", error.message || error);
                    reject(error.message || error);
                    fn(error.message || error, null, null);
                });
            });
            req.write(datum);
            req.end();
        });
    }




    /**
 * Asynchronously searches for a file within a directory and its subdirectories.
 * @param {string} directoryPath - The path to the directory to start searching from.
 * @param {string} targetFileName - The name of the file to search for.
 * @returns {Promise<string|null>} - A promise that resolves with the full path to the file if found, otherwise null.
 */
async searchFileInDirectoryAsync(directoryPath, targetFileName) {
    try {
        const entries = await fsPromises.readdir(directoryPath, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(directoryPath, entry.name);
            if (entry.isDirectory()) {
                const foundInSubdirectory = await this.searchFileInDirectoryAsync(fullPath, targetFileName);
                if (foundInSubdirectory) {
                    return foundInSubdirectory;
                }
            } else if (entry.isFile() && entry.name === targetFileName) {
                return fullPath;
            }
        }
        return null; // Not found in this directory
    } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EACCES') {
            // Log as a warning or info, as these are expected during recursive scans (e.g., permissions issues, non-existent paths)
            this.log('info', `Could not read directory ${directoryPath}: ${error.message}`);
            return null;
        }
        // For other errors, it might be more critical
        this.log('error', `Unexpected error searching in directory ${directoryPath}: ${error.message}`);
        throw error; // Or return null depending on how strictly you want to handle unexpected errors
    }
}

/**
 * Asynchronously creates a file, including any necessary parent directories.
 * If the file already exists, it logs a message (or can be configured to overwrite or error).
 * @param {string} filePath - The full path to the file to create.
 * @param {string|Buffer} [content=''] - The content to write to the file. Defaults to an empty string.
 * @param {object} [options={}] - Options for writeFile (e.g., { flag: 'wx' } to error if file exists).
 * @returns {Promise<void>} - A promise that resolves when the file is created.
 */

async recursivelyCreateFileAsync(filePath, content = '', fileWriteOptions = {}) {
    return this.fs.recursivelyCreateFileAsync(filePath, content, fileWriteOptions); // Delegate
}
async recursivelyCreateFileAsyncOLDER(filePath, content = '', options = {}) {
    try {
        // Check if file exists if we are not using a flag like 'wx' or if we want to avoid overwriting.
        // For simplicity, let's use a common approach: ensure directory, then write.
        // fsPromises.writeFile will overwrite by default. To prevent this, use options.flag = 'wx'.
        if (options.flag === 'wx' || (options.preventOverwrite && !options.flag)) {
            try {
                await fsPromises.stat(filePath);
                // If stat succeeds, file exists.
                this.log('warn', `File '${filePath}' already exists. Creation skipped due to options.`);
                // Optionally, throw an error if 'wx' was intended but not directly used in writeFile options.
                // if (options.flag === 'wx') throw new Error(`File ${filePath} already exists (EEXIST)`);
                return; // Or throw an error based on desired behavior
            } catch (statError) {
                if (statError.code !== 'ENOENT') {
                    throw statError; // Re-throw if it's not a "file not found" error
                }
                // File does not exist, proceed.
            }
        }

        const directoryPath = path.dirname(filePath);
        await this.recursivelyCreateDirectoryAsync(directoryPath); // Uses the new async version

        await fsPromises.writeFile(filePath, content, options);
        this.log('info', `File '${filePath}' created.`);

    } catch (error) {
        if (error.code === 'EEXIST' && options.flag === 'wx') {
             this.log('warn', `File '${filePath}' already exists (flag 'wx' used).`);
        } else {
            this.log('error', `Error creating file ${filePath}: ${error.message}`);
        }
        throw error; // Propagate the error
    }
}

    recursivelyCreateFileOLD(filePath) {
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

    recursivelyCreateDirectoryOLD(directoryPath) {
        if (!fs.existsSync(directoryPath)) {
            recursivelyCreateDirectory(path.dirname(directoryPath));
            fs.mkdirSync(directoryPath);
        }
    }


    /**
 * Asynchronously creates a directory and any necessary parent directories.
 * If the directory already exists, it does nothing.
 * @param {string} directoryPath - The path to the directory to create.
 * @returns {Promise<string|undefined>} - A promise that resolves with the first directory path created (if any), or undefined if it already existed.
 */
    async recursivelyCreateDirectoryAsync(directoryPath) {
        return this.fs.recursivelyCreateDirectoryAsync(directoryPath); // Delegate
    }
async recursivelyCreateDirectoryAsyncOLDER(directoryPath) {
    try {
        // The `recursive: true` option handles creating parent directories if they don't exist.
        // It returns the first directory path created, or undefined if `directoryPath` already exists.
        const createdPath = await fsPromises.mkdir(directoryPath, { recursive: true });
        if (createdPath) {
             this.log('info', `Directory created: ${createdPath}`);
        } else {
             this.log('info', `Directory already exists: ${directoryPath}`);
        }
        return createdPath;
    } catch (error) {
        this.log('error', `Error creating directory ${directoryPath}: ${error.message}`);
        throw error; // Propagate the error
    }
}

    searchFileInDirectoryStreamOLD(directoryPath, targetFileName, callback) {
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

    /**
 * Returns a Readable stream that emits full paths of found files matching targetFileName
 * by recursively searching from directoryPath.
 * @param {string} directoryPath - The path to the directory to start searching from.
 * @param {string} targetFileName - The name of the file to search for.
 * @returns {Readable} - A Readable stream that emits file paths.
 */
searchFileInDirectoryStream(directoryPath, targetFileName) {
    const stream = new Readable({
        objectMode: true, // Emitting strings (paths)
        read() {} // We'll push data manually
    });

    const search = async (currentDir) => {
        try {
            const entries = await fsPromises.readdir(currentDir, { withFileTypes: true });
            for (const entry of entries) {
                const fullPath = path.join(currentDir, entry.name);
                if (entry.isDirectory()) {
                    await search(fullPath); // Continue searching in subdirectory
                    if (!stream.readable) return; // Stop if stream is destroyed
                } else if (entry.isFile() && entry.name === targetFileName) {
                    if (!stream.push(fullPath)) {
                        // If push returns false, wait for 'drain' if we were to implement backpressure
                        // For this model, we just check if stream is still readable.
                        this.log('debug', `Backpressure indicated for searchFileInDirectoryStream, but continuing push.`);
                    }
                    if (!stream.readable) return;
                }
            }
        } catch (error) {
            if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EACCES') {
                this.log('info', `searchFileInDirectoryStream: Could not read directory ${currentDir}: ${error.message}`);
            } else {
                this.log('error', `searchFileInDirectoryStream: Error in directory ${currentDir}: ${error.message}`);
                stream.emit('error', error); // Emit error on the stream
            }
        }
    };

    // Start the search and signal end when done
    (async () => {
        await search(directoryPath);
        stream.push(null); // Signal end of stream
    })();

    return stream;
}

    recursivelyCreateFileStreamOLD(filePath, callback) {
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

    /**
 * Ensures the directory for the file exists and returns a WritableStream to the file.
 * @param {string} filePath - The full path to the file.
 * @param {object} [options] - Options for fs.createWriteStream.
 * @returns {Promise<fs.WriteStream>} - A promise that resolves with a WritableStream to the file.
 */
async recursivelyCreateFileAndGetWriteStream(filePath, options = {}) {
    try {
        const directoryPath = path.dirname(filePath);
        await this.recursivelyCreateDirectoryAsync(directoryPath); // Ensure directory exists

        // Check if file exists if 'wx' flag is intended to prevent overwrite,
        // as createWriteStream doesn't directly error with 'wx' in the same way writeFile does.
        if (options.flags === 'wx' || options.flag === 'wx') { // fs.createWriteStream uses 'flags'
             try {
                await fsPromises.access(filePath, fs.constants.F_OK);
                // If access succeeds, file exists.
                const err = new Error(`File ${filePath} already exists (EEXIST)`);
                err.code = 'EEXIST';
                throw err;
            } catch (accessError) {
                if (accessError.code !== 'ENOENT') {
                    throw accessError; // Re-throw if it's not "file not found"
                }
                // File does not exist, proceed.
            }
        }

        const writableStream = fs.createWriteStream(filePath, options);
        this.log('info', `Writable stream created for file: ${filePath}`);
        return writableStream;
    } catch (error) {
        this.log('error', `Error preparing writable stream for file ${filePath}: ${error.message}`);
        throw error;
    }
}

    createDirectoryRecursiveStreamOLD(directoryPath, callback) {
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
 * Asynchronously creates a directory and returns a stream that ends when done.
 * This is a bit unconventional; usually, a Promise is sufficient (see recursivelyCreateDirectoryAsync).
 * This stream doesn't emit data, only 'end' or 'error'.
 * @param {string} directoryPath - The path to the directory to create.
 * @returns {Readable} - A Readable stream that ends when the directory is created or an error occurs.
 */
createDirectoryRecursiveStream(directoryPath) {
    const stream = new Readable({
        read() {} // No data to push, just signals
    });

    (async () => {
        try {
            await this.recursivelyCreateDirectoryAsync(directoryPath); // Use the new async version
            stream.push(null); // Signal success/end
        } catch (error) {
            stream.emit('error', error);
        }
    })();

    return stream;
}

    /**
     * Autobinds class methods to the instance of the class.
     *
     * @param {Object} className - The class whose methods will be autobound.
     */
    autobinderOLDER1(className = {}) {
        for (let method of Object.getOwnPropertyNames(className.prototype)) {
            if (typeof this[method] === "function" && method !== "constructor") {
                this[method] = this[method].bind(this);
            }
        }
    }


         // Autobind, Autoinvoker definitions (ensure they are present)
         autobinder(className = {}) {
            for (let method of Object.getOwnPropertyNames(className.prototype)) {
                if (method !== 'constructor' && typeof this[method] === 'function') {
                     if (!this[method].name.startsWith('_') && method !== 'log' && method !== 'autobinder' && method !== 'autobind' && method !== 'autoinvoker' && method !== 'autoinvoked') { // Avoid autobinding private-like or core methods again if superclass did
                        this[method] = this[method].bind(this);
                     }
                }
            }
        }

    /**
     * Autobinds the autobinder method to the current instance and invokes it with the specified class.
     *
     * @param {Object} className - The class whose methods will be autobound.
     */
    autobindOLDER1(className = {}) {
        this.autobinder = this.autobinder.bind(this);
        this.autobinder(className);
    }


       autobind(className = {}) {
        if (!this.autobinder) {
             console.warn("Transformer: autobinder method not found for autobind call."); // Should not happen if defined
             return;
        }
        this.autobinder = this.autobinder.bind(this); // Bind autobinder itself first
        this.autobinder(className);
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


        async _transform(chunk, encoding, callback) {
        try {
            let dataToProcess = chunk; // Input chunk
            this.log('debug', '_transform received chunk.', { type: typeof chunk, encoding: encoding });

            // Optional: If you expect input chunks to be JSON strings that need parsing for processing
            // This depends on your Transformer's specific input contract.
            // If chunk can already be an object, this might not be needed or could be conditional.
            // For a generic objectMode stream, 'chunk' could already be the object.
            // If (typeof dataToProcess === 'string' && this.options.parseInputJsonString) {
            //     try {
            //         dataToProcess = JSON.parse(dataToProcess);
            //         this.log('debug', 'Parsed incoming JSON string chunk to object.');
            //     } catch (parseError) {
            //         this.log('error', 'Failed to parse incoming JSON string chunk.', parseError);
            //         return callback(new Error(`Invalid input JSON: ${parseError.message}`));
            //     }
            // }


            // 1. Schema Validation (if a validator is set)
            if (this.schemaValidator) {
                if (!this.schemaValidator(dataToProcess)) {
                    this.log('warn', 'Schema validation failed for chunk.', dataToProcess);
                    return callback(new Error("Schema validation failed"));
                }
                this.log('debug', 'Chunk passed schema validation.');
            }

            // 2. Apply Stream-Specific Middleware (if any are added)
            if (this.streamMiddlewareStack.length > 0) {
                dataToProcess = await this.applyStreamMiddleware(dataToProcess);
            }

            // 3. Prepare and push the output based on configuration
            if (this.options.outputAsJsonString) {
                if (dataToProcess === undefined) {
                    // JSON.stringify(undefined) is undefined. Pushing undefined to a stream is problematic.
                    // Decide how to handle: push null, an empty string, or error.
                    // Pushing null which becomes "null" string is common.
                    this.push("null"); // Or null if next stream is objectMode and handles nulls.
                                       // If outputting strings, "null" is safer.
                    this.log('debug', '_transform pushed "null" (for undefined data with stringifyOutput).');
                } else {
                    try {
                        const jsonString = JSON.stringify(dataToProcess);
                        this.push(jsonString);
                        this.log('debug', '_transform pushed JSON string output.', { length: jsonString.length });
                    } catch (stringifyError) {
                        this.log('error', `Failed to JSON.stringify output chunk: ${stringifyError.message}`, dataToProcess);
                        return callback(new Error(`Failed to JSON.stringify output chunk: ${stringifyError.message}`));
                    }
                }
            } else {
                // Default behavior: push the processed data as-is (object, string, number, etc.)
                this.push(dataToProcess);
                this.log('debug', '_transform pushed processed data as-is.', { type: typeof dataToProcess });
            }
            
            callback(); // Signal that processing of this chunk is complete

        } catch (err) {
            this.log('error', `Error in _transform: ${err.message}`, { stack: err.stack });
            callback(err); // Pass the error to the stream's error handling
        }
    }

      // --- Core Transform Logic ---
      // Inside Transformer class:
async _transformOLDER(chunk, encoding, callback) {
    try {
        let dataToProcess = chunk;
        this.log('debug', '_transform received chunk.', { type: typeof chunk, encoding: encoding });

        // 1. Schema Validation (if a validator is set)
        if (this.schemaValidator) {
            if (!this.schemaValidator(dataToProcess)) { // Assuming schemaValidator is synchronous
                this.log('warn', 'Schema validation failed for chunk.', dataToProcess);
                return callback(new Error("Schema validation failed"));
            }
            this.log('debug', 'Chunk passed schema validation.');
        }

        // 2. Apply Stream-Specific Middleware (if any are added)
        if (this.streamMiddlewareStack.length > 0) {
            dataToProcess = await this.applyStreamMiddleware(dataToProcess);
        }

        // 3. Push the processed data
        // Regarding JSON.stringify:
        // Your stream is in objectMode: true by default.
        // If the intent is for this Transformer to output JavaScript objects/values,
        // then pushing dataToProcess directly is correct.
        // If the specific intent for an instance of this Transformer is to output JSON strings,
        // then JSON.stringify would be used. This could be a configurable behavior.

        // For a general-purpose Transformer, pushing the object is more flexible.
        // Users can pipe to a dedicated stringifying transform if needed.
        this.push(dataToProcess);
        this.log('debug', '_transform pushed processed chunk.', { type: typeof dataToProcess });
        callback(); // Signal that processing of this chunk is complete

    } catch (err) {
        this.log('error', `Error in _transform: ${err.message}`, { stack: err.stack });
        // this.logErrorToTransformer(err, { operation: '_transform' }); // Use your structured error logger
        callback(err); // Pass the error to the stream's error handling
    }
}
      async _transformOLDER(chunk, encoding, callback) {
        try {
            let dataToPush = chunk;
            if (this.schemaValidator && !this.schemaValidator(dataToPush)) {
                // Decide how to handle validation failure: error or skip
                this.log('warn', 'Schema validation failed for chunk.', dataToPush);
                return callback(new Error("Schema validation failed")); // Or callback() to drop chunk
            }

            if (this.streamMiddlewareStack.length > 0) {
                dataToPush = await this.applyStreamMiddleware(dataToPush);
            }
            
            // Your original push logic:
            // this.push(JSON.stringify(dataToPush));
            // Consider the objectMode and what the next stream expects.
            // If objectMode=true and next stream expects objects, just push dataToPush.
            this.push(dataToPush); 
            callback();
        } catch (err) {
            this.log('error', `Error in _transform: ${err.message}`);
            this.logErrorToTransformer(err, { operation: '_transform' });
            callback(err);
        }
    }


        // --- Core Transform Logic ---
    // (This remains largely the same unless transformations directly use the new services)
    _transformOLDd(chunk, encoding, callback) {
        // Example: Maybe a middleware from MiddlewareManager is applied here
        // let processedChunk = await this.middlewareManager.applyTransformationMiddleware(chunk, this.context);
        // For now, keeping your original logic:
        try {
            // If you had applyMiddleware here for transformation (not routing)
            // this.applyMiddleware(chunk).then(processed => {
            //    this.push(processed);
            //    callback();
            // }).catch(err => callback(err));
            
            // Original:
            this.push(JSON.stringify(chunk)); // If objectMode, and next stream expects string
            // If objectMode and next stream expects object: this.push(chunk);
            callback();
        } catch (err) {
            callback(err);
        }
    }

    _transformOLD(chunk, encoding = "utf-8", fn) {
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


    async _flush(callback) {
        try {
            this.log('info', 'Stream flush started: performing final operations.');
            // Example: await someAsyncFinalizationTask();
            // Example: if (this.hasBufferedSummary) this.push(this.bufferedSummary);
            this.log('info', 'Stream flush: final operations complete.');
            callback(); // Signal completion
        } catch (err) {
            this.log('error', `Error in _flush: ${err.message}`, { stack: err.stack });
            // this.logErrorToTransformer(err, { operation: '_flush' });
            callback(err); // Signal error
        }
    }

    _flushOLDER(callback) {
        this.log('info', 'Stream flush called.');
        callback();
    }
    _flushOLd(fn) {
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


    async _final(callback) {
        try {
            this.log('info', 'Stream final started: performing final write-side cleanup.');
            // Example: await releaseSomeResourceUsedByWrites();
            this.log('info', 'Stream final: write-side cleanup complete.');
            callback();
        } catch (err) {
            this.log('error', `Error in _final: ${err.message}`, { stack: err.stack });
            // this.logErrorToTransformer(err, { operation: '_final' });
            callback(err);
        }
    }


     _finalOLDER(callback) {
        this.log('info', 'Stream final called.');
        callback();
    }

    _finalOLD(fn) {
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

module.exports = Transformer;
