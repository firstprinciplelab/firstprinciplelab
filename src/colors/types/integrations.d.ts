import type { ColorsOptions, RawNodeColors } from './index.js';
import type { WritableLike } from './terminal.js';

export class ColorsDoctorCommand {
  constructor(app: unknown);
  signature: string;
  description: string;
  handle(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export class ColorsServiceProvider {
  static priority: number;
  static dependencies: string[];
  constructor(app: unknown, options?: ColorsOptions);
  register(): this;
  boot(): Promise<this>;
  teardown(): Promise<void>;
  close(): Promise<void>;
}

export interface ColorLogFormatterOptions {
  mode?: 'auto' | 'pretty' | 'plain' | 'json';
  stream?: WritableLike;
  timestamp?: boolean;
  uppercaseLevel?: boolean;
  levelRoles?: Record<string, string>;
  redact?: boolean | RegExp;
  maxDepth?: number;
  inspect?: Record<string, unknown>;
}

export class ColorLogFormatter {
  constructor(colors: RawNodeColors, options?: ColorLogFormatterOptions);
  format(entry: unknown, message?: unknown, context?: unknown): string;
}

export function createColorLogFormatter(
  colors: RawNodeColors,
  options?: ColorLogFormatterOptions,
): (entry: unknown, message?: unknown, context?: unknown) => string;
