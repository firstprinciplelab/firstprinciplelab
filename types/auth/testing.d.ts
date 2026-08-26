import type { AuthManager, AuthRequestContext } from './context.js';

export class MemoryAuthSession {
  constructor(values?: Record<string, unknown>);
  regenerations: number;
  destroyed: boolean;
  get(key: string, fallback?: unknown): Promise<unknown>;
  set(key: string, value: unknown): Promise<unknown>;
  remove(key: string): Promise<boolean>;
  delete(key: string): Promise<boolean>;
  regenerate(): Promise<this>;
  destroy(): Promise<boolean>;
  flash(key: string, fallback?: unknown): unknown;
  snapshot(): Readonly<Record<string, unknown>>;
}

export function createAuthTestRequest(options?: Record<string, unknown>): any;
export function createAuthTestContext<User = unknown>(auth: AuthManager<User>, options?: Record<string, unknown>): AuthRequestContext<User>;
export function actingAs<T, User = unknown>(auth: AuthManager<User>, user: User | null, callback?: (user: User | null, context: AuthRequestContext<User>) => T | Promise<T>, options?: Record<string, unknown>): Promise<T | AuthRequestContext<User>>;
export function assertAuthenticated(subject: any, guard?: string | null): Promise<AuthRequestContext>;
export function assertGuest(subject: any, guard?: string | null): Promise<AuthRequestContext>;
export function assertAuthenticatedAs(subject: any, expected: unknown, guard?: string | null): Promise<unknown>;
