
// Colors entry point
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
import EventEmitter from "node:events";
import cores from "./core.js";


// moved import for EventEmitter// moved import for cores/**
//  * Represents a Colors class that extends the Transform class from the stream module.
//  */
class Colors extends EventEmitter  {
    /**
     * Constructs a new instance of the Colors class.
     *
     * @param {...Object} args - Additional objects containing options to be assigned to the Colors class.
     */
    constructor(...args) {
      if(Colors.instance) return Colors.instance
        super();
        Colors.instance = this;
        // Assign additional options to the Colors class
        Object.assign(this, {...cores});
        // Assign additional options to the Colors class
        args.forEach((option) => {
            if (Object.keys(option).length > 0) {
                Object.keys(option).forEach((key) => {
                    if (!this[key] && Object.prototype.toString.call(option) === "[object Object]") Object.assign(this, { [key]: option[key] });
                });
            }
        });

       
        // Set the maximum number of event listeners to infinity
        this.setMaxListeners(Infinity);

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
    }


    /**
     * Creates a new instance of the Colors class.
     *
     * @param {string} color - The color to create.
     * @returns {Object} - The new instance of the Colors class.
     */

}

export default Colors;
