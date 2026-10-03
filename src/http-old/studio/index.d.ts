export interface HttpStudioCommand {
  name: string;
  signature: string;
  description: string;
  processMode: 'finite' | 'long-running';
  allowServerCreate: false;
  allowListen: false;
  allowTransportStart: false;
  allowTransportAutoStart: false;
  allowBackgroundAutoStart: false;
  execute(input?: unknown, context?: unknown): Promise<unknown> | unknown;
}

export interface HttpStudioSettings {
  enabled: boolean;
  profile: 'compat' | 'enterprise' | 'production' | 'strict' | string;
  strict: boolean;
  discovery: boolean;
  discoveryPaths: readonly string[];
  sourceDirectories: readonly string[];
  manifest: Readonly<Record<string, unknown>>;
  openapi: Readonly<Record<string, unknown>>;
  limits: Readonly<Record<string, number>>;
  lifecycle: Readonly<{
    allowListen: false;
    allowServerCreate: false;
    allowTransportStart: false;
    allowTransportAutoStart: false;
    allowControlPlaneListener: false;
    allowBackgroundAutoStart: false;
  }>;
}

export class HttpEndpointDefinition {
  static kind: 'endpoint';
  static id: string | null;
  static name: string | null;
  static version: string;
  static endpointKind: string;
  static method: string;
  static path: string;
  static timeoutMs: number;
  static request: Readonly<Record<string, unknown>>;
  static response: Readonly<Record<string, unknown>>;
  static describe(): Readonly<Record<string, unknown>>;
  static manifest(): Readonly<Record<string, unknown>>;
  static registerServer(router: unknown, handler: unknown, options?: unknown): unknown;
  static registerClient(router: unknown, options?: unknown): unknown;
}

export class HttpStudioManager {
  constructor(options?: Record<string, unknown>);
  readonly settings: HttpStudioSettings;
  readonly commands: readonly HttpStudioCommand[];
  readonly listenerOwned: false;
  readonly transportOwned: false;
  boot(context?: Record<string, unknown>): Promise<this>;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  catalog(kind?: string | null): Promise<readonly Record<string, unknown>[]>;
  contract(): Promise<Record<string, unknown>>;
  serverGraph(): Promise<Record<string, unknown>>;
  clientGraph(): Promise<Record<string, unknown>>;
  parity(): Promise<Record<string, unknown>>;
  clientManifest(): Promise<Record<string, unknown>>;
  openApi(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  sdk(options?: Record<string, unknown>): Promise<string>;
  generate(kind: string, name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  simulate(type: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): Promise<boolean>;
}

export function createHttpStudioCommands(manager: HttpStudioManager): HttpStudioCommand[];
export function installHttpStudio(app: unknown, options?: Record<string, unknown>): HttpStudioManager;
export default installHttpStudio;
