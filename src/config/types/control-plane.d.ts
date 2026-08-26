export interface RolloutResult { ok: boolean; [key: string]: unknown }
export class RolloutCoordinator {
  constructor(options?: Record<string, unknown>);
  propose(envelope: object, options?: Record<string, unknown>): Promise<RolloutResult>;
  close(): Promise<void>;
}
export class DistributedConfigCoordinator {
  constructor(config: unknown, transport: unknown, options?: Record<string, unknown>);
  start(): Promise<this>;
  propose(envelope: object, options?: Record<string, unknown>): Promise<RolloutResult>;
  close(): Promise<void>;
}
export class MemoryNonceStore {
  constructor(options?: Record<string, unknown>);
  claim(nonce: string, ttlMs?: number): Promise<boolean>;
  close(): Promise<void>;
}
export class RedisNonceStore {
  constructor(client: unknown, options?: Record<string, unknown>);
  claim(nonce: string, ttlMs?: number): Promise<boolean>;
}
export class PatchKeyRing {
  constructor(options?: Record<string, unknown>);
  sign(envelope: object, options?: Record<string, unknown>): Readonly<{ alg: string; kid: string; value: string }>;
  verify(envelope: object, options?: Record<string, unknown>): { ok: boolean; code?: string; message?: string; kid?: string; alg?: string };
  snapshot(): Record<string, unknown>;
}
export function createPatchEnvelope(input?: Record<string, unknown>): Record<string, unknown>;
