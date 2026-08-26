export type WebSocketDefinitionKind =
  | 'application'
  | 'namespace'
  | 'event'
  | 'command'
  | 'broadcast'
  | 'room'
  | 'presence'
  | 'contract'
  | 'durability'
  | 'recovery'
  | 'rtc'
  | 'client-application'
  | 'integration'
  | 'story'
  | 'scenario'
  | 'fixture';

export interface WebSocketDefinitionShape {
  readonly kind: WebSocketDefinitionKind;
  readonly id: string;
  readonly version: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly dependencies: readonly string[];
  readonly autoRegister: boolean;
}

export interface WebSocketAcknowledgementContract {
  readonly mode: 'none' | 'optional' | 'required';
  readonly timeoutMs: number;
}

export declare class WebSocketVariableContract {
  constructor(name: string, input?: Record<string, unknown> | string);
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly nullable: boolean;
  readonly sensitive: boolean;
  readonly maxBytes: number;
  validate(value: unknown): readonly Record<string, unknown>[];
  toJSON(): Record<string, unknown>;
}

export declare class WebSocketDefinition {
  static kind: WebSocketDefinitionKind;
  static id: string | null;
  static version: string;
  static description: string;
  static tags: readonly string[];
  static dependencies: readonly string[];
  static autoRegister: boolean;
  static describe(): Readonly<WebSocketDefinitionShape>;
}

export declare class WebSocketEventDefinition extends WebSocketDefinition {
  static namespace: string;
  static event: string | null;
  static direction: 'client-to-server' | 'server-to-client';
  static acknowledgement: Readonly<WebSocketAcknowledgementContract>;
  static maxPayloadBytes: number;
  static timeoutMs: number;
  static concurrency: number;
  static registerServer(router: unknown, handler?: unknown): unknown;
}

export declare class WebSocketCommandDefinition extends WebSocketEventDefinition {}
export declare class WebSocketBroadcastDefinition extends WebSocketEventDefinition {}
export declare class WebSocketApplicationDefinition extends WebSocketDefinition {}
export declare class WebSocketNamespaceDefinition extends WebSocketDefinition {}
export declare class WebSocketRoomDefinition extends WebSocketDefinition {}
export declare class WebSocketPresenceDefinition extends WebSocketDefinition {}
export declare class WebSocketContractDefinition extends WebSocketDefinition {}
export declare class WebSocketDurabilityDefinition extends WebSocketDefinition {}
export declare class WebSocketRecoveryDefinition extends WebSocketDefinition {}
export declare class WebSocketRtcDefinition extends WebSocketDefinition {}
export declare class ClientWebSocketApplicationDefinition extends WebSocketDefinition {}
export declare class WebSocketIntegrationDefinition extends WebSocketDefinition {}
export declare class WebSocketStoryDefinition extends WebSocketDefinition {}
export declare class WebSocketScenarioDefinition extends WebSocketDefinition {}
export declare class WebSocketFixtureDefinition extends WebSocketDefinition {}

export declare class WebSocketDefinitionRegistry {
  constructor(options?: Record<string, unknown>);
  register(input: unknown, options?: Record<string, unknown>): Readonly<Record<string, unknown>>;
  get(id: string, kind?: WebSocketDefinitionKind | null): Readonly<Record<string, unknown>> | null;
  require(id: string, kind?: WebSocketDefinitionKind | null): Readonly<Record<string, unknown>>;
  all(kind?: WebSocketDefinitionKind | null): readonly Readonly<Record<string, unknown>>[];
  discover(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export declare class WebSocketStudioManager {
  constructor(options?: Record<string, unknown>);
  readonly settings: Readonly<Record<string, unknown>>;
  readonly registry: WebSocketDefinitionRegistry;
  boot(context?: Record<string, unknown>): Promise<this>;
  close(): Promise<void>;
  ensureDefinitions(options?: Record<string, unknown>): Promise<WebSocketDefinitionRegistry>;
  catalog(kind?: WebSocketDefinitionKind | null): Promise<readonly Record<string, unknown>[]>;
  show(id: string, kind?: WebSocketDefinitionKind | null): Promise<Record<string, unknown>>;
  sources(): Promise<Record<string, unknown>>;
  validate(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  health(): Promise<Record<string, unknown>>;
  contracts(): Promise<Record<string, unknown>>;
  clientManifest(): Promise<Record<string, unknown>>;
  graph(): Promise<Record<string, unknown>>;
  parity(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  generate(kind: string, name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  runScenario(id: string): Promise<Record<string, unknown>>;
  simulate(type: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  startWatch(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  release(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export declare function installWebSocketStudio(
  app: unknown,
  options?: Record<string, unknown>,
): WebSocketStudioManager;

export declare function createWebSocketStudio(
  options?: Record<string, unknown>,
): WebSocketStudioManager;

export declare function createWebSocketStudioCommands(
  manager: WebSocketStudioManager | Record<string, unknown>,
): unknown[];
