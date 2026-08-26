'use strict';

export { AuthManager, createAuth, authId, safeUser } from './src/auth-manager.js';
export { AuthCrypto } from './src/crypto.js';
export { Gate, AuthorizationResponse } from './src/gate.js';
export { AuthServiceProvider, AuthDoctorCommand } from './src/AuthServiceProvider.js';
export { AuthMetrics } from './src/metrics.js';
export { AuthAudit } from './src/audit.js';
export { RateLimiter, MemoryRateLimitStore } from './src/limiter.js';
export { TwoFactor } from './src/two-factor.js';
export { MfaManager, MemoryMfaStore } from './src/mfa-manager.js';
export { TokenRepository } from './src/repositories/token-repository.js';
export { RememberTokenRepository } from './src/repositories/remember-token-repository.js';
export { Authenticatable } from './src/contracts/authenticatable.js';

export {
  AuthError,
  AuthenticationException,
  InvalidCredentialsException,
  TooManyAttemptsException,
  AuthorizationException,
  MfaRequiredException,
  AuthConfigurationException,
} from './src/errors.js';

export { Guard } from './src/guards/guard.js';
export { SessionGuard } from './src/guards/session-guard.js';
export { TokenGuard } from './src/guards/token-guard.js';
export { JwtGuard } from './src/guards/jwt-guard.js';

export { UserProvider } from './src/providers/user-provider.js';
export { MemoryUserProvider } from './src/providers/memory-provider.js';
export { MongoUserProvider } from './src/providers/mongo-provider.js';

export {
  createAuthMiddleware,
  createGuestMiddleware,
  createCanMiddleware,
  createAbilitiesMiddleware,
  createMfaMiddleware,
  handleAuthError,
} from './src/middleware/authenticate.js';
