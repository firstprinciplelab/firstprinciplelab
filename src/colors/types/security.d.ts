export type TerminalSecurityMode = 'compat' | 'safe' | 'strict';

export interface TerminalSecurityOptions {
  mode?: TerminalSecurityMode;
  allowTrustedAnsi?: boolean;
  allowRelativeLinks?: boolean;
  allowedLinkProtocols?: string[];
  maxTextBytes?: number;
  maxUrlBytes?: number;
  blockBidiControls?: boolean;
  [key: string]: unknown;
}

export interface TerminalSequenceReport {
  input: string;
  stripped: string;
  sequences: unknown[];
  dangerous: boolean;
  controls?: unknown[];
  [key: string]: unknown;
}

export class TrustedAnsi {
  constructor(value: unknown, metadata?: Record<string, unknown> | null);
  readonly value: string;
  readonly metadata: Readonly<Record<string, unknown>> | null;
  toString(): string;
}

export function scanTerminalSequences(value: unknown, options?: Record<string, unknown>): TerminalSequenceReport;

export class TerminalSecurityPolicy {
  constructor(options?: TerminalSecurityOptions, metrics?: unknown);
  clone(overrides?: TerminalSecurityOptions): TerminalSecurityPolicy;
  trustedAnsi(value: unknown, metadata?: Record<string, unknown> | null): TrustedAnsi;
  trusted(value: unknown, metadata?: Record<string, unknown> | null): TrustedAnsi;
  isTrustedAnsi(value: unknown): value is TrustedAnsi;
  strip(value: unknown): string;
  stripEscapes(value: unknown, options?: Record<string, unknown>): string;
  sanitize(value: unknown, options?: Record<string, unknown>): string;
  sanitizeText(value: unknown, options?: Record<string, unknown>): string;
  sanitizeUrl(value: unknown, options?: Record<string, unknown>): string | null;
  hyperlink(text: unknown, url: unknown, enabled?: boolean, options?: Record<string, unknown>): string;
  inspect(value: unknown): TerminalSequenceReport;
  explain(value: unknown): TerminalSequenceReport;
  report(value: unknown): TerminalSequenceReport;
}
