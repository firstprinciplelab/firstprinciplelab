import type { ConfigPatchEnvelope } from './core.js';

export interface PatchKeyDefinition {
  id?: string;
  kid?: string;
  alg?: 'hmac-sha256' | 'hmac' | 'ed25519';
  secret?: string | Uint8Array;
  publicKey?: unknown;
  privateKey?: unknown;
  notBefore?: string | number | Date;
  notAfter?: string | number | Date;
  verifyOnly?: boolean;
  primary?: boolean;
}
export class PatchKeyRing {
  constructor(options?: { primary?: string; keys?: PatchKeyDefinition[]; hmacKey?: string | Uint8Array; publicKey?: unknown; privateKey?: unknown; kid?: string });
  add(definition: PatchKeyDefinition, options?: { primary?: boolean; replace?: boolean }): this;
  remove(id: string): boolean;
  get(id?: string): Readonly<PatchKeyDefinition> | null;
  sign(envelope: ConfigPatchEnvelope, options?: { kid?: string }): Readonly<{ alg: string; kid: string; value: string }>;
  verify(envelope: ConfigPatchEnvelope, options?: { required?: boolean }): { ok: boolean; code?: string; message?: string; alg?: string; kid?: string };
  snapshot(): Record<string, unknown>;
}
export function createPatchEnvelope(input?: Partial<ConfigPatchEnvelope> & { ttlMs?: number }): ConfigPatchEnvelope;
export class MemoryNonceStore { constructor(options?: Record<string, unknown>); claim(nonce: string, ttlMs: number): Promise<boolean>; close(): Promise<void>; }
export class RedisNonceStore { constructor(client: unknown, options?: Record<string, unknown>); claim(nonce: string, ttlMs: number): Promise<boolean>; }
export class RedactionPolicy { constructor(options?: Record<string, unknown>); redact<T>(value: T): T; isSensitive(path: string): boolean; }
export class SecretRegistry { constructor(options?: Record<string, unknown>); register(name: string, provider: unknown, options?: Record<string, unknown>): this; resolve(ref: unknown, context?: Record<string, unknown>): Promise<unknown>; }
export class RemoteSourcePolicy { constructor(options?: Record<string, unknown>); assert(url: string | URL): URL; }
