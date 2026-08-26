// src/support/MiddlewareCompiler.js

export class MiddlewareCompiler {
  constructor(container) {
    this.container = container;
  }

  compile(middlewareStack, destination) {
    // If no middleware, just return the destination (Controller)
    if (!middlewareStack || middlewareStack.length === 0) {
      return destination;
    }

    // Return a function that executes the stack
    return async (req, res) => {
      
      const dispatch = async (index) => {
        // If we reached the end of the middleware stack, run the Controller
        if (index === middlewareStack.length) {
          return destination(req, res);
        }

        const mw = middlewareStack[index];
        let instance;

        // Resolve middleware instance (if string alias or class)
        if (typeof mw === 'string') {
          // Note: In your new Router, this resolution happens earlier, 
          // but we keep this safely here just in case.
          instance = this.container.resolve(mw) || this.container.resolve('middleware.' + mw);
        } else if (mw.handle) {
            instance = mw; // It's already an instance
        } else {
            // It might be a class constructor or a function
            instance = mw; 
        }

        // Define the 'next' function for this middleware
        const next = async () => {
          return dispatch(index + 1);
        };

        // EXECUTE MIDDLEWARE
        try {
            // 👇 THE FIX: Ensure arguments are (req, res, next)
            // PREVIOUSLY: instance.handle(req, next, res) or similar
            
            if (instance.handle) {
                // It's a Class Middleware
                return await instance.handle(req, res, next);
            } else if (typeof instance === 'function') {
                // It's a Functional Middleware
                return await instance(req, res, next);
            } else {
                // Fallback for class constructors passed directly
                const resolved = new instance();
                return await resolved.handle(req, res, next);
            }

        } catch (err) {
            console.error('[Middleware Error]', err);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Internal Server Error' });
            }
        }
      };

      // Start the chain
      return dispatch(0);
    };
  }
}