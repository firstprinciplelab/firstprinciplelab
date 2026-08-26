export interface RateLimitResult { allowed: boolean; remaining: number; resetAt: number; limit?: number; }
export declare class HandshakeAuthenticator { constructor(options?: Record<string, unknown>); authenticate(socket: any, context?: any): Promise<any>; middleware(): Function; }
export declare class Authorizer { constructor(options?: Record<string, unknown>); allows(action: string, resource: unknown, context?: any): Promise<boolean>; authorize(action: string, resource: unknown, context?: any): Promise<void>; }
export declare class RoomPolicy extends Authorizer { join(socket: any, room: string, context?: any): Promise<void>; leave(socket: any, room: string, context?: any): Promise<void>; broadcast(socket: any, room: string, event: string, context?: any): Promise<void>; }
export declare class RateLimiter { constructor(options?: Record<string, unknown>); consume(key: string, cost?: number, now?: number): RateLimitResult; clear(): void; snapshot(): Record<string, unknown>; }
export declare class TlsPolicy { constructor(options?: Record<string, unknown>); apply(options?: Record<string, unknown>): Record<string, unknown>; inspectCertificate(cert: unknown): Record<string, unknown> | null; validate(options?: Record<string, unknown>, context?: Record<string, unknown>): any; }
export declare function redactSensitive(value: unknown, options?: Record<string, unknown>): unknown;
export declare class SensitiveDataRedactor { redact(value: unknown): unknown; payload(value: unknown): unknown; }
