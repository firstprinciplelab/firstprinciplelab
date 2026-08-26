import type { HashManager, HashOptions, PepperEntry } from './index.js';
export class MemoryPepperResolver {
  constructor(entries?: PepperEntry[]);
  resolve(context?: Record<string, unknown>): Promise<PepperEntry | PepperEntry[] | null>;
}
export function createTestHash(options?: HashOptions): HashManager;
export const FIXED_SALT: Uint8Array;
