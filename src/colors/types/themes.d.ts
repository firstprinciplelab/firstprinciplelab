import type { StyleBuilder, StyleInput } from './index.js';

export interface ThemeDefinition {
  [role: string]: StyleInput | string | undefined;
}

export interface ThemeOptions {
  extends?: string;
  mode?: 'dark' | 'light' | string | null;
  version?: string;
  symbols?: Record<string, string>;
  metadata?: Record<string, unknown>;
}

export interface ThemeRecord {
  name: string;
  mode: string | null;
  version: string;
  extends: string | null;
  roles: Readonly<Record<string, StyleInput>>;
  symbols: Readonly<Record<string, string>>;
  metadata: Readonly<Record<string, unknown>>;
}

export interface ThemeListEntry {
  name: string;
  mode: string | null;
  version: string;
  extends: string | null;
  roles: string[];
  active: boolean;
  metadata: Readonly<Record<string, unknown>>;
}

export interface ThemeValidation {
  ok: boolean;
  name: string;
  mode?: string | null;
  roles?: string[];
  errors: string[];
  warnings: string[];
}

export class ThemeRegistry {
  constructor(runtimeOrOptions?: unknown, options?: Record<string, unknown>);
  readonly active: string;
  define(name: string, definition: ThemeDefinition, options?: ThemeOptions): ThemeRecord;
  extend(name: string, parent: string, definition?: ThemeDefinition, options?: ThemeOptions): ThemeRecord;
  use(name: string): this;
  theme(name?: string): ThemeRecord | null;
  role(name: string, options?: { theme?: string }): StyleBuilder | null;
  symbol(name: string, options?: { theme?: string; fallback?: string }): string;
  remove(name: string, options?: { force?: boolean; fallback?: string }): ThemeRecord | false;
  get(name: string): ThemeRecord | null;
  has(name: string): boolean;
  list(): ThemeListEntry[];
  validate(name?: string): ThemeValidation;
  snapshot(): Record<string, unknown>;
}

export const REQUIRED_THEME_ROLES: readonly string[];
export const DEFAULT_DARK_THEME: Readonly<{ name: string; mode: string; roles: Readonly<Record<string, StyleInput>>; symbols: Readonly<Record<string, string>> }>;
export const DEFAULT_LIGHT_THEME: typeof DEFAULT_DARK_THEME;
export function createSemanticPalette(definition?: ThemeDefinition): Readonly<ThemeDefinition>;
