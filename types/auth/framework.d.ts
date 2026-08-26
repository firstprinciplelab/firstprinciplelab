import type {
  AuthManager,
  AuthRequestContext,
  AuthSnapshot,
} from './context.js';

export interface AuthenticatedRequest<User = unknown> {
  authContext: AuthRequestContext<User> | null;
  authManager: AuthManager<User> | null;
  auth: any;
  user: User | null;
  guard: string | null;
  authUser(guard?: string | null): Promise<User | null>;
  authId(guard?: string | null): Promise<string | number | null>;
  authCheck(guard?: string | null): Promise<boolean>;
  guest(guard?: string | null): Promise<boolean>;
  authHasUser(guard?: string | null): boolean;
  viaRemember(guard?: string | null): Promise<boolean>;
  can(ability: string, ...args: unknown[]): Promise<boolean>;
  cannot(ability: string, ...args: unknown[]): Promise<boolean>;
  authorize(ability: string, ...args: unknown[]): Promise<unknown>;
  authSnapshot(options?: Record<string, unknown>): Promise<AuthSnapshot<User> | null>;
}

export interface AuthenticatedApplication<User = unknown> {
  readonly auth: AuthManager<User> & ((guard?: string | null, context?: any) => any);
  readonly gate: any;
  authManager(): AuthManager<User>;
  authContext(context?: any): AuthRequestContext<User>;
  authGuard(guard?: string | null, context?: any): any;
  authUser(context?: any, guard?: string | null): Promise<User | null>;
  user(guard?: string | null, context?: any): Promise<User | null>;
  authId(context?: any, guard?: string | null): Promise<string | number | null>;
  authCheck(context?: any, guard?: string | null): Promise<boolean>;
  guest(context?: any, guard?: string | null): Promise<boolean>;
  authHasUser(context?: any, guard?: string | null): boolean;
  authViaRemember(context?: any, guard?: string | null): Promise<boolean>;
  authSnapshot(options?: Record<string, unknown>, context?: any): Promise<AuthSnapshot<User>>;
  authValidate(credentials?: Record<string, unknown>, context?: any, guard?: string | null): Promise<boolean>;
  authAttempt(credentials?: Record<string, unknown>, options?: Record<string, unknown>, context?: any): Promise<User>;
  authAttemptWhen(credentials?: Record<string, unknown>, condition?: ((user: User, context: any) => boolean | Promise<boolean>) | null, options?: Record<string, unknown>, context?: any): Promise<boolean>;
  authOnce(credentials?: Record<string, unknown>, context?: any, guard?: string | null): Promise<boolean>;
  authOnceUsingId(id: string | number, context?: any, guard?: string | null): Promise<User | null>;
  authSetUser(user: User | null, context?: any, guard?: string | null): Promise<AuthManager<User>>;
  authLogin(user: User, options?: Record<string, unknown>, context?: any): Promise<any>;
  authLoginUsingId(id: string | number, remember?: boolean, context?: any, guard?: string | null): Promise<User | false>;
  authLogout(context?: any, guard?: string | null): Promise<AuthManager<User>>;
  authLogoutCurrentDevice(context?: any, guard?: string | null): Promise<AuthManager<User>>;
  authLogoutOtherDevices(context?: any, guard?: string | null): Promise<boolean>;
  can(ability: string, subject?: unknown, ...args: unknown[]): Promise<boolean>;
  cannot(ability: string, subject?: unknown, ...args: unknown[]): Promise<boolean>;
  authorize(ability: string, subject?: unknown, ...args: unknown[]): Promise<unknown>;
  actingAs<T>(user: User | null, callback: (user: User | null, context: AuthRequestContext<User>) => T | Promise<T>, context?: any, guard?: string | null): Promise<T>;
}

export interface AuthViewState<User = Record<string, unknown>> {
  user: User | null;
  id: string | number | null;
  check: boolean;
  guest: boolean;
  guard: string;
  viaRemember: boolean;
  remembered: boolean;
  verified: boolean;
  unverified: boolean;
  resolved: boolean;
  contextId: string | null;
  tenantId: string | null;
  teamId: string | null;
  context: AuthRequestContext | null;
  userFor(guard?: string | null): Promise<User | null>;
  idFor(guard?: string | null): Promise<string | number | null>;
  checkFor(guard?: string | null): Promise<boolean>;
  guestFor(guard?: string | null): Promise<boolean>;
  rememberedFor(guard?: string | null): Promise<boolean>;
  verifiedFor(guard?: string | null): Promise<boolean>;
  can(ability: string, subject?: unknown, extra?: Record<string, unknown>): Promise<boolean>;
  cannot(ability: string, subject?: unknown, extra?: Record<string, unknown>): Promise<boolean>;
  role(role: string | string[], extra?: Record<string, unknown>): Promise<boolean>;
  hasRole(role: string | string[], extra?: Record<string, unknown>): Promise<boolean>;
  admin(extra?: Record<string, unknown>): Promise<boolean>;
  staff(extra?: Record<string, unknown>): Promise<boolean>;
  superAdmin(extra?: Record<string, unknown>): Promise<boolean>;
}
