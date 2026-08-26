import jwt from '#src/jwt/index.js'; // Import our Facade
import { JWTError } from '#src/jwt/utils/errors.js';

/**
 * Extracts and verifies the user from an HTTP Request.
 * * @param {IncomingMessage} req - The Node.js HTTP request object.
 * @param {string|Buffer} secret - The key to verify against.
 * @returns {Promise<Object>} The decoded user payload.
 * @throws {JWTError} If token is missing, invalid, or expired.
 */
export async function getAuthenticatedUser(req, secret) {
  // 1. Check Authorization Header
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    throw new JWTError('Missing Authorization header');
  }

  // 2. Parse "Bearer <token>"
  // We use simple string slicing for performance (faster than split or regex)
  if (!authHeader.startsWith('Bearer ')) {
    throw new JWTError('Invalid Authorization format. Expected "Bearer <token>"');
  }
  
  const token = authHeader.slice(7); // Remove 'Bearer ' (7 chars)

  // 3. Verify & Return
  // This will throw TokenExpiredError or InvalidSignatureError if checks fail
  const user = await jwt.verify(token, secret);
  
  return user;
}


