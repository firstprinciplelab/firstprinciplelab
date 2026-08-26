export type SecurityEffect = 'allow' | 'deny' | 'challenge' | 'defer';
export type SecuritySeverity = 'critical' | 'high' | 'medium' | 'warning' | 'low' | 'info';
export type SecurityProtocol = 'http' | 'websocket' | 'tcp' | 'udp' | 'internal' | string;

export interface SecurityProfile {
  readonly name: 'compat' | 'enterprise' | 'production' | 'strict' | 'fips' | string;
  readonly failClosed: boolean;
  readonly boot: { readonly mode: 'observe' | 'warn' | 'block'; readonly minimumScore: number; readonly runPosture: boolean };
  readonly capabilities: { readonly required: readonly string[]; readonly unavailable: SecuritySeverity; readonly probeFailure: SecuritySeverity };
  readonly policies: { readonly unknown: 'allow' | 'deny' | 'error'; readonly error: 'allow' | 'deny' | 'throw'; readonly defaultEffect: SecurityEffect };
  readonly audit: { readonly enabled: boolean; readonly required: boolean; readonly failClosed: boolean; readonly chain: boolean; readonly flushOnCritical: boolean };
  readonly admission: { readonly enabled: boolean; readonly distributedRequired: boolean; readonly failClosed: boolean };
  readonly risk: { readonly enabled: boolean; readonly challengeAt: number; readonly denyAt: number; readonly quarantineAt: number };
  readonly incidents: { readonly enabled: boolean; readonly distributedRequired: boolean; readonly failClosed: boolean };
  readonly cluster: { readonly enabled: boolean; readonly signed: boolean; readonly failClosed: boolean };
  readonly keys: { readonly minimumBytes: number; readonly requireRotationMetadata: boolean; readonly duplicatePurposePolicy: SecuritySeverity };
  readonly tenancy: { readonly required: boolean; readonly denyUnresolved: boolean; readonly isolateAdmission: boolean; readonly isolateIncidents: boolean };
  readonly context: { readonly trustForwardedHeaders: boolean; readonly requireRequestId: boolean; readonly attachToRequest: boolean };
  readonly studio: { readonly enabled: boolean; readonly mutations: boolean; readonly internalRoutes: boolean };
}

export const SECURITY_PROFILES: Readonly<Record<string, SecurityProfile>>;
export function resolveSecurityProfile(profile?: string | Partial<SecurityProfile>, overrides?: Record<string, unknown>): SecurityProfile;

export class SecurityConfiguration {
  readonly profile: SecurityProfile;
  readonly value: Readonly<Record<string, unknown>>;
  constructor(options?: Record<string, unknown>);
  get<T = unknown>(path: string, fallback?: T): T;
  has(path: string): boolean;
  toJSON(options?: { redact?: boolean }): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
}

export interface SecurityIdentity {
  readonly id?: string | null;
  readonly type?: string | null;
  readonly fingerprint?: string | null;
  readonly roles?: readonly string[];
  readonly permissions?: readonly string[];
  readonly [key: string]: unknown;
}

export interface SecurityAssurance {
  readonly authenticated?: boolean;
  readonly mfa?: boolean;
  readonly recentAuthentication?: boolean;
  readonly authenticationAgeMs?: number | null;
  readonly secureTransport?: boolean;
  readonly senderConstrained?: boolean;
  readonly trustedDevice?: boolean;
  readonly level?: string | number | null;
  readonly [key: string]: unknown;
}

export interface SecurityContextInput {
  id?: string;
  application?: string;
  environment?: string;
  kind?: string;
  protocol?: SecurityProtocol;
  operation?: string;
  tenant?: SecurityIdentity | null;
  actor?: SecurityIdentity | null;
  subject?: SecurityIdentity | null;
  token?: Record<string, unknown> | null;
  session?: Record<string, unknown> | null;
  device?: SecurityIdentity | null;
  network?: Record<string, unknown>;
  transport?: Record<string, unknown>;
  trace?: Record<string, unknown>;
  assurance?: SecurityAssurance;
  request?: Record<string, unknown>;
  resource?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
  [key: string]: unknown;
}

export class SecurityContext {
  readonly id: string;
  readonly application: string | null;
  readonly environment: string | null;
  readonly kind: string;
  readonly protocol: SecurityProtocol;
  readonly operation: string;
  readonly tenant: SecurityIdentity | null;
  readonly actor: SecurityIdentity | null;
  readonly subject: SecurityIdentity | null;
  readonly token: Readonly<Record<string, unknown>> | null;
  readonly session: Readonly<Record<string, unknown>> | null;
  readonly device: SecurityIdentity | null;
  readonly network: Readonly<Record<string, unknown>>;
  readonly transport: Readonly<Record<string, unknown>>;
  readonly trace: Readonly<Record<string, unknown>>;
  readonly assurance: SecurityAssurance;
  readonly request: Readonly<Record<string, unknown>>;
  readonly resource: Readonly<Record<string, unknown>>;
  readonly attributes: Readonly<Record<string, unknown>>;
  constructor(input?: SecurityContextInput);
  principalKey(): string;
  with(overrides?: SecurityContextInput): SecurityContext;
  toJSON(): SecurityContextInput;
}

export interface SecurityDecisionInput {
  id?: string;
  effect?: SecurityEffect;
  allowed?: boolean;
  code?: string;
  message?: string | null;
  severity?: SecuritySeverity;
  policy?: string | null;
  operation?: string | null;
  reasons?: readonly unknown[];
  obligations?: readonly unknown[];
  riskScore?: number | null;
  retryAfterMs?: number;
  metadata?: Record<string, unknown>;
}

export class SecurityDecision {
  readonly id: string;
  readonly effect: SecurityEffect;
  readonly allowed: boolean;
  readonly denied: boolean;
  readonly challenge: boolean;
  readonly deferred: boolean;
  readonly code: string;
  readonly message: string | null;
  readonly severity: SecuritySeverity;
  readonly reasons: readonly unknown[];
  readonly obligations: readonly unknown[];
  readonly riskScore: number | null;
  readonly retryAfterMs: number;
  constructor(input?: SecurityDecisionInput);
  static allow(input?: SecurityDecisionInput): SecurityDecision;
  static deny(input?: SecurityDecisionInput): SecurityDecision;
  static challenge(input?: SecurityDecisionInput): SecurityDecision;
  static defer(input?: SecurityDecisionInput): SecurityDecision;
  toJSON(): SecurityDecisionInput & { effect: SecurityEffect; allowed: boolean; denied: boolean; challenge: boolean; deferred: boolean };
}

export interface SecurityCapabilityProbe {
  id: string;
  module?: string;
  available: boolean;
  ok: boolean;
  ready: boolean;
  live: boolean;
  state?: string;
  findings?: readonly unknown[];
  [key: string]: unknown;
}

export interface SecurityCapabilityInput {
  id: string;
  module?: string;
  controls?: readonly string[];
  critical?: boolean;
  requiredIn?: readonly string[];
  probe(context?: unknown, options?: unknown): Promise<Partial<SecurityCapabilityProbe>> | Partial<SecurityCapabilityProbe>;
  evaluate?(operation: string, context: SecurityContext, options?: unknown): Promise<SecurityDecisionInput | boolean | null> | SecurityDecisionInput | boolean | null;
  contain?(action: string, context?: unknown, options?: unknown): Promise<unknown> | unknown;
  keyReferences?(context?: unknown, options?: unknown): Promise<readonly KeyReferenceInput[]> | readonly KeyReferenceInput[];
  close?(): Promise<void> | void;
}

export class SecurityCapability {
  readonly id: string;
  readonly module: string;
  readonly controls: readonly string[];
  readonly critical: boolean;
  constructor(input: SecurityCapabilityInput);
  probe(context?: unknown, options?: unknown): Promise<SecurityCapabilityProbe>;
  evaluate(operation: string, context: SecurityContext, options?: unknown): Promise<SecurityDecisionInput | boolean | null>;
  contain(action: string, context?: unknown, options?: unknown): Promise<unknown>;
  keyReferences(context?: unknown, options?: unknown): Promise<readonly KeyReferenceInput[]>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export class SecurityCapabilityRegistry {
  readonly revision: number;
  readonly frozen: boolean;
  constructor(options?: { app?: unknown; maxCapabilities?: number; duplicatePolicy?: 'reject' | 'replace' | 'ignore' });
  register(capability: SecurityCapability | SecurityCapabilityInput, options?: { duplicate?: 'reject' | 'replace' | 'ignore' }): SecurityCapability;
  registerMany(capabilities: readonly (SecurityCapability | SecurityCapabilityInput)[], options?: { duplicate?: string }): SecurityCapability[];
  discoverTagged(options?: Record<string, unknown>): SecurityCapability[];
  get(id: string): SecurityCapability | null;
  has(id: string): boolean;
  remove(id: string): boolean;
  list(options?: { instances?: boolean }): unknown[];
  freeze(): this;
  unfreeze(): this;
  probeAll(context?: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  evaluate(operation: string, context: SecurityContext, options?: Record<string, unknown>): Promise<unknown[]>;
  contain(action: string, context?: unknown, options?: Record<string, unknown>): Promise<unknown[]>;
  keyReferences(context?: unknown, options?: Record<string, unknown>): Promise<KeyReferenceInput[]>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}

export type SecurityPolicyEvaluator = (operation: string, context: SecurityContext, runtime?: Record<string, unknown>) => Promise<SecurityDecision | SecurityDecisionInput | boolean | SecurityEffect | null> | SecurityDecision | SecurityDecisionInput | boolean | SecurityEffect | null;

export class SecurityPolicyRegistry {
  readonly revision: number;
  readonly frozen: boolean;
  constructor(options?: { maxPolicies?: number; duplicatePolicy?: 'reject' | 'replace' | 'ignore' });
  register(name: string, evaluator: SecurityPolicyEvaluator | Record<string, unknown>, options?: Record<string, unknown>): unknown;
  registerMany(values?: readonly unknown[], options?: Record<string, unknown>): unknown[];
  get(name: string): unknown | null;
  has(name: string): boolean;
  remove(name: string): boolean;
  list(options?: Record<string, unknown>): unknown[];
  freeze(): this;
  unfreeze(): this;
  snapshot(): Record<string, unknown>;
}

export class SecurityPolicyBuilder {
  readonly name: string | null;
  readonly entries: readonly unknown[];
  constructor(name?: string | null);
  use(policy: string | Record<string, unknown>, options?: Record<string, unknown>): this;
  policy(name: string, options?: Record<string, unknown>): this;
  when(condition: Function, policy: string | Record<string, unknown>, options?: Record<string, unknown>): this;
  obligation(name: string, value?: unknown): this;
  describe(metadata?: Record<string, unknown>): this;
  toJSON(): Record<string, unknown>;
}

export interface CompiledSecurityPlan {
  readonly id: string;
  readonly name: string | null;
  readonly revision: number;
  evaluate(operation: string, context: SecurityContext, runtime?: Record<string, unknown>): Promise<SecurityDecision>;
  toJSON(): Record<string, unknown>;
}

export class SecurityPolicyCompiler {
  constructor(options: { registry: SecurityPolicyRegistry; unknownPolicy?: string; errorPolicy?: string; defaultEffect?: SecurityEffect; maxCache?: number });
  compile(plan: SecurityPolicyBuilder | string | readonly unknown[] | Record<string, unknown>, options?: Record<string, unknown>): CompiledSecurityPlan;
  clear(): void;
  snapshot(): Record<string, unknown>;
}

export function registerBuiltInPolicies(registry: SecurityPolicyRegistry, dependencies?: Record<string, unknown>, options?: Record<string, unknown>): unknown[];
export function createBuiltInPolicies(dependencies?: Record<string, unknown>, options?: Record<string, unknown>): unknown[];
export function registerBuiltInCapabilities(registry: SecurityCapabilityRegistry, app?: unknown, options?: Record<string, unknown>): SecurityCapability[];
export function createBuiltInCapabilities(app?: unknown, options?: Record<string, unknown>): SecurityCapability[];

export class SecurityContextFactory {
  constructor(options?: Record<string, unknown>);
  from(input?: SecurityContextInput | unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
  fromHttp(request: unknown, response?: unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
  fromWebSocket(connection: unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
  fromTcp(connection: unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
  fromUdp(packet: unknown, peer: unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
  fromJob(job: unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
  fromEvent(event: unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
}

export class SecurityPostureEngine {
  readonly lastReport: Record<string, unknown> | null;
  constructor(options: Record<string, unknown>);
  registerRule(rule: Function | Record<string, unknown>): this;
  inspect(context?: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  assert(report?: Record<string, unknown> | null): Record<string, unknown>;
  snapshot(): Record<string, unknown>;
}

export class SecurityDoctor {
  constructor(options?: Record<string, unknown>);
  inspect(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class SecuritySurfaceScanner { constructor(options?: Record<string, unknown>); scan(options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class SecurityControlCatalog { constructor(controls?: Record<string, unknown>); get(id: string): unknown; list(): unknown[]; evidence(report?: Record<string, unknown>): unknown[]; }
export class DeploymentAttestor { constructor(options?: Record<string, unknown>); sign(payload?: Record<string, unknown>, options?: Record<string, unknown>): Record<string, unknown>; verify(attestation: Record<string, unknown>, options?: Record<string, unknown>): Record<string, unknown>; }

export class SecurityAudit {
  readonly sinks: unknown[];
  constructor(options?: Record<string, unknown>);
  addSink(sink: unknown): this;
  removeSink(sink: unknown): boolean;
  record(event: SecurityEvent | Record<string, unknown>, options?: Record<string, unknown>): Promise<string | false>;
  flush(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  flushAll(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  health(): Promise<Record<string, unknown>>;
  snapshot(): Record<string, unknown>;
  close(): Promise<void>;
}
export class SecurityEvent { readonly id: string; readonly name: string; readonly severity: SecuritySeverity; constructor(input?: Record<string, unknown>); toJSON(): Record<string, unknown>; }
export interface SecurityEventBridgeOptions {
  events?: unknown;
  audit?: SecurityAudit;
  risk?: SecurityRiskEngine;
  threat?: SecurityThreatDetector;
  metrics?: SecurityMetrics;
  enabled?: boolean;
  patterns?: readonly string[];
  include?: readonly string[];
  exclude?: readonly string[];
  includeRoutine?: boolean;
  minSeverity?: SecuritySeverity;
  queueMaxItems?: number;
  batchSize?: number;
  maxArgs?: number;
  maxPayloadDepth?: number;
  maxPayloadKeys?: number;
  maxArrayItems?: number;
  maxStringBytes?: number;
  maxPayloadBytes?: number;
  overflow?: 'drop-new' | 'drop-oldest';
  drainOnClose?: boolean;
  fingerprintKey?: string | Uint8Array | null;
  includeIdentityIds?: boolean;
  application?: string;
  environment?: string;
}
export class SecurityEventBridge {
  readonly enabled: boolean;
  readonly started: boolean;
  readonly queue: unknown[];
  readonly stats: Record<string, number>;
  constructor(options?: SecurityEventBridgeOptions);
  start(): this;
  enqueue(name: string, args?: readonly unknown[]): boolean;
  capture(name: string, args?: readonly unknown[]): Record<string, unknown> | null;
  receive(name: string, args?: readonly unknown[]): Promise<SecurityEvent | false>;
  snapshot(): Record<string, unknown>;
  close(options?: { drain?: boolean }): Promise<void>;
}
export const SECURITY_EVENT_PATTERNS: readonly string[];
export const SECURITY_EVENT_EXCLUDES: readonly string[];
export class TamperEvidentAuditChain { constructor(options?: Record<string, unknown>); next(event: unknown): Record<string, unknown>; checkpoint(): Readonly<{ previousHash: string; sequence: number }>; restore(checkpoint?: Record<string, unknown>): boolean; verify(entries?: readonly unknown[], options?: Record<string, unknown>): Record<string, unknown>; snapshot(): Record<string, unknown>; }
export class SecurityAuditVerifier { readonly algorithm: 'sha256' | 'hmac-sha256'; readonly stream: string; constructor(options?: Record<string, unknown>); verify(entries: AsyncIterable<unknown> | Iterable<unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>; verifyJsonl(file: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; }
export class SecurityRedactor { constructor(options?: Record<string, unknown>); process(value: unknown): unknown; }
export class MemoryAuditSink { readonly entries: unknown[]; constructor(options?: Record<string, unknown>); write(entry: unknown): Promise<boolean>; writeBatch(entries: readonly unknown[]): Promise<number>; all(options?: Record<string, unknown>): unknown[]; clear(): number; close(): Promise<void>; }
export class LoggerAuditSink { readonly minSeverity: SecuritySeverity; readonly stats: Record<string, number>; constructor(logger?: unknown, options?: Record<string, unknown>); write(entry: unknown): Promise<boolean>; writeBatch(entries: readonly unknown[]): Promise<number>; health(): Record<string, unknown>; close(): Promise<void>; }
export class EventBusAuditSink { constructor(events: unknown, options?: Record<string, unknown>); write(entry: unknown): Promise<boolean>; writeBatch(entries: readonly unknown[]): Promise<number>; close(): Promise<void>; }
export class RawMongoAuditSink { constructor(database: unknown, options?: Record<string, unknown>); write(entry: unknown): Promise<number>; writeBatch(entries: readonly unknown[]): Promise<number>; health(): Promise<Record<string, unknown>>; close(): Promise<void>; }
export class JsonlAuditSink { constructor(options?: Record<string, unknown>); ready(): Promise<unknown>; write(entry: unknown): Promise<number>; writeBatch(entries: readonly unknown[]): Promise<number>; health(): Record<string, unknown>; close(): Promise<void>; }

export interface AdmissionResult { allowed: boolean; retryAfterMs?: number; remaining?: number | null; distributed?: boolean; degraded?: boolean; [key: string]: unknown }
export class MemoryAdmissionStore { readonly distributed: false; constructor(options?: Record<string, unknown>); consume(key: string, options?: Record<string, unknown>): Promise<AdmissionResult>; reset(key: string): Promise<boolean>; close(): Promise<void>; }
export class RedisAdmissionStore { readonly distributed: true; constructor(client: unknown, options?: Record<string, unknown>); consume(key: string, options?: Record<string, unknown>): Promise<AdmissionResult>; reset(key: string): Promise<boolean>; close(): Promise<void>; }
export class SecurityAdmissionManager { constructor(options: Record<string, unknown>); register(policy: Record<string, unknown>): unknown; admit(operation: string, context?: SecurityContextInput, overrides?: Record<string, unknown>): Promise<AdmissionResult>; reset(operation: string, context?: SecurityContextInput, overrides?: Record<string, unknown>): Promise<boolean>; health(): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class SecurityConcurrencyGate { constructor(options?: Record<string, unknown>); acquire(key: string, options?: Record<string, unknown>): Promise<{ key: string; release(): boolean }>; run<T>(key: string, callback: () => Promise<T> | T, options?: Record<string, unknown>): Promise<T>; snapshot(): Record<string, unknown>; close(): Promise<void>; }

export class SecurityRiskEngine { constructor(options?: Record<string, unknown>); principal(value: unknown): string; addSignal(principal: string, input?: Record<string, unknown>): Record<string, unknown> | null; ingest(event: unknown): unknown; evaluate(principal: string): { effect: 'allow' | 'challenge' | 'deny' | 'quarantine'; score: number; [key: string]: unknown }; evaluateContext(context: SecurityContextInput): Record<string, unknown>; forgive(principal: string, amount?: number): boolean; reset(principal: string): boolean; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class SecurityThreatDetector { constructor(options?: Record<string, unknown>); ingest(event: unknown): Promise<unknown[]>; register(rule: Record<string, unknown>): this; snapshot(): Record<string, unknown>; close(): Promise<void>; }

export class MemoryQuarantineStore { readonly distributed: false; constructor(options?: Record<string, unknown>); put(record: Record<string, unknown>): Promise<Record<string, unknown>>; get(type: string, fingerprint: string, tenantId?: string | null): Promise<Record<string, unknown> | null>; delete(type: string, fingerprint: string, tenantId?: string | null): Promise<boolean>; list(options?: Record<string, unknown>): Promise<Record<string, unknown>[]>; close(): Promise<void>; }
export class RedisQuarantineStore { readonly distributed: true; constructor(client: unknown, options?: Record<string, unknown>); put(record: Record<string, unknown>): Promise<Record<string, unknown>>; get(type: string, fingerprint: string, tenantId?: string | null): Promise<Record<string, unknown> | null>; delete(type: string, fingerprint: string, tenantId?: string | null): Promise<boolean>; list(options?: Record<string, unknown>): Promise<Record<string, unknown>[]>; close(): Promise<void>; }
export class RawMongoQuarantineStore { readonly distributed: true; readonly collectionName: string; constructor(database: unknown, options?: Record<string, unknown>); put(record: Record<string, unknown>): Promise<Record<string, unknown>>; get(type: string, fingerprint: string, tenantId?: string | null): Promise<Record<string, unknown> | null>; delete(type: string, fingerprint: string, tenantId?: string | null, options?: Record<string, unknown>): Promise<boolean>; list(options?: Record<string, unknown>): Promise<Record<string, unknown>[]>; health(): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; close(): Promise<void>; }
export class SecurityQuarantineRegistry { constructor(options: Record<string, unknown>); quarantine(type: string, value: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>; release(type: string, value: string, options?: Record<string, unknown>): Promise<boolean>; match(type: string, value: string, options?: Record<string, unknown>): Promise<Record<string, unknown> | null>; matchContext(context?: SecurityContextInput): Promise<Record<string, unknown> | null>; list(options?: Record<string, unknown>): Promise<Record<string, unknown>[]>; health(): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; close(): Promise<void>; }

export interface SecurityIncidentInput { id?: string; title: string; code?: string; description?: string | null; severity?: SecuritySeverity; status?: string; tenantId?: string | null; scope?: Record<string, unknown>; indicators?: readonly unknown[]; events?: readonly string[]; actions?: readonly unknown[]; notes?: readonly unknown[]; [key: string]: unknown }
export class SecurityIncident { readonly id: string; readonly title: string; readonly code: string; readonly severity: SecuritySeverity; readonly status: string; readonly version: number; readonly actions: readonly unknown[]; constructor(input: SecurityIncidentInput); transition(status: string, changes?: Record<string, unknown>): SecurityIncident; toJSON(): SecurityIncidentInput & { id: string; status: string; version: number }; }
export class MemoryIncidentStore { readonly distributed: false; constructor(options?: Record<string, unknown>); put(value: SecurityIncident | SecurityIncidentInput, options?: Record<string, unknown>): Promise<SecurityIncident>; get(id: string): Promise<SecurityIncident | null>; list(options?: Record<string, unknown>): Promise<SecurityIncident[]>; delete(id: string): Promise<boolean>; close(): Promise<void>; }
export class RawMongoIncidentStore { readonly distributed: true; constructor(database: unknown, options?: Record<string, unknown>); put(value: SecurityIncident | SecurityIncidentInput, options?: Record<string, unknown>): Promise<SecurityIncident>; get(id: string): Promise<SecurityIncident | null>; list(options?: Record<string, unknown>): Promise<SecurityIncident[]>; delete(id: string): Promise<boolean>; close(): Promise<void>; }
export class SecurityIncidentCoordinator { constructor(options: Record<string, unknown>); registerResponder(name: string, responder: Function): this; create(input: SecurityIncidentInput, options?: Record<string, unknown>): Promise<SecurityIncident>; get(id: string): Promise<SecurityIncident | null>; list(options?: Record<string, unknown>): Promise<SecurityIncident[]>; acknowledge(id: string, options?: Record<string, unknown>): Promise<SecurityIncident>; contain(id: string, options?: Record<string, unknown>): Promise<SecurityIncident>; resolve(id: string, options?: Record<string, unknown>): Promise<SecurityIncident>; activeForContext(context?: SecurityContextInput): Promise<SecurityIncident[]>; health(): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; close(): Promise<void>; }

export interface KeyReferenceInput { id: string; module?: string; purpose?: string; algorithm?: string | null; primary?: boolean; active?: boolean; createdAt?: string | null; notBefore?: string | null; expiresAt?: string | null; rotatedAt?: string | null; bytes?: number | null; secret?: string | Uint8Array; fingerprint?: string | null; metadata?: Record<string, unknown>; rotate?: Function }
export class KeyReference { readonly id: string; readonly module: string; readonly purpose: string; readonly fingerprint: string | null; constructor(input: KeyReferenceInput, options?: Record<string, unknown>); toJSON(): Record<string, unknown>; }
export class SecurityKeyCoordinator { constructor(options?: Record<string, unknown>); register(input: KeyReferenceInput | KeyReference, options?: Record<string, unknown>): KeyReference; discover(options?: Record<string, unknown>): Promise<KeyReference[]>; get(id: string): KeyReference | null; list(): unknown[]; inspect(options?: Record<string, unknown>): Promise<Record<string, unknown>>; rotate(id: string, options?: Record<string, unknown>): Promise<unknown>; fingerprintSecret(value: unknown, purpose?: string): string; snapshot(): Record<string, unknown>; close(): Promise<void>; }

export class SecurityClusterBridge { readonly enabled: boolean; readonly state: string; constructor(options?: Record<string, unknown>); start(): Promise<this>; stop(): Promise<void>; publish(type: string, payload: unknown, options?: Record<string, unknown>): Promise<unknown>; receive(message: unknown): Promise<boolean>; health(): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; close(): Promise<void>; on(event: string, listener: (...args: unknown[]) => void): this; }
export class SecurityMetrics { constructor(options?: Record<string, unknown>); inc(name: string, value?: number | Record<string, unknown>, labels?: Record<string, unknown>): number | null; gauge(name: string, value: number, labels?: Record<string, unknown>): number | null; observe(name: string, value: number, labels?: Record<string, unknown>): unknown; snapshot(): Record<string, unknown>; prometheus(): string; clear(): number; }
export class SecurityFlightRecorder { constructor(options?: Record<string, unknown>); record(name: string, payload?: unknown, options?: Record<string, unknown>): boolean; recent(limit?: number): unknown[]; clear(): number; snapshot(): Record<string, unknown>; }
export class SecurityHealth { constructor(options?: Record<string, unknown>); register(name: string, component: unknown, options?: Record<string, unknown>): this; remove(name: string): boolean; check(options?: Record<string, unknown>): Promise<Record<string, unknown>>; snapshot(): Record<string, unknown>; }

export class SecurityStudioManager { constructor(options: Record<string, unknown>); snapshot(options?: Record<string, unknown>): Promise<Record<string, unknown>>; incident(id: string): Promise<unknown>; acknowledgeIncident(id: string, options?: Record<string, unknown>): Promise<unknown>; containIncident(id: string, options?: Record<string, unknown>): Promise<unknown>; resolveIncident(id: string, options?: Record<string, unknown>): Promise<unknown>; quarantine(type: string, value: string, options?: Record<string, unknown>): Promise<unknown>; releaseQuarantine(type: string, value: string, options?: Record<string, unknown>): Promise<unknown>; rotateKey(id: string, options?: Record<string, unknown>): Promise<unknown>; attest(options?: Record<string, unknown>): Promise<unknown>; }
export class SecurityStudioController { constructor(studio: SecurityStudioManager); index(req: unknown, res: unknown): Promise<unknown>; posture(req: unknown, res: unknown): Promise<unknown>; incident(req: unknown, res: unknown): Promise<unknown>; acknowledge(req: unknown, res: unknown): Promise<unknown>; contain(req: unknown, res: unknown): Promise<unknown>; resolve(req: unknown, res: unknown): Promise<unknown>; }

export class SecurityContextMiddleware { constructor(security: SecurityManager, options?: Record<string, unknown>); handle(req: unknown, res: unknown, next: () => unknown): Promise<unknown>; }
export class EnforceSecurityPolicy { constructor(security: SecurityManager, policies?: readonly unknown[], options?: Record<string, unknown>); handle(req: unknown, res: unknown, next: () => unknown): Promise<unknown>; }
export class RequireMfa { constructor(security: SecurityManager, options?: Record<string, unknown>); handle(req: unknown, res: unknown, next: () => unknown): unknown; }
export class RequireRecentAuthentication { constructor(security: SecurityManager, options?: Record<string, unknown>); handle(req: unknown, res: unknown, next: () => unknown): unknown; }
export class SecurityStudioGuard { constructor(security: SecurityManager, options?: Record<string, unknown>); handle(req: unknown, res: unknown, next: () => unknown): Promise<unknown>; }
export function createSecurityContextMiddleware(security: SecurityManager, options?: Record<string, unknown>): Function;
export function createSecurityPolicyMiddleware(security: SecurityManager, policies?: readonly unknown[], options?: Record<string, unknown>): Function;
export function requireMfa(security: SecurityManager, options?: Record<string, unknown>): Function;
export function requireRecentAuthentication(security: SecurityManager, options?: Record<string, unknown>): Function;

export class SecurityManager {
  readonly configuration: SecurityConfiguration;
  readonly profile: SecurityProfile;
  readonly capabilities: SecurityCapabilityRegistry;
  readonly contextFactory: SecurityContextFactory;
  readonly policies: SecurityPolicyRegistry;
  readonly compiler: SecurityPolicyCompiler;
  readonly postureEngine: SecurityPostureEngine;
  readonly audit: SecurityAudit;
  readonly auditVerifier: SecurityAuditVerifier | null;
  readonly eventBridge: SecurityEventBridge;
  readonly admission: SecurityAdmissionManager;
  readonly concurrency: SecurityConcurrencyGate;
  readonly risk: SecurityRiskEngine;
  readonly threat: SecurityThreatDetector;
  readonly quarantine: SecurityQuarantineRegistry;
  readonly incidents: SecurityIncidentCoordinator;
  readonly keys: SecurityKeyCoordinator;
  readonly metrics: SecurityMetrics;
  readonly healthService: SecurityHealth;
  readonly recorder: SecurityFlightRecorder;
  readonly cluster: SecurityClusterBridge;
  readonly attestor: DeploymentAttestor | null;
  readonly controlCatalog: SecurityControlCatalog | null;
  readonly studio: SecurityStudioManager;
  readonly started: boolean;
  readonly closed: boolean;
  constructor(options?: Record<string, unknown>);
  start(options?: Record<string, unknown>): Promise<this>;
  context(input?: SecurityContextInput | unknown, overrides?: SecurityContextInput): Promise<SecurityContext>;
  define(name: string, policies: SecurityPolicyBuilder | readonly unknown[] | unknown, options?: Record<string, unknown>): CompiledSecurityPlan;
  plan(name: string): CompiledSecurityPlan | null;
  policy(name: string, evaluator: SecurityPolicyEvaluator, options?: Record<string, unknown>): unknown;
  capability(capability: SecurityCapability | SecurityCapabilityInput, options?: Record<string, unknown>): SecurityCapability;
  evaluate(operation: string, input?: SecurityContextInput | SecurityContext | unknown, options?: Record<string, unknown>): Promise<SecurityDecision>;
  authorize(operation: string, input?: SecurityContextInput | SecurityContext | unknown, options?: Record<string, unknown>): Promise<SecurityDecision>;
  run<T>(operation: string, input: SecurityContextInput | SecurityContext | unknown, callback: (context: SecurityContext) => Promise<T> | T, options?: Record<string, unknown>): Promise<T>;
  posture(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  surface(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  doctor(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  health(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  verifyAudit(source?: string | AsyncIterable<unknown> | Iterable<unknown> | null, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  controls(options?: Record<string, unknown>): unknown[];
  verifyAttestation(attestation: Record<string, unknown>, options?: Record<string, unknown>): Record<string, unknown>;
  incident(input: SecurityIncidentInput, options?: Record<string, unknown>): Promise<SecurityIncident>;
  contain(id: string, options?: Record<string, unknown>): Promise<SecurityIncident>;
  attest(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  snapshot(options?: { compact?: boolean }): Record<string, unknown>;
  close(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export interface CreateSecurityOptions {
  app?: unknown;
  root?: string;
  configuration?: SecurityConfiguration | Record<string, unknown>;
  config?: Record<string, unknown>;
  logger?: unknown;
  events?: unknown;
  redis?: unknown;
  database?: unknown;
  auditSinks?: unknown[];
  eventBridge?: SecurityEventBridge;
  [key: string]: unknown;
}

export function createSecurity(options?: CreateSecurityOptions): SecurityManager;

export class SecurityServiceProvider {
  static readonly dependencies: readonly string[];
  static readonly optionalDependsOn: readonly string[];
  static readonly priority: number;
  constructor(app: unknown);
  register(): void;
  boot(): Promise<void>;
  teardown(): Promise<void>;
  shutdown(): Promise<void>;
  provides(): string[];
}
export const SECURITY_PROVIDER_BINDINGS: readonly string[];
export const SECURITY_PROVIDER_COMMANDS: readonly Function[];
export const SECURITY_COMMANDS: readonly Function[];

export class FakeSecurityClock { constructor(start?: number); now(): number; advance(ms: number): number; set(value: number): number; date(): Date; }
export class FaultCapability extends SecurityCapability { constructor(options?: Record<string, unknown>); failProbe(value?: boolean): this; unavailable(value?: boolean): this; deny(value?: boolean): this; }
export class SecurityTestHarness { readonly security: SecurityManager; constructor(options?: Record<string, unknown>); start(): Promise<this>; context(overrides?: SecurityContextInput): Promise<SecurityContext>; evaluate(operation?: string, policies?: readonly unknown[], overrides?: SecurityContextInput): Promise<SecurityDecision>; audits(): unknown[]; close(): Promise<void>; }

export class SecurityError extends Error { code: string; status: number; retryable: boolean; details: Record<string, unknown>; }
export class SecurityConfigurationError extends SecurityError {}
export class SecurityPolicyError extends SecurityError {}
export class SecurityPolicyDeniedError extends SecurityPolicyError {}
export class SecurityCapabilityError extends SecurityError {}
export class SecurityPostureError extends SecurityError {}
export class SecurityAdmissionError extends SecurityError {}
export class SecurityIncidentError extends SecurityError {}
export class SecurityAuditError extends SecurityError {}
export class SecurityClusterError extends SecurityError {}
export class SecurityCapacityError extends SecurityError {}
export class SecurityLifecycleError extends SecurityError {}
export class SecurityOperationAbortedError extends SecurityError {}

export default SecurityManager;
