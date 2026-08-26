export interface CompatibilityChange { path?: string; kind?: string; expected?: unknown; actual?: unknown; [key: string]: unknown }
export interface CompatibilityReport { ok: boolean; changes?: CompatibilityChange[]; summary?: Record<string, number>; [key: string]: unknown }

export class BehavioralContractManifest {
  constructor(options: { api: Record<string, unknown>; corpus?: unknown[]; version?: number });
  capture(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  captureCase(fixture: Record<string, unknown>, profile: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  compare(current: Record<string, unknown>, expected: Record<string, unknown>): CompatibilityReport;
  write(file: string, manifest: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class DifferentialValidationRunner {
  constructor(options: { manager: unknown; universal: unknown; corpus?: unknown[] });
  run(options?: Record<string, unknown>): Promise<CompatibilityReport>;
}
export class ValidatorCompatibilityLab {
  constructor(options?: Record<string, unknown>);
  publicSurface(options?: Record<string, unknown>): CompatibilityReport;
  capture(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  compareBaseline(options?: Record<string, unknown>): Promise<CompatibilityReport>;
  parity(options?: Record<string, unknown>): Promise<CompatibilityReport>;
  shadow(schema: unknown, data: unknown, context?: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
}
export class CompatibilityProbe {
  constructor(options?: Record<string, unknown>);
  run(options?: Record<string, unknown>): CompatibilityReport;
}
export const compatibilityManifest: Record<string, unknown>;
export function capturePublicApi(api: unknown): Record<string, unknown>;
export function comparePublicApi(current: unknown, expected?: unknown): CompatibilityReport;
export const defaultCorpus: unknown[];
