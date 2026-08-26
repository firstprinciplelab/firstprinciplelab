import { User } from '#models/User.js';

export class AuthMiddleware {
    async handle(req, res, next) {
        // ------------------------------------------------------------------
        // STRATEGY 1: Check Session (Cookies)
        // Used by Browsers and curl -c
        // ------------------------------------------------------------------
        if (req.session && req.session.user_id) {
            try {
                // Fetch full user from DB to ensure they still exist
                // The 'find' method assumes your Model has a static find(id)
                const user = await User.find(req.session.user_id);
                
                if (user) {
                    req.user = user; // Attach full user model to request
                    return next();   // Proceed to controller
                }
            } catch (err) {
                console.error('[AuthMiddleware] Session user lookup failed:', err);
                // If DB fails, we fall through to try JWT or fail
            }
        }

        // ------------------------------------------------------------------
        // STRATEGY 2: Check JWT (Bearer Token)
        // Used by API Clients (Postman, Mobile Apps, curl -H)
        // ------------------------------------------------------------------
        const authHeader = req.headers['authorization'] || req.headers['Authorization'];

        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.split(' ')[1];
            try {
                // Resolve JWT service from the container
                const jwt = req.app.resolve('jwt.signer');
                
                // Verify returns payload (e.g. { sub: '...', name: '...' })
                const payload = await jwt.verify(token);
                
                if (payload) {
                    // Attach payload to req.user. 
                    req.user = { id: payload.sub, ...payload };
                    return next(); // Proceed to controller
                }
            } catch (err) {
                // Token invalid or expired; fall through to 401
            }
        }

        // ------------------------------------------------------------------
        // FAILED: No valid session or token found
        // ------------------------------------------------------------------
        return res.status(401).json({ 
            error: 'Unauthorized', 
            message: 'Please login via session or provide a valid Bearer token.' 
        });
    }
}


