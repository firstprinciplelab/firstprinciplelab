import { Jwt } from '../../support/Jwt.js';

export class JwtMiddleware {
    async handle(req, res, next) {
        // 1. Get the Authorization Header
        // Handle both 'authorization' (Node lowercases headers) and standard casing
        const authHeader = req.headers['authorization'] || req.headers['Authorization'];

        if (!authHeader) {
            return res.status(401).json({ error: 'Unauthorized: Missing token' });
        }

        // 2. Extract the Token (Format: "Bearer <token>")
        const parts = authHeader.split(' ');
        if (parts.length !== 2 || parts[0] !== 'Bearer') {
            return res.status(401).json({ error: 'Unauthorized: Invalid token format' });
        }
        
        const token = parts[1];

        try {
            // 3. Verify Token
            // We resolve the JWT service from the app container
            // (Assuming your JwtServiceProvider provides 'jwt.verifier' or similar)
            // If you only have 'jwt.signer', check if it has a verify method.
            const jwt = req.app.resolve('jwt.signer'); 
            
            // This should return the payload (e.g. { sub: 'userId', name: 'Ericson' })
            const payload = await jwt.verify(token);

            // 4. Attach User to Request
            // We store it in req.auth or req.user so controllers can access it
            req.user = {
                id: payload.sub,
                name: payload.name,
                email: payload.email
            };

            // 5. Pass to next middleware/controller
            return next();

        } catch (err) {
            console.error('[AuthMiddleware] Verification Failed:', err.message);
            return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
        }
    }
}


