export * from './context.js';
export * from './framework.js';

import type { AuthManager as AuthManagerContract, AuthRequestContext } from './context.js';

export class AuthError extends Error { code: string; status: number; }
export class AuthenticationException extends AuthError {}
export class InvalidCredentialsException extends AuthError {}
export class TooManyAttemptsException extends AuthError {}
export class AuthorizationException extends AuthError {}
export class MfaRequiredException extends AuthError {}
export class AuthConfigurationException extends AuthError {}
export class AuthContextException extends AuthError {}
export class AuthContextClosedException extends AuthContextException {}
export class AuthResolutionTimeoutException extends AuthContextException {}
export class AuthGuardLimitException extends AuthContextException {}

export class AuthManager<User = unknown> {
  constructor(config?: Record<string, unknown>, dependencies?: Record<string, unknown>);
}
export interface AuthManager<User = unknown> extends AuthManagerContract<User> {}

export function createAuth<User = unknown>(config?: Record<string, unknown>, dependencies?: Record<string, unknown>): AuthManager<User>;
export function authId(user: unknown): string | number | null;
export function safeUser(user: unknown, options?: Record<string, unknown>): Record<string, unknown> | null;
export function normalizeAuthContext(context?: any): Record<string, unknown>;

export function createAuthContextMiddleware(auth: AuthManager, options?: Record<string, unknown>): (req: any, res: any, next: (error?: unknown) => unknown) => Promise<unknown>;
export function createAuthMiddleware(auth: AuthManager, guards?: string | string[] | null, options?: Record<string, unknown>): Function;
export function createGuestMiddleware(auth: AuthManager, guards?: string | string[] | null, options?: Record<string, unknown>): Function;
export function createCanMiddleware(auth: AuthManager, ability: string, ...args: unknown[]): Function;
export function createAbilitiesMiddleware(abilities?: string | string[]): Function;
export function createMfaMiddleware(auth: AuthManager, options?: Record<string, unknown>): Function;

export const AUTH_COMPATIBILITY_PROFILES: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
export function resolveAuthCompatibilityProfile(profile?: string | Record<string, unknown>, overrides?: Record<string, unknown>): Readonly<Record<string, unknown>>;

export const Auth: any;
export const AuthFacade: any;
export class AuthServiceProvider { constructor(app: any); register(): unknown; boot(): Promise<unknown>; }
export class AuthDoctorCommand { constructor(app: any); handle(): Promise<number>; }

export type { AuthRequestContext };
