'use strict';

export { AuthManager, createAuth, authId, safeUser, normalizeAuthContext } from './src/auth-manager.js';
export { AuthCrypto } from './src/crypto.js';
export { Gate, AuthorizationResponse } from './src/gate.js';
export { AuthServiceProvider, AuthDoctorCommand } from './src/AuthServiceProvider.js';
export { Auth, default as AuthFacade } from './src/facades/Auth.js';
export { default } from './src/facades/Auth.js';
export { AuthMetrics } from './src/metrics.js';
export { AuthAudit } from './src/audit.js';
export { RateLimiter, MemoryRateLimitStore, RedisRateLimitStore, CacheRateLimitStore } from './src/limiter.js';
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
  AuthContextException,
  AuthContextClosedException,
  AuthResolutionTimeoutException,
  AuthGuardLimitException,
} from './src/errors.js';

export { Guard } from './src/guards/guard.js';
export { SessionGuard } from './src/guards/session-guard.js';
export { TokenGuard } from './src/guards/token-guard.js';
export { JwtGuard } from './src/guards/jwt-guard.js';

export {
  AUTH_REQUEST_CONTEXT,
  AuthRequestContext,
  isAuthRequestContext,
} from './src/context/index.js';

export {
  AUTH_COMPATIBILITY_PROFILES,
  resolveAuthCompatibilityProfile,
} from './src/compatibility/AuthCompatibilityProfile.js';

export { UserProvider } from './src/providers/user-provider.js';
export { MemoryUserProvider } from './src/providers/memory-provider.js';
export { MongoUserProvider } from './src/providers/mongo-provider.js';

export {
  createAuthContextMiddleware,
  isAuthContextMiddleware,
  createAuthMiddleware,
  createAnyGuardMiddleware,
  createAllGuardsMiddleware,
  createGuestMiddleware,
  createCanMiddleware,
  createAbilitiesMiddleware,
  createMfaMiddleware,
  createAssuranceMiddleware,
  createVerifiedMiddleware,
  createPasswordConfirmedMiddleware,
  createAccountActiveMiddleware,
  createTokenTypeMiddleware,
  createTenantMiddleware,
  createRiskMiddleware,
  handleAuthError,
  AUTH_SAFE_METHODS,
} from './src/middleware/authenticate.js';



// RawNode Identity Platform — additive enterprise surface.
export * from './src/identity/index.js';
export { AuthConfiguration } from './src/configuration/AuthConfiguration.js';
export {
  AuthIndexCommand,
  AuthMetricsCommand,
} from './src/AuthServiceProvider.js';

// RawNode Identity operational tooling (additive).
export * from './src/console/index.js';
export * from './src/studio/index.js';
