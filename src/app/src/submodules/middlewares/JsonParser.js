export class JsonParser {
  // async handle(req, next, res) {
  //   // FIX: req.method is a function, so we must call req.method()
  //   // OR access req.raw.method directly.
  //   const method = req.method(); 

  //   if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
  //     await this.parseBody(req);
  //   }try {
  //           // FIX: Default to {} if data is empty or invalid
  //           req.body = data ? JSON.parse(data) : {}; 
  //       } catch (e) {
  //           req.body = {}; // Safety net
  //       }
  //   return next();
  // }
  async handleOLdd(req, res, next) {
        const contentType = req.headers['content-type'] || '';

        // 1. Skip if not JSON
        if (!contentType.includes('application/json')) {
             req.body = {}; 
             return next();
        }

        // 2. Read Stream using Events (Robust Method)
        await new Promise((resolve, reject) => {
            const buffers = [];

            req.on('data', (chunk) => {
                buffers.push(chunk);
            });

            req.on('end', () => {
                try {
                    const data = Buffer.concat(buffers).toString();
                    req.body = data ? JSON.parse(data) : {};
                } catch (e) {
                    req.body = {}; // Fail safe
                    console.error('[JsonParser] Invalid JSON:', e.message);
                }
                resolve();
            });

            req.on('error', (err) => {
                console.error('[JsonParser] Request Error:', err);
                reject(err);
            });
        });

        // 3. Proceed to next middleware
        await next();
    }
  async handleOLD(req, res, next) {
        const contentType = req.headers['content-type'] || '';

        // FIX: Use .includes() instead of strict === to allow 'application/json; charset=utf-8'
        if (!contentType.includes('application/json')) {
             req.body = {}; 
             return next();
        }

        const buffers = [];
        for await (const chunk of req) {
            buffers.push(chunk);
        }
        
        const data = Buffer.concat(buffers).toString();
        
        try {
            req.body = data ? JSON.parse(data) : {};
        } catch (e) {
            req.body = {};
            console.error('[JsonParser] Invalid JSON:', e.message);
        }

        await next();
    }


    async handleasdfdsaf(req, res, next) {
      // 👇 ADD THIS LOG
        console.log('DEBUG: req type:', req.constructor.name, '| keys:', Object.keys(req));
        // 1. Safety check: If body already exists, skip
        if (req.body) {
            return next();
        }

        const contentType = req.headers['content-type'] || '';
        
        // 2. Skip if not JSON
        if (!contentType.includes('application/json')) {
             req.body = {}; 
             return next();
        }

        try {
            // CASE A: Web Standard Request (has .json() method)
            if (typeof req.json === 'function') {
                req.body = await req.json();
            } 
            // CASE B: Node.js Native Stream (has .on() method)
            else if (typeof req.on === 'function') {
                await this._parseNodeStream(req);
            }
            // CASE C: Fallback / Unknown
            else {
                // Try to read 'body' if it's already a plain object or string
                req.body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
            }
        } catch (e) {
            console.error('[JsonParser] Parsing Error:', e.message);
            req.body = {}; // Fail safe to empty object
        }

        await next();
    }

    // Helper for Node.js Streams
    _parseNodeStreamadfsdafas(req) {
        return new Promise((resolve, reject) => {
            const buffers = [];

            req.on('data', (chunk) => buffers.push(chunk));
            
            req.on('end', () => {
                try {
                    const data = Buffer.concat(buffers).toString();
                    req.body = data ? JSON.parse(data) : {};
                    resolve();
                } catch (e) {
                    reject(e);
                }
            });

            req.on('error', (err) => reject(err));
        });
    }


    async handle(req, res, next) {
        // 1. Safety: Detect if 'next' was passed as the 2nd argument (Koa-style signature)
        // Some custom routers pass (req, next) or (req, res, next).
        const nextFn = typeof next === 'function' ? next : (typeof res === 'function' ? res : null);
        const response = typeof res === 'object' ? res : null;

        if (!nextFn) {
            console.error('[JsonParser] Critical: "next" function is missing.');
            return; // Cannot proceed
        }

        // 2. Skip if body is already parsed
        // The Request wrapper might have initialized 'body' as {} or null already.
        if (req.body && Object.keys(req.body).length > 0) {
            return nextFn();
        }

        // 3. Identify the Actual Stream
        // If 'req' is a wrapper, the real Node.js stream is in 'req.raw'
        const stream = req.raw || req;

        const contentType = req.headers['content-type'] || '';
        
        // 4. Skip if not JSON
        if (!contentType.includes('application/json')) {
             req.body = req.body || {}; 
             return nextFn();
        }

        // 5. Parse
        try {
            const bodyData = await this._readStream(stream);
            req.body = bodyData ? JSON.parse(bodyData) : {};
        } catch (e) {
            console.error('[JsonParser] Parse Error:', e.message);
            req.body = {};
        }

        await nextFn();
    }

    _readStream(stream) {
        return new Promise((resolve, reject) => {
            if (typeof stream.on !== 'function') {
                // If it's not a stream, resolve immediately (maybe it's already a buffer/string)
                return resolve(null);
            }

            const chunks = [];
            stream.on('data', (chunk) => chunks.push(chunk));
            stream.on('end', () => resolve(Buffer.concat(chunks).toString()));
            stream.on('error', (err) => reject(err));
        });
    }

  parseBody(req) {
    return new Promise((resolve) => {
      let body = '';
      req.raw.on('data', chunk => body += chunk);
      req.raw.on('end', () => {
        try {
          // Only parse if we have content
          if (body) req.body = JSON.parse(body);
        } catch (e) {
          req.body = {};
        }
        resolve();
      });
    });
  }
}