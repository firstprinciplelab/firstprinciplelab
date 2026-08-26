import type { ConsoleProfileName, ConsoleOutputFormat } from './index.js';
export interface ConsoleConfig {
  enabled?: boolean;
  profile?: ConsoleProfileName;
  env?: string;
  failFast?: boolean;
  bootSummary?: boolean;
  strict?: boolean;
  exposeAppHelpers?: boolean;
  discover?: Record<string, unknown>;
  commands?: Record<string, unknown>;
  execution?: {
    defaultTimeoutMs?: number;
    shutdownGraceMs?: number;
    captureMachineOutput?: boolean;
    guardProcessExit?: boolean;
    maxMiddlewareDepth?: number;
    setProcessExitCode?: boolean;
    /** Prevent provider-owned HTTP/WS/TCP/UDP/Unified auto-start during console commands. */
    suppressTransportAutoStart?: boolean;
    [key: string]: unknown;
  };
  io?: { format?: ConsoleOutputFormat; [key: string]: unknown };
  audit?: Record<string, unknown>;
  metrics?: Record<string, unknown>;
  flightRecorder?: Record<string, unknown>;
  health?: Record<string, unknown>;
  signals?: Record<string, unknown>;
  security?: Record<string, unknown>;
  manifest?: Record<string, unknown>;
  schedule?: Record<string, unknown>;
  extensions?: Record<string, unknown>;
  recipes?: Record<string, unknown>;
  progress?: Record<string, unknown>;
  generation?: Record<string, unknown>;
  tenancy?: Record<string, unknown>;
  i18n?: Record<string, unknown>;
  controlPlane?: Record<string, unknown>;
  [key: string]: unknown;
}
declare const config: ConsoleConfig;
export default config;
