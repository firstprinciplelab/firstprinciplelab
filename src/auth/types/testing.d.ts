import type { AuthManager, AuthRequestContext } from './index.js';
export class MemoryAuthSession { constructor(values?: Record<string, unknown>); readonly regenerations: number; readonly destroyed: boolean; get(key: string, fallback?: unknown): Promise<unknown>; set(key: string, value: unknown): Promise<unknown>; remove(key: string): Promise<boolean>; delete(key: string): Promise<boolean>; regenerate(): Promise<this>; destroy(): Promise<boolean>; flash(key: string, fallback?: unknown): unknown; snapshot(): Readonly<Record<string, unknown>>; }
export function createAuthTestRequest(options?: Record<string, unknown>): Record<string, any>;
export function createAuthTestContext(auth: AuthManager, options?: Record<string, unknown>): AuthRequestContext;
export function actingAs<T = AuthRequestContext>(auth: AuthManager, user: unknown, callback?: Function, options?: Record<string, unknown>): Promise<T>;
export function assertAuthenticated(subject: unknown, guard?: string | null): Promise<AuthRequestContext>;
export function assertGuest(subject: unknown, guard?: string | null): Promise<AuthRequestContext>;
export function assertAuthenticatedAs(subject: unknown, expected: unknown, guard?: string | null): Promise<unknown>;
export class FakeClock { constructor(value?: number | Date); current: number; now(): number; date(): Date; set(value: number | Date): number; advance(milliseconds: number): number; run<T>(callback: (clock: FakeClock) => T | Promise<T>): Promise<T>; }
export class FakeAuditSink { records: any[]; fail: boolean; write(record: unknown): Promise<boolean>; record(record: unknown): Promise<boolean>; clear(): void; find(event: string): any[]; snapshot(): Readonly<Record<string, unknown>>; close(): Promise<Readonly<Record<string, unknown>>>; }
export class FakeRiskEngine { constructor(decision?: Record<string, unknown>); setDecision(decision: Record<string, unknown>): this; assess(context?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>; evaluate(context?: Record<string, unknown>): Promise<Readonly<Record<string, unknown>>>; snapshot(): Readonly<Record<string, unknown>>; }
export class FakeJwtRuntime { constructor(options?: Record<string, unknown>); add(token: string, payload: unknown): this; verify(token: string): Promise<Record<string, unknown>>; sign(payload: unknown): Promise<string>; authenticate(options?: Record<string, unknown>): Function; close(): Promise<void>; }
export class FakeMfaFactor { constructor(type?: string, result?: Record<string, unknown>); enroll(user: unknown, context?: Record<string, unknown>): Promise<Record<string, unknown>>; verify(user: unknown, credential: unknown, context?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class FakeSessionRegistry { records: Map<string, any>; register(session: unknown, principal: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>; touch(session: unknown, principal: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>; revoke(id: unknown, options?: Record<string, unknown>): Promise<boolean>; revokeForUser(user: unknown, options?: Record<string, unknown>): Promise<number>; listForUser(user: unknown): Promise<readonly unknown[]>; snapshot(): Readonly<Record<string, unknown>>; close(): Promise<void>; }
export class FakeDeviceRegistry { records: Map<string, any>; register(user: unknown, input?: Record<string, unknown>): Promise<Record<string, unknown>>; find(id: unknown): Promise<Record<string, unknown> | null>; trust(id: unknown): Promise<Record<string, unknown> | null>; revoke(id: unknown): Promise<boolean>; listForUser(user: unknown): Promise<readonly unknown[]>; snapshot(): Readonly<Record<string, unknown>>; }
export class FakeTenantResolver { constructor(values?: Record<string, unknown>); set(key: string, tenantId: unknown): this; resolve(context?: Record<string, unknown>): Promise<unknown>; }
export class FakeDistributedRevocationTransport { onMessage(listener: Function): Function; publish(message: unknown): Promise<boolean>; snapshot(): Readonly<Record<string, unknown>>; close(): Promise<void>; }
export function assertAuthenticatedVia(subject: unknown, expectedGuard: string): Promise<unknown>;
export function assertPrincipalHasAssurance(subject: unknown, minimum: number | string | Record<string, unknown>, guard?: string | null): Promise<unknown>;
export function assertTokenCan(tokenOrPrincipal: unknown, ability: string): unknown;
export function assertSessionRevoked(registry: unknown, sessionId: unknown): unknown;
export function assertMfaChallenged(result: unknown): unknown;
export function assertAuditRecorded(audit: unknown, event: string): unknown;
export function assertAuthorizationDeniedBecause(response: unknown, reason: string): unknown;
export function assertNoCredentialLeak(value: unknown): unknown;
