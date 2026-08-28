export class FakeRedisServer { constructor(options?: Record<string, unknown>); listen(...args: any[]): Promise<this>; close(): Promise<void>; address(): Record<string, any>; [key: string]: any; }
export class FaultInjector { constructor(options?: Record<string, unknown>); [key: string]: any; }
export function encodePush(values: readonly unknown[]): Uint8Array;
export function encodeArray(values: readonly unknown[]): Uint8Array;
