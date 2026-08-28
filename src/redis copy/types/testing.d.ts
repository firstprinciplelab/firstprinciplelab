export class FakeRedisServer {
  constructor(options?: Record<string, unknown>);
  readonly commands: Array<{ connectionId: number; command: string; args: Uint8Array[]; at: number }>;
  readonly store: Map<string, Uint8Array>;
  onCommand(name: string, handler: (context: Record<string, any>) => unknown | Promise<unknown>): this;
  delayCommand(name: string, milliseconds: number): this;
  listen(port?: number, host?: string): Promise<{ host: string; port: number }>;
  address(): { host: string; port: number };
  close(): Promise<void>;
  broadcastPush(values: unknown[]): void;
}
export class FaultInjector {
  constructor(server: FakeRedisServer);
  resetOn(command: string, options?: Record<string, unknown>): this;
  delay(command: string, milliseconds: number): this;
  error(command: string, message: string): this;
  clear(): this;
}
export function encodeBulk(value: unknown): Uint8Array;
export function encodeSimple(value?: unknown): Uint8Array;
export function encodeInteger(value: number): Uint8Array;
export function encodeError(value: unknown): Uint8Array;
export function encodeArray(values: unknown[]): Uint8Array;
export function encodePush(values: unknown[]): Uint8Array;
