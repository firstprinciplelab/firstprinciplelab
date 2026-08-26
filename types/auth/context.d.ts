export type AuthGuardName = string | null;

export interface AuthUserSnapshot {
  [key: string]: unknown;
  id?: string | number | null;
}

export interface AuthSnapshot<User = AuthUserSnapshot> {
  contextId: string | null;
  requestId: string | null;
  guard: string;
  defaultGuard: string;
  check: boolean;
  guest: boolean;
  id: string | number | null;
  viaRemember: boolean;
  resolved: boolean;
  user: User | null;
  tenantId: string | null;
  teamId: string | null;
  lookups: number;
  profile: string;
}

export interface AuthContextOptions {
  guard?: string | null;
  profile?: string | Record<string, unknown>;
  tenantId?: string | number | null;
  teamId?: string | number | null;
  maxGuards?: number;
  resolutionTimeoutMs?: number;
  force?: boolean;
  create?: boolean;
  silent?: boolean;
}

export class AuthRequestContext<User = unknown> {
  readonly contextId: string;
  readonly manager: AuthManager<User>;
  request: any;
  response: any;
  session: any;
  tenantId: unknown;
  teamId: unknown;
  currentGuard: string;
  defaultGuard: string;
  closed: boolean;

  attach(request?: any, response?: any): this;
  transportContext(extra?: Record<string, unknown>): Record<string, unknown>;
  shouldUse(name: string): this;
  guard(name?: AuthGuardName): any;
  hasCredentials(name?: AuthGuardName): Promise<boolean>;
  user(name?: AuthGuardName, options?: Record<string, unknown>): Promise<User | null>;
  getUser(name?: AuthGuardName, options?: Record<string, unknown>): Promise<User | null>;
  hasUser(name?: AuthGuardName): boolean;
  hydrate(options?: Record<string, unknown>): Promise<Array<{guard: string; user: User | null; deferred: boolean}>>;
  authenticate(guards?: string | string[] | null, options?: Record<string, unknown>): Promise<{user: User | null; guard: any; guardName: string; errors: Error[]}>;
  id(name?: AuthGuardName): Promise<string | number | null>;
  check(name?: AuthGuardName): Promise<boolean>;
  guest(name?: AuthGuardName): Promise<boolean>;
  viaRemember(name?: AuthGuardName): boolean;
  can(ability: string, ...args: unknown[]): Promise<boolean>;
  cannot(ability: string, ...args: unknown[]): Promise<boolean>;
  authorize(ability: string, ...args: unknown[]): Promise<unknown>;
  setGuest(name?: AuthGuardName, options?: Record<string, unknown>): this;
  setUser(user: User | null, name?: AuthGuardName, options?: Record<string, unknown>): Promise<this>;
  forget(name?: AuthGuardName, options?: Record<string, unknown>): this;
  snapshot(options?: Record<string, unknown>): Promise<AuthSnapshot>;
  inspect(): Readonly<Record<string, unknown>>;
  close(reason?: string): this;
}

export interface AuthManager<User = unknown> {
  context(input?: any, options?: AuthContextOptions): AuthRequestContext<User> | null;
  currentContext(input?: any): AuthRequestContext<User> | null;
  guard(name?: AuthGuardName, context?: any): any;
  shouldUse(name: string, context?: any): this;
  user(context?: any, guardName?: AuthGuardName): Promise<User | null>;
  currentUser(context?: any, guardName?: AuthGuardName): Promise<User | null>;
  getUser(context?: any, guardName?: AuthGuardName): Promise<User | null>;
  hasUser(context?: any, guardName?: AuthGuardName): boolean;
  id(context?: any, guardName?: AuthGuardName): Promise<string | number | null>;
  check(context?: any, guardName?: AuthGuardName): Promise<boolean>;
  guest(context?: any, guardName?: AuthGuardName): Promise<boolean>;
  viaRemember(context?: any, guardName?: AuthGuardName): Promise<boolean>;
  can(context: any, ability: string, ...args: unknown[]): Promise<boolean>;
  authorize(context: any, ability: string, ...args: unknown[]): Promise<unknown>;
  snapshot(context?: any, options?: Record<string, unknown>): Promise<AuthSnapshot>;
  validate(context?: any, credentials?: Record<string, unknown>, guardName?: AuthGuardName): Promise<boolean>;
  once(context?: any, credentials?: Record<string, unknown>, guardName?: AuthGuardName): Promise<boolean>;
  attemptWhen(context?: any, credentials?: Record<string, unknown>, condition?: ((user: User, context: any) => boolean | Promise<boolean>) | null, options?: Record<string, unknown>): Promise<boolean>;
  login(context: any, user: User, options?: Record<string, unknown>): Promise<any>;
  logout(context?: any, guard?: AuthGuardName): Promise<this>;
  loginUsingId(id: string | number, context?: any, remember?: boolean, guardName?: AuthGuardName): Promise<User | false>;
  logoutCurrentDevice(context?: any, guardName?: AuthGuardName): Promise<this>;
  logoutOtherDevices(context?: any, guardName?: AuthGuardName): Promise<boolean>;
  setUser(user: User | null, context?: any, guardName?: AuthGuardName): Promise<this>;
  onceUsingId(id: string | number, context?: any, guardName?: AuthGuardName): Promise<User | null>;
  actingAs<T>(user: User | null, callback: (user: User | null, context: AuthRequestContext<User>) => T | Promise<T>, context?: any, guardName?: AuthGuardName): Promise<T>;
}

export function isAuthRequestContext(value: unknown): value is AuthRequestContext;
export const AUTH_REQUEST_CONTEXT: symbol;
