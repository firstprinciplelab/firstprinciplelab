export type UdpDefinitionKind =
  | 'application'
  | 'datagram'
  | 'command'
  | 'query'
  | 'event'
  | 'broadcast'
  | 'message-stream'
  | 'peer-group'
  | 'presence'
  | 'contract'
  | 'reliability'
  | 'handshake'
  | 'encryption'
  | 'compression'
  | 'durability'
  | 'recovery'
  | 'codec'
  | 'client-application'
  | 'integration'
  | 'story'
  | 'scenario'
  | 'fixture';

export type UdpReliability = 'reliable' | 'unreliable' | 'inherited';
export type UdpResponseMode = 'none' | 'optional' | 'required';
export type UdpCorrelationMode = 'preserve' | 'required' | 'none';
export type UdpReplayMode = 'transport' | 'allow' | 'reject';
export type UdpDeliveryMode =
  | 'best-effort'
  | 'session-reliable'
  | 'durable-after-admission';

export interface UdpIdempotencyContract {
  readonly enabled: boolean;
  readonly key: string;
  readonly ttlMs: number;
}

export interface UdpSecurityContract {
  readonly validatedPeer: boolean;
  readonly encryption: 'inherit' | 'required' | 'forbidden';
  readonly antiAmplification: boolean;
}

export interface UdpOperationShape {
  readonly kind: 'datagram' | 'command' | 'query' | 'event' | 'broadcast';
  readonly id: string;
  readonly version: string;
  readonly direction: 'client-to-server' | 'server-to-client';
  readonly path: string;
  readonly reliability: UdpReliability;
  readonly response: UdpResponseMode;
  readonly correlation: UdpCorrelationMode;
  readonly replay: UdpReplayMode;
  readonly delivery: UdpDeliveryMode;
  readonly maxPayloadBytes: number;
  readonly maxResponseBytes: number;
  readonly timeoutMs: number;
  readonly concurrency: number;
  readonly idempotency: Readonly<UdpIdempotencyContract>;
  readonly security: Readonly<UdpSecurityContract>;
}

export declare class UdpDefinition {
  static kind: UdpDefinitionKind;
  static id: string | null;
  static version: string;
  static describe(): Readonly<Record<string, unknown>>;
}

export declare class UdpOperationDefinition extends UdpDefinition {
  static direction: 'client-to-server' | 'server-to-client';
  static path: string | null;
  static reliability: UdpReliability;
  static response: UdpResponseMode;
  static correlation: UdpCorrelationMode;
  static replay: UdpReplayMode;
  static delivery: UdpDeliveryMode;
  static describe(): Readonly<UdpOperationShape>;
  static registerServer(router: unknown, handler?: unknown): unknown;
  static registerClient(router: unknown, handler?: unknown): unknown;
}

export declare class UdpDatagramDefinition extends UdpOperationDefinition {}
export declare class UdpCommandDefinition extends UdpOperationDefinition {}
export declare class UdpQueryDefinition extends UdpOperationDefinition {}
export declare class UdpEventDefinition extends UdpOperationDefinition {}
export declare class UdpBroadcastDefinition extends UdpOperationDefinition {}
export declare class UdpApplicationDefinition extends UdpDefinition {}
export declare class ClientUdpApplicationDefinition extends UdpDefinition {}
export declare class UdpPeerGroupDefinition extends UdpDefinition {}
export declare class UdpPresenceDefinition extends UdpDefinition {}
export declare class UdpContractDefinition extends UdpDefinition {}
export declare class UdpReliabilityDefinition extends UdpDefinition {}
export declare class UdpHandshakeDefinition extends UdpDefinition {}
export declare class UdpEncryptionDefinition extends UdpDefinition {}
export declare class UdpCompressionDefinition extends UdpDefinition {}
export declare class UdpDurabilityDefinition extends UdpDefinition {}
export declare class UdpRecoveryDefinition extends UdpDefinition {}
export declare class UdpCodecDefinition extends UdpDefinition {}
export declare class UdpIntegrationDefinition extends UdpDefinition {}
export declare class UdpStoryDefinition extends UdpDefinition {}
export declare class UdpScenarioDefinition extends UdpDefinition {}
export declare class UdpFixtureDefinition extends UdpDefinition {}

export interface UdpStudioCommand {
  readonly name: string;
  readonly signature: string;
  readonly description: string;
  readonly processMode: 'finite' | 'long-running';
  readonly allowTransportStart: false;
  readonly allowTransportAutoStart: false;
  readonly allowBackgroundAutoStart: false;
  readonly allowBackgroundStart: boolean;
  handle(input?: unknown, context?: unknown): Promise<unknown>;
  execute(input?: unknown, context?: unknown): Promise<unknown>;
}

export declare class UdpStudioManager {
  constructor(options?: Record<string, unknown>);
  readonly settings: Readonly<Record<string, unknown>>;
  boot(context?: Record<string, unknown>): Promise<this>;
  close(): Promise<boolean>;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  catalog(kind?: UdpDefinitionKind | null): Promise<readonly Record<string, unknown>[]>;
  show(id: string, kind?: UdpDefinitionKind | null): Promise<Record<string, unknown>>;
  contract(): Promise<Record<string, unknown>>;
  serverGraph(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  clientGraph(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  clientManifest(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  parity(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  compatibility(previous: unknown, current: unknown): Record<string, unknown>;
  validate(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  generate(kind: string, name: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  simulate(type: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  advise(options?: Record<string, unknown>): Record<string, unknown>;
  capacity(options?: Record<string, unknown>): Record<string, unknown>;
  release(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshotState(): Record<string, unknown>;
}

export declare function installUdpStudio(
  app: unknown,
  options?: Record<string, unknown>,
): UdpStudioManager;

export declare function createUdpStudio(
  options?: Record<string, unknown>,
): UdpStudioManager;

export declare function createUdpStudioCommands(
  manager: UdpStudioManager,
): readonly UdpStudioCommand[];
