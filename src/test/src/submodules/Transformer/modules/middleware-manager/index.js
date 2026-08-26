// middleware.manager.js
const { URL } = require("url"); // May not be strictly needed here, but often useful with routing

class MiddlewareManager {
    constructor(options = {}, logger = console, owner) {
        this.logger = logger;
        //this.owner = owner; // Reference to the calling class (e.g., Transformer) if needed for context or emitting events

        this.globalMiddlewares = [];
        this.routeMiddlewares = {}; // path: [middlewares]
        this.errorRecoveryMiddlewares = [];

        // Options could include default maxRetries, etc.
        this.maxRetries = options.maxRetries || 3;
        // this.retryDelay = options.retryDelay || 500; // Handled by HttpService, but retrying middleware execution is separate
    }

    /**
     * Registers a global middleware for the request-response pipeline.
     * @param {Function} middleware - Global middleware function (req, res, next).
     */
    useGlobal(middleware) {
        if (typeof middleware !== "function") {
            throw new Error("Global middleware must be a function.");
        }
        this.globalMiddlewares.push(middleware);
        this.logger.info(`Global middleware registered: ${middleware.name || "anonymous"}`);
    }

    /**
     * Registers route-specific middleware.
     * @param {string} path - The route path.
     * @param {...Function} middlewares - Middleware functions for the route.
     */
    useRoute(path, ...middlewares) {
        if (!path || typeof path !== "string") {
            throw new Error("Route path must be a non-empty string.");
        }
        middlewares.forEach((middleware) => {
            if (typeof middleware !== "function") {
                throw new Error("Route middleware must be a function.");
            }
        });
        this.routeMiddlewares[path] = this.routeMiddlewares[path] || [];
        this.routeMiddlewares[path].push(...middlewares);
        this.logger.info(`Middleware registered for route [${path}]: ${middlewares.map((m) => m.name || "anonymous").join(", ")}`);
    }

    /**
     * Registers an error recovery middleware.
     * @param {Function} middleware - Error recovery middleware (err, req, res, next).
     */
    useErrorRecovery(middleware) {
        if (typeof middleware !== "function") {
            throw new Error("Error recovery middleware must be a function.");
        }
        this.errorRecoveryMiddlewares.push(middleware);
        this.logger.info(`Error recovery middleware registered: ${middleware.name || "anonymous"}`);
    }

    inspectMiddlewares() {
        return {
            global: this.globalMiddlewares.map((fn, index) => ({ index, name: fn.name || `GlobalMiddleware ${index}` })),
            routes: Object.fromEntries(Object.entries(this.routeMiddlewares).map(([path, fns]) => [path, fns.map((fn, index) => ({ index, name: fn.name || `RouteMiddleware ${index}` }))])),
            errorRecovery: this.errorRecoveryMiddlewares.map((fn, index) => ({ index, name: fn.name || `ErrorRecoveryMiddleware ${index}` })),
        };
    }

    /**
     * Executes a given middleware queue.
     * @param {Array<Function>} middlewares - Array of middleware functions to execute.
     * @param {Object} req - The request object.
     * @param {Object} res - The response object.
     * @param {Function} finalHandler - The callback to execute once the chain is complete or an error occurs (err).
     * @param {Object} [sharedContext={}] - Optional shared context for middlewares.
     */
    async executeMiddlewareQueue(middlewares, req, res, finalHandler, sharedContext = {}) {
        let index = -1;
        const context = { req, res, ...sharedContext }; // Ensure req, res are in context

        const next = async (error) => {
            if (error) {
                this.logger.error(`Middleware chain error: ${error.message}`);
                return finalHandler(error); // Short-circuit on error
            }

            index++;
            if (index < middlewares.length) {
                try {
                    this.logger.info(`Executing middleware: ${middlewares[index].name || `anonymous [${index}]`}`);
                    await middlewares[index](context.req, context.res, next, context); // Pass context if needed
                } catch (err) {
                    this.logger.error(`Caught error in middleware ${middlewares[index - 1]?.name || `anonymous [${index - 1}]`}: ${err.message}`);
                    next(err); // Pass the error to the next middleware or error handler
                }
            } else {
                this.logger.info("Middleware chain completed successfully.");
                finalHandler(); // All middlewares executed
            }
        };
        next(); // Start the middleware execution
    }

    async executeMiddlewareQueueWithTiming(middlewares, req, res, finalHandler, sharedContext = {}) {
        let index = -1;
        const timings = [];
        const context = { req, res, ...sharedContext };

        const next = async (error) => {
            if (error) {
                this.logger.error(`Middleware chain error (with timing): ${error.message}`);
                // Log timings collected up to the point of error
                if (timings.length > 0) {
                    this.logger.info("Middleware timings before error:", timings);
                }
                return finalHandler(error);
            }

            index++;
            if (index < middlewares.length) {
                const middlewareName = middlewares[index].name || `Middleware ${index}`;
                const start = Date.now();
                this.logger.info(`Executing middleware (with timing): ${middlewareName}`);
                try {
                    await middlewares[index](context.req, context.res, next, context);
                    // If await completes without error, record timing and proceed via 'next' being called by the middleware
                    // OR if the middleware was the last one and called next() without error, this path isn't hit.
                    // The recording of successful timing should happen AFTER the await, if next() wasn't called with an error.
                    // This is tricky if middleware calls next(err) vs throws. Assuming throw or next(err).
                } catch (errFromMiddleware) {
                    // Catch errors thrown synchronously or rejected promises from middleware
                    const end = Date.now();
                    timings.push({ middleware: middlewareName, duration: end - start, error: true, errorMessage: errFromMiddleware.message });
                    this.logger.warn(`Error in timed middleware '${middlewareName}'. Duration before error: ${end - start}ms`);
                    next(errFromMiddleware); // Critical: propagate the error through the 'next' callback
                }
            } else {
                // All middlewares in the queue executed (or 'next' was called without error after the last one)
                this.logger.info("Middleware chain completed successfully (with timing).");
                this.logger.info("Middleware timings:", timings);
                finalHandler();
            }
        };

        // This needs careful thought: when is timing recorded for a successful middleware?
        // The 'next' function is passed. The middleware calls next() or next(err).
        // We need to wrap the call to record timing accurately.

        // Revised approach for executeMiddlewareQueueWithTiming:
        // We'll create a new 'nextWithTiming' for each step.
        const executeWithTimingAtIndex = async (idx) => {
            if (idx >= middlewares.length) {
                this.logger.info("Middleware chain completed successfully (with timing).");
                this.logger.info("Middleware timings:", timings);
                return finalHandler();
            }

            const middlewareName = middlewares[idx].name || `Middleware ${idx}`;
            const start = Date.now();
            this.logger.info(`Executing middleware (with timing): ${middlewareName}`);

            try {
                await middlewares[idx](
                    context.req,
                    context.res,
                    async (err) => {
                        // This is the 'next' passed to the current middleware
                        const end = Date.now();
                        timings.push({
                            middleware: middlewareName,
                            duration: end - start,
                            error: !!err,
                            errorMessage: err ? err.message : undefined,
                        });
                        if (err) {
                            this.logger.error(`Middleware chain error (with timing) from '${middlewareName}': ${err.message}`);
                            if (timings.length > 0) this.logger.info("Middleware timings at error:", timings);
                            return finalHandler(err);
                        }
                        await executeWithTimingAtIndex(idx + 1); // Proceed to next middleware
                    },
                    context
                );
            } catch (errFromMiddleware) {
                // Error thrown by the middleware itself, not passed to its 'next'
                const end = Date.now();
                timings.push({
                    middleware: middlewareName,
                    duration: end - start,
                    error: true,
                    errorMessage: errFromMiddleware.message,
                });
                this.logger.error(`Middleware '${middlewareName}' threw an unhandled error: ${errFromMiddleware.message}`);
                if (timings.length > 0) this.logger.info("Middleware timings at error:", timings);
                return finalHandler(errFromMiddleware);
            }
        };
        executeWithTimingAtIndex(0); // Start execution
    }

    async executeErrorRecovery(error, req, res, finalHandler, sharedContext = {}) {
        let index = -1;
        const context = { req, res, error, ...sharedContext }; // Add error to context
        this.logger.warn(`Initiating error recovery for: ${error.message}`);

        const nextRecovery = async (currentError) => {
            // currentError could be modified by a recovery middleware
            index++;
            if (index < this.errorRecoveryMiddlewares.length) {
                try {
                    this.logger.info(`Executing error recovery middleware: ${this.errorRecoveryMiddlewares[index].name || `anonymous [${index}]`}`);
                    // Error recovery middleware signature: (err, req, res, next, context)
                    await this.errorRecoveryMiddlewares[index](currentError, context.req, context.res, nextRecovery, context);
                } catch (recoveryStepError) {
                    this.logger.error(`Error within error recovery middleware itself: ${recoveryStepError.message}`);
                    finalHandler(recoveryStepError); // If recovery itself fails catastrophically
                }
            } else {
                this.logger.info("Error recovery chain exhausted.");
                finalHandler(currentError); // All recovery middlewares exhausted, pass original or modified error
            }
        };
        nextRecovery(error); // Start error recovery with the initial error
    }

    /**
     * Handles a request by executing global, route-specific, and then a final route handler.
     * Incorporates error recovery.
     * @param {string} routePath - The path of the current request.
     * @param {Object} req - Request object.
     * @param {Object} res - Response object.
     * @param {Function} routeHandler - The main handler for the route (req, res, context).
     * @param {Object} [sharedContext={}] - Optional shared context.
     */
    async handleRequest(routePath, req, res, routeHandler, sharedContext = {}) {
        const routeSpecificMiddlewares = this.routeMiddlewares[routePath] || [];
        const allMiddlewares = [...this.globalMiddlewares, ...routeSpecificMiddlewares];
        const context = { req, res, routePath, ...sharedContext };

        this.logger.info(`Handling request for route: ${routePath}`);

        const mainProcessingDone = (err) => {
            if (err) {
                this.logger.error(`Error after middleware execution for ${routePath}: ${err.message}. Initiating error recovery.`);
                // If an error occurred in the main middleware chain, run error recovery
                this.executeErrorRecovery(
                    err,
                    req,
                    res,
                    (recoveryErr) => {
                        if (recoveryErr && !res.headersSent) {
                            // If error recovery also fails or results in an error
                            this.logger.error(`Error recovery failed or concluded with error for ${routePath}: ${recoveryErr.message}`);
                            res.statusCode = 500;
                            res.end("Internal Server Error after recovery attempt.");
                        } else if (recoveryErr && res.headersSent) {
                            this.logger.warn(`Error recovery concluded with error for ${routePath} but headers already sent.`);
                        }
                        // If recovery was successful and handled the response, recoveryErr might be null or undefined.
                    },
                    context
                );
            } else if (!res.headersSent) {
                // If middleware chain completed without error, execute the route handler
                this.logger.info(`Executing route handler for ${routePath}`);
                try {
                    routeHandler(req, res, context);
                } catch (handlerError) {
                    this.logger.error(`Error in route handler for ${routePath}: ${handlerError.message}. Initiating error recovery.`);
                    this.executeErrorRecovery(
                        handlerError,
                        req,
                        res,
                        (recoveryErr) => {
                            if (recoveryErr && !res.headersSent) {
                                this.logger.error(`Error recovery failed for route handler error on ${routePath}: ${recoveryErr.message}`);
                                res.statusCode = 500;
                                res.end("Internal Server Error in route handler.");
                            }
                        },
                        context
                    );
                }
            } else {
                this.logger.info(`Response for ${routePath} already sent by middleware.`);
            }
        };

        // Choose which execution queue to use, e.g., with or without timing
        // For simplicity, using the one without explicit timing log here.
        this.executeMiddlewareQueue(allMiddlewares, req, res, mainProcessingDone, context);
        // If you want retry logic around the main middleware execution (not individual HTTP retries):
        // this.executeMiddlewareQueueWithRetry(allMiddlewares, req, res, mainProcessingDone, context);
    }

    // executeMiddlewareQueueWithRetry could be a method here too, if retrying the whole middleware chain is desired.
    // The one from Transformer was more complex, involving this.log and this.executeErrorRecovery directly.
    // Let's adapt it slightly for MiddlewareManager
    async executeMiddlewareQueueWithRetry(middlewares, req, res, finalHandler, sharedContext = {}, retryCount = 0) {
        let index = -1;
        const context = { req, res, ...sharedContext };

        const next = async (error) => {
            if (error) {
                if (retryCount < this.maxRetries) {
                    this.logger.warn(`Retrying middleware execution... (Attempt ${retryCount + 1}/${this.maxRetries}) for route ${context.routePath} due to: ${error.message}`);
                    // Retry with the same set of middlewares and original finalHandler
                    this.executeMiddlewareQueueWithRetry(middlewares, req, res, finalHandler, sharedContext, retryCount + 1);
                } else {
                    this.logger.error(`Max retries reached for middleware execution on route ${context.routePath}. Error: ${error.message}.`);
                    // Instead of calling this.executeErrorRecovery directly, pass error to finalHandler,
                    // which for handleRequest, will trigger executeErrorRecovery.
                    finalHandler(error);
                }
                return; // Important to return after handling the error path
            }

            index++;
            if (index < middlewares.length) {
                try {
                    await middlewares[index](context.req, context.res, next, context);
                } catch (err) {
                    next(err);
                }
            } else {
                finalHandler(); // All middlewares finished successfully
            }
        };
        next();
    }
}

module.exports = MiddlewareManager;
