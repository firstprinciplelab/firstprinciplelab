export type OperationKind = 'command' | 'query' | 'event' | 'stream';
export type DeliveryMode = 'best-effort' | 'at-most-once' | 'at-least-once' | 'request-ack';
export type DeliveryStateValue = 'notAdmitted' | 'queued' | 'written' | 'possiblyExecuted' | 'serverRejected' | 'acknowledged' | 'outcomeUnknown';
export type InstanceState = 'starting' | 'ready' | 'degraded' | 'draining' | 'stopped';
export type StorageDriver = 'memory' | 'redis' | 'rawmongo';
export type UnknownRecord = Record<string, unknown>;

export interface AuthorizationContract {
  permission?: string | null;
  policy?: string | null;
  tenantRequired?: boolean;
}

export interface OperationContract<Input = unknown, Output = unknown> {
  kind?: OperationKind;
  version?: string;
  description?: string;
  idempotent?: boolean;
  readOnly?: boolean;
  delivery?: DeliveryMode;
  timeoutMs?: number | string;
  transports?: string[];
  input?: unknown;
  output?: unknown;
  errors?: UnknownRecord[];
  authorization?: AuthorizationContract;
  retry?: ({ enabled?: boolean; maxAttempts?: number | null } & UnknownRecord);
  circuit?: UnknownRecord;
  bulkhead?: UnknownRecord;
  idempotency?: { required?: boolean; key?: string | null };
  partitionKey?: string | ((payload: Input) => string | null);
  tags?: string[];
  metadata?: UnknownRecord;
  /** Type-only input marker. */
  __input?: Input;
  /** Type-only output marker. */
  __output?: Output;
}

export interface ServiceDependency {
  service: string;
  version?: string;
  optional?: boolean;
}

export interface ServiceContract {
  name: string;
  version?: string;
  buildId?: string | null;
  description?: string;
  namespace?: string;
  dependencies?: Array<string | ServiceDependency>;
  operations: Record<string, OperationContract>;
  endpoints?: UnknownRecord;
  capabilities?: string[];
  tags?: string[];
  metadata?: UnknownRecord;
}

export interface CallOptions {
  transports?: string[];
  timeoutMs?: number;
  deadlineAt?: number;
  signal?: AbortSignal;
  idempotencyKey?: string;
  messageId?: string;
  requestId?: string;
  correlationId?: string;
  causationId?: string;
  tenantId?: string;
  principal?: unknown;
  partitionKey?: string;
  metadata?: UnknownRecord;
  preferLocal?: boolean;
  includeDegraded?: boolean;
  balancer?: string;
  maxAttempts?: number;
  retry?: boolean;
  transport?: string;
  allowTransportFallback?: boolean;
  allowEjectedFallback?: boolean;
  failClosedDiscovery?: boolean;
  sign?: boolean;
  sourceService?: string;
  traceparent?: string;
}

export interface ServiceEnvelope<Payload = unknown> {
  schema: 'rawnode.microservice.envelope/v1';
  id: string;
  messageId: string;
  attemptId: string;
  requestId: string;
  correlationId: string;
  causationId: string | null;
  service: string;
  serviceVersion: string;
  operation: string;
  operationVersion: string;
  kind: OperationKind;
  /** Compatibility alias for operationVersion. */
  version: string;
  contractHash: string | null;
  sourceService: string | null;
  tenantId: string | null;
  principal: unknown;
  idempotencyKey: string | null;
  attempt: number;
  createdAt: number;
  deadlineAt: number;
  expiresAt: number;
  traceparent: string;
  tracestate: string | null;
  baggage: unknown;
  replyTo: string | null;
  contentType: string;
  payload: Payload;
  metadata: Readonly<UnknownRecord>;
  signature: unknown;
}

export interface ServiceHandlerContext {
  envelope: ServiceEnvelope;
  service: ServiceDefinition;
  operation: OperationDefinition;
  transport: string | null;
  instance: ServiceInstance | null;
  signal: AbortSignal | null;
  container: unknown;
  app: unknown;
  metadata: UnknownRecord;
}

export type ServiceHandler<Input = unknown, Output = unknown> = (
  payload: Input,
  context: ServiceHandlerContext,
) => Output | Promise<Output>;

export class OperationDefinition<Input = unknown, Output = unknown> {
  constructor(name: string, input?: OperationContract<Input, Output>, service?: string | null);
  readonly name: string;
  readonly service: string | null;
  readonly kind: OperationKind;
  readonly version: string;
  readonly transports: readonly string[];
  readonly idempotent: boolean;
  readonly readOnly: boolean;
  readonly delivery: DeliveryMode;
  readonly timeoutMs: number;
  readonly authorization: Readonly<AuthorizationContract>;
  readonly retry: Readonly<{ enabled: boolean; maxAttempts: number | null } & UnknownRecord>;
  toJSON(): UnknownRecord;
}

export class ServiceDefinition {
  constructor(name: string, input: Omit<ServiceContract, 'name'>);
  readonly name: string;
  readonly version: string;
  readonly contractHash: string;
  readonly operations: ReadonlyMap<string, OperationDefinition>;
  operation(name: string): OperationDefinition | null;
  toJSON(): ServiceContract & { contractHash: string };
}

export class ContractRegistry {
  constructor(options?: UnknownRecord);
  register(definition: ServiceDefinition | ServiceContract, options?: UnknownRecord): ServiceDefinition;
  service(name: string, options?: UnknownRecord): ServiceDefinition;
  has(name: string): boolean;
  list(): ServiceDefinition[];
  manifest(): UnknownRecord;
  snapshot(): UnknownRecord;
  freeze(): this;
}

export class ContractCompatibilityAnalyzer {
  analyze(previous: ServiceDefinition | ServiceContract, next: ServiceDefinition | ServiceContract, options?: UnknownRecord): UnknownRecord;
}

export function defineOperation<Input = unknown, Output = unknown>(name: string, input?: OperationContract<Input, Output>): OperationDefinition<Input, Output>;
export function defineService(name: string, input: Omit<ServiceContract, 'name'>): ServiceDefinition;
export function createServiceEnvelope<Payload = unknown>(input: Partial<ServiceEnvelope<Payload>> & Pick<ServiceEnvelope<Payload>, 'service' | 'operation'>, options?: UnknownRecord): ServiceEnvelope<Payload>;
export function validateServiceEnvelope(envelope: ServiceEnvelope, options?: UnknownRecord): true;
export function envelopeSigningPayload(envelope: ServiceEnvelope, signatureOverride?: unknown): UnknownRecord;

export interface ServiceInstanceInput {
  service: string;
  instanceId: string;
  version?: string;
  contractHash?: string | null;
  buildId?: string | null;
  state?: InstanceState;
  namespace?: string;
  zone?: string | null;
  region?: string | null;
  weight?: number;
  endpoints?: UnknownRecord;
  capabilities?: string[];
  tags?: string[];
  metadata?: UnknownRecord;
  expiresAt?: number;
}

export class ServiceInstance {
  constructor(input: ServiceInstanceInput);
  readonly service: string;
  readonly instanceId: string;
  readonly state: InstanceState;
  readonly weight: number;
  endpoint(transport: string): unknown;
  supports(transport: string): boolean;
  live(now?: number): boolean;
  toJSON(): ServiceInstanceInput;
}

export interface ServiceRegistry {
  register(instance: ServiceInstance | ServiceInstanceInput, options?: UnknownRecord): Promise<ServiceInstance>;
  renew(service: string, instanceId: string, patch?: UnknownRecord, options?: UnknownRecord): Promise<ServiceInstance>;
  deregister(service: string, instanceId: string): Promise<boolean>;
  list(service: string, options?: UnknownRecord): Promise<ServiceInstance[]>;
  servicesList?(): Promise<string[]>;
  health(): UnknownRecord;
  close(): Promise<void>;
}

export class MemoryServiceRegistry implements ServiceRegistry {
  constructor(options?: UnknownRecord);
  register(instance: ServiceInstance | ServiceInstanceInput, options?: UnknownRecord): Promise<ServiceInstance>;
  renew(service: string, instanceId: string, patch?: UnknownRecord, options?: UnknownRecord): Promise<ServiceInstance>;
  deregister(service: string, instanceId: string): Promise<boolean>;
  list(service: string, options?: UnknownRecord): Promise<ServiceInstance[]>;
  servicesList(): Promise<string[]>;
  health(): UnknownRecord;
  close(): Promise<void>;
}
export class StaticServiceRegistry extends MemoryServiceRegistry { constructor(instances?: ServiceInstanceInput[], options?: UnknownRecord); }
export class RedisLeaseRegistry implements ServiceRegistry {
  constructor(redis: unknown, options?: UnknownRecord);
  register(instance: ServiceInstance | ServiceInstanceInput, options?: UnknownRecord): Promise<ServiceInstance>;
  renew(service: string, instanceId: string, patch?: UnknownRecord, options?: UnknownRecord): Promise<ServiceInstance>;
  deregister(service: string, instanceId: string): Promise<boolean>;
  list(service: string, options?: UnknownRecord): Promise<ServiceInstance[]>;
  servicesList(): Promise<string[]>;
  health(): UnknownRecord;
  close(): Promise<void>;
}
export class CompositeServiceRegistry implements ServiceRegistry {
  constructor(registries?: ServiceRegistry[], options?: UnknownRecord);
  register(instance: ServiceInstance | ServiceInstanceInput, options?: UnknownRecord): Promise<ServiceInstance>;
  renew(service: string, instanceId: string, patch?: UnknownRecord, options?: UnknownRecord): Promise<ServiceInstance>;
  deregister(service: string, instanceId: string): Promise<boolean>;
  list(service: string, options?: UnknownRecord): Promise<ServiceInstance[]>;
  health(): UnknownRecord;
  close(): Promise<void>;
}

export class ServiceDiscovery {
  constructor(registry: ServiceRegistry, options?: UnknownRecord);
  resolve(service: string, options?: UnknownRecord): Promise<ServiceInstance[]>;
  invalidate(service?: string): void;
  health(): UnknownRecord;
  close(): Promise<void>;
}
export class ServiceDefinitionLoader {
  constructor(options?: UnknownRecord);
  load(files?: string[], options?: UnknownRecord): Promise<UnknownRecord>;
  snapshot(): UnknownRecord;
}

export class EndpointSelector {
  constructor(options?: UnknownRecord);
  select(instances: ServiceInstance[], options?: UnknownRecord): ServiceInstance;
  begin(instance: ServiceInstance): { finish(result?: UnknownRecord): void };
  snapshot(): UnknownRecord;
}

export class Deadline {
  constructor(options?: { timeoutMs?: number; deadlineAt?: number; signal?: AbortSignal });
  readonly deadlineAt: number;
  readonly signal: AbortSignal;
  remainingMs(): number;
  throwIfExpired(): void;
  close(): void;
}
export class DeadlineScheduler {
  schedule(deadlineAt: number, callback: () => void): () => void;
  compact(): void;
  snapshot(): UnknownRecord;
  close(): void;
}
export function deadlineScheduler(): DeadlineScheduler;
export class RetryBudget { constructor(options?: UnknownRecord); take(cost?: number): boolean; snapshot(): UnknownRecord; }
export class RetryPolicy {
  constructor(options?: UnknownRecord);
  readonly maxAttempts: number;
  canRetry(error: unknown, context?: UnknownRecord): boolean;
  delay(attempt: number): number;
  wait(attempt: number, options?: UnknownRecord): Promise<number>;
  snapshot(): UnknownRecord;
}
export class CircuitBreaker {
  constructor(options?: UnknownRecord);
  allow(now?: number): true;
  record(result: UnknownRecord, now?: number): void;
  snapshot(now?: number): UnknownRecord;
  close(): void;
}
export class Bulkhead {
  constructor(options?: UnknownRecord);
  run<T>(work: (lease: { signal: AbortSignal | null; owner?: string | null; fencingToken?: number | null }) => Promise<T> | T, options?: UnknownRecord): Promise<T>;
  snapshot(): UnknownRecord;
  close(): void;
}
export class ResilienceManager {
  constructor(options?: UnknownRecord);
  readonly retry: RetryPolicy;
  key(service: string, operation: string, instanceId?: string): string;
  execute<T>(key: string, work: (lease: { signal: AbortSignal | null; owner?: string | null; fencingToken?: number | null }) => Promise<T> | T, options?: UnknownRecord): Promise<T>;
  snapshot(): UnknownRecord;
  close(): void;
}

export abstract class TransportAdapter {
  constructor(name: string, options?: UnknownRecord);
  readonly name: string;
  supports(instance: ServiceInstance): boolean;
  call(instance: ServiceInstance, envelope: ServiceEnvelope, options?: UnknownRecord): Promise<UnknownRecord>;
  health(): UnknownRecord;
  close(): Promise<void>;
}
export class LocalTransportAdapter extends TransportAdapter { constructor(options?: UnknownRecord); }
export class HttpTransportAdapter extends TransportAdapter { constructor(options?: UnknownRecord); }
export class RawNodeProtocolTransportAdapter extends TransportAdapter { constructor(name: 'tcp' | 'ws' | 'udp' | 'unified' | string, options?: UnknownRecord); }
export class EventTransportAdapter extends TransportAdapter { constructor(events: unknown, options?: UnknownRecord); prepare(options?: UnknownRecord): Promise<this>; setOutbox(outbox: unknown): this; }
export class TransportRegistry {
  register(adapter: TransportAdapter, options?: UnknownRecord): TransportAdapter;
  get(name: string): TransportAdapter | null;
  select(instance: ServiceInstance, preferred?: string[]): TransportAdapter;
  prepare(options?: UnknownRecord): Promise<this>;
  health(): UnknownRecord;
  freeze(): this;
  close(): Promise<void>;
}

export class MiddlewarePipeline {
  constructor(options?: UnknownRecord);
  compile(middleware: unknown[], destination: Function, options?: UnknownRecord): Function;
}
export class ServiceDispatcher {
  constructor(options?: UnknownRecord);
  register(service: string | ServiceDefinition, handlers: object | Function, options?: UnknownRecord): this;
  use(...middleware: unknown[]): this;
  useService(service: string, ...middleware: unknown[]): this;
  useOperation(service: string, operation: string, ...middleware: unknown[]): this;
  dispatch(envelope: ServiceEnvelope, native?: UnknownRecord): Promise<UnknownRecord>;
  snapshot(): UnknownRecord;
}
export class HttpServiceBridge { constructor(options?: UnknownRecord); attach(router: unknown, options?: UnknownRecord): UnknownRecord; }
export class ProtocolServiceBridge { constructor(options?: UnknownRecord); attach(input?: UnknownRecord): UnknownRecord; }

export class MicroserviceClient {
  constructor(service: string, options?: UnknownRecord);
  call<T = unknown>(operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  query<T = unknown>(operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  command<T = unknown>(operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  emit<T = unknown>(operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  proxy(): this & Record<string, (payload?: unknown, options?: CallOptions) => Promise<unknown>>;
}
export class ServiceClientFactory {
  constructor(options?: UnknownRecord);
  client(name: string, options?: UnknownRecord): MicroserviceClient & Record<string, (payload?: unknown, options?: CallOptions) => Promise<unknown>>;
  snapshot(): UnknownRecord;
}

export class ServiceTrustStore {
  constructor(keys?: UnknownRecord, options?: UnknownRecord);
  register(id: string, value: unknown, options?: UnknownRecord): this;
  resolve(id: string): unknown;
  snapshot(): UnknownRecord;
}
export class EnvelopeSigner {
  constructor(options?: UnknownRecord);
  sign<T extends ServiceEnvelope>(envelope: T): T;
  verify(envelope: ServiceEnvelope, options?: UnknownRecord): true;
  snapshot(): UnknownRecord;
}

export interface IdempotencyStore {
  run<T>(key: string, payload: unknown, work: (lease: { signal: AbortSignal | null; owner?: string | null; fencingToken?: number | null }) => Promise<T> | T, options?: UnknownRecord): Promise<T>;
  snapshot(): UnknownRecord;
  close(): Promise<void>;
}
export class MemoryIdempotencyStore implements IdempotencyStore { constructor(options?: UnknownRecord); run<T>(key: string, payload: unknown, work: (lease: { signal: AbortSignal | null; owner?: string | null; fencingToken?: number | null }) => Promise<T> | T, options?: UnknownRecord): Promise<T>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RedisIdempotencyStore implements IdempotencyStore { constructor(redis: unknown, options?: UnknownRecord); run<T>(key: string, payload: unknown, work: (lease: { signal: AbortSignal | null; owner?: string | null; fencingToken?: number | null }) => Promise<T> | T, options?: UnknownRecord): Promise<T>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RawMongoIdempotencyStore implements IdempotencyStore { constructor(database: unknown, options?: UnknownRecord); run<T>(key: string, payload: unknown, work: (lease: { signal: AbortSignal | null; owner?: string | null; fencingToken?: number | null }) => Promise<T> | T, options?: UnknownRecord): Promise<T>; snapshot(): UnknownRecord; close(): Promise<void>; }

export interface InboxStore {
  begin(id: string, metadata?: UnknownRecord): boolean | Promise<boolean>;
  get(id: string): unknown | Promise<unknown>;
  wait(id: string, options?: { deadlineAt?: number; signal?: AbortSignal }): unknown | Promise<unknown>;
  renew(id: string): boolean | Promise<boolean>;
  complete(id: string, result?: unknown): boolean | Promise<boolean>;
  fail(id: string, error?: unknown, options?: UnknownRecord): boolean | Promise<boolean>;
  snapshot(): UnknownRecord;
  close(): Promise<void>;
}
export class MemoryInbox implements InboxStore { constructor(options?: UnknownRecord); begin(id: string, metadata?: UnknownRecord): boolean; get(id: string): unknown; wait(id: string, options?: { deadlineAt?: number; signal?: AbortSignal }): Promise<unknown>; renew(id: string): boolean; complete(id: string, result?: unknown): boolean; fail(id: string, error?: unknown, options?: UnknownRecord): boolean; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RedisInbox implements InboxStore { constructor(redis: unknown, options?: UnknownRecord); begin(id: string, metadata?: UnknownRecord): Promise<boolean>; get(id: string): Promise<unknown>; wait(id: string, options?: { deadlineAt?: number; signal?: AbortSignal }): Promise<unknown>; renew(id: string): Promise<boolean>; complete(id: string, result?: unknown): Promise<boolean>; fail(id: string, error?: unknown, options?: UnknownRecord): Promise<boolean>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RawMongoInbox implements InboxStore { constructor(database: unknown, options?: UnknownRecord); begin(id: string, metadata?: UnknownRecord): Promise<boolean>; get(id: string): Promise<unknown>; wait(id: string, options?: { deadlineAt?: number; signal?: AbortSignal }): Promise<unknown>; renew(id: string): Promise<boolean>; complete(id: string, result?: unknown): Promise<boolean>; fail(id: string, error?: unknown, options?: UnknownRecord): Promise<boolean>; snapshot(): UnknownRecord; close(): Promise<void>; }

export interface DeadLetterStore {
  add(record: UnknownRecord): Promise<UnknownRecord>;
  get(id: string): Promise<UnknownRecord | null>;
  list(options?: UnknownRecord): Promise<UnknownRecord[]>;
  remove(id: string): Promise<boolean>;
  replay<T>(id: string, handler: (record: UnknownRecord) => Promise<T> | T): Promise<T | null>;
  snapshot(): UnknownRecord;
  close(): Promise<void>;
}
export class MemoryDeadLetterStore implements DeadLetterStore { constructor(options?: UnknownRecord); add(record: UnknownRecord): Promise<UnknownRecord>; get(id: string): Promise<UnknownRecord | null>; list(options?: UnknownRecord): Promise<UnknownRecord[]>; remove(id: string): Promise<boolean>; replay<T>(id: string, handler: (record: UnknownRecord) => Promise<T> | T): Promise<T | null>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RedisDeadLetterStore implements DeadLetterStore { constructor(redis: unknown, options?: UnknownRecord); add(record: UnknownRecord): Promise<UnknownRecord>; get(id: string): Promise<UnknownRecord | null>; list(options?: UnknownRecord): Promise<UnknownRecord[]>; remove(id: string): Promise<boolean>; replay<T>(id: string, handler: (record: UnknownRecord) => Promise<T> | T): Promise<T | null>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RawMongoDeadLetterStore implements DeadLetterStore { constructor(database: unknown, options?: UnknownRecord); add(record: UnknownRecord): Promise<UnknownRecord>; get(id: string): Promise<UnknownRecord | null>; list(options?: UnknownRecord): Promise<UnknownRecord[]>; remove(id: string): Promise<boolean>; replay<T>(id: string, handler: (record: UnknownRecord) => Promise<T> | T): Promise<T | null>; snapshot(): UnknownRecord; close(): Promise<void>; }

export interface SagaStep<Input = unknown, Result = unknown> {
  name: string;
  retries?: number;
  retryDelayMs?: number;
  timeoutMs?: number;
  execute(input: Input, context: unknown): Promise<Result> | Result;
  compensate?(result: Result, input: Input, context: unknown): Promise<void> | void;
}
export interface SagaContract<Input = unknown> { name: string; version?: string; description?: string; steps: SagaStep<Input>[]; }
export class SagaDefinition<Input = unknown> { constructor(name: string, input: Omit<SagaContract<Input>, 'name'>); readonly name: string; readonly version: string; readonly steps: readonly SagaStep<Input>[]; }
export function defineSaga<Input = unknown>(name: string, input: Omit<SagaContract<Input>, 'name'>): SagaDefinition<Input>;

export interface WorkflowStore {
  create(record: UnknownRecord): Promise<UnknownRecord>;
  get(id: string): Promise<UnknownRecord | null>;
  update(id: string, patch: UnknownRecord, options?: UnknownRecord): Promise<UnknownRecord | null>;
  claim?(id: string, owner: string, options?: UnknownRecord): Promise<UnknownRecord | null>;
  renewClaim?(id: string, owner: string, fencingToken: number, options?: UnknownRecord): Promise<boolean>;
  releaseClaim?(id: string, owner: string, fencingToken: number): Promise<boolean>;
  recoverable?(options?: UnknownRecord): Promise<UnknownRecord[]>;
  list(options?: UnknownRecord): Promise<UnknownRecord[]>;
  delete(id: string): Promise<boolean>;
  snapshot(): UnknownRecord;
  close(): Promise<void>;
}
export class MemoryWorkflowStore implements WorkflowStore { constructor(options?: UnknownRecord); create(record: UnknownRecord): Promise<UnknownRecord>; get(id: string): Promise<UnknownRecord | null>; update(id: string, patch: UnknownRecord, options?: UnknownRecord): Promise<UnknownRecord | null>; list(options?: UnknownRecord): Promise<UnknownRecord[]>; delete(id: string): Promise<boolean>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RedisWorkflowStore implements WorkflowStore { constructor(redis: unknown, options?: UnknownRecord); create(record: UnknownRecord): Promise<UnknownRecord>; get(id: string): Promise<UnknownRecord | null>; update(id: string, patch: UnknownRecord, options?: UnknownRecord): Promise<UnknownRecord | null>; list(options?: UnknownRecord): Promise<UnknownRecord[]>; delete(id: string): Promise<boolean>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class RawMongoWorkflowStore implements WorkflowStore { constructor(database: unknown, options?: UnknownRecord); create(record: UnknownRecord): Promise<UnknownRecord>; get(id: string): Promise<UnknownRecord | null>; update(id: string, patch: UnknownRecord, options?: UnknownRecord): Promise<UnknownRecord | null>; list(options?: UnknownRecord): Promise<UnknownRecord[]>; delete(id: string): Promise<boolean>; snapshot(): UnknownRecord; close(): Promise<void>; }
export class WorkflowEngine {
  constructor(options?: UnknownRecord);
  register(definition: SagaDefinition | SagaContract, options?: UnknownRecord): SagaDefinition;
  activate(): this;
  recoverNow(options?: UnknownRecord): Promise<UnknownRecord>;
  start<T = unknown>(name: string, input?: unknown, options?: UnknownRecord): Promise<T>;
  resume<T = unknown>(id: string, options?: UnknownRecord): Promise<T>;
  get(id: string): Promise<UnknownRecord | null>;
  list(options?: UnknownRecord): Promise<UnknownRecord[]>;
  snapshot(): UnknownRecord;
  close(): Promise<void>;
}

export class MicroserviceMetrics { constructor(options?: UnknownRecord); counter(name: string, labels?: UnknownRecord, amount?: number): void; gauge(name: string, labels?: UnknownRecord, value?: number): void; observe(name: string, labels?: UnknownRecord, value?: number): void; snapshot(): UnknownRecord; prometheus(): string; close(): void; }
export class FlightRecorder { constructor(options?: UnknownRecord); record(type: string, data?: UnknownRecord): UnknownRecord; list(options?: UnknownRecord): UnknownRecord[]; snapshot(): UnknownRecord; clear(): void; }
export class MicroserviceManifestCompiler { constructor(options?: UnknownRecord); compile(options?: UnknownRecord): Promise<UnknownRecord>; }
export class MicroserviceManifestManager { constructor(options?: UnknownRecord); build(options?: UnknownRecord): Promise<UnknownRecord>; verify(options?: UnknownRecord): Promise<UnknownRecord>; snapshot(): UnknownRecord; }
export class TopologyAnalyzer { constructor(options?: UnknownRecord); analyze(options?: UnknownRecord): Promise<UnknownRecord>; }
export class MicroserviceDoctor { constructor(options?: UnknownRecord); inspect(options?: UnknownRecord): Promise<UnknownRecord>; }
export class MicroserviceStudioManager { constructor(options?: UnknownRecord); snapshot(): UnknownRecord; topology(options?: UnknownRecord): Promise<UnknownRecord>; doctor(options?: UnknownRecord): Promise<UnknownRecord>; }
export class MicroserviceGenerator { constructor(options?: UnknownRecord); service(name: string, options?: UnknownRecord): Promise<UnknownRecord>; contract(name: string, options?: UnknownRecord): Promise<UnknownRecord>; workflow(name: string, options?: UnknownRecord): Promise<UnknownRecord>; }

export class MicroserviceConfiguration {
  constructor(input?: UnknownRecord);
  readonly profile: Readonly<UnknownRecord>;
  get(path: string, fallback?: unknown): unknown;
  toJSON(): Readonly<UnknownRecord>;
  snapshot(): Readonly<UnknownRecord>;
}

export class ServiceHost { constructor(options?: UnknownRecord); attach(input?: UnknownRecord): UnknownRecord; start(options?: UnknownRecord): Promise<this>; beginDrain(options?: UnknownRecord): Promise<UnknownRecord>; health(): UnknownRecord; close(options?: UnknownRecord): Promise<UnknownRecord>; }

export class MicroserviceManager {
  constructor(options?: UnknownRecord);
  readonly state: string;
  readonly configuration: MicroserviceConfiguration;
  readonly contracts: ContractRegistry;
  readonly registry: ServiceRegistry;
  readonly discovery: ServiceDiscovery;
  readonly transports: TransportRegistry;
  readonly workflows: WorkflowEngine;
  prepare(options?: UnknownRecord): Promise<this>;
  start(options?: UnknownRecord): Promise<this>;
  registerService(definition: ServiceDefinition | ServiceContract, handlers?: object | Function, options?: UnknownRecord): ServiceDefinition;
  registerSaga(definition: SagaDefinition | SagaContract, options?: UnknownRecord): SagaDefinition;
  client(name: string, options?: UnknownRecord): MicroserviceClient & Record<string, (payload?: unknown, options?: CallOptions) => Promise<unknown>>;
  call<T = unknown>(service: string, operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  query<T = unknown>(service: string, operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  command<T = unknown>(service: string, operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  emitEvent<T = unknown>(service: string, operation: string, payload?: unknown, options?: CallOptions): Promise<T>;
  workflow<T = unknown>(name: string, input?: unknown, options?: UnknownRecord): Promise<T>;
  topology(options?: UnknownRecord): Promise<UnknownRecord>;
  doctor(options?: UnknownRecord): Promise<UnknownRecord>;
  manifest(options?: UnknownRecord): Promise<UnknownRecord>;
  verifyManifest(options?: UnknownRecord): Promise<UnknownRecord>;
  health(): UnknownRecord;
  readiness(): UnknownRecord;
  liveness(): UnknownRecord;
  snapshot(): UnknownRecord;
  prometheus(): string;
  drain(options?: UnknownRecord): Promise<UnknownRecord>;
  close(options?: UnknownRecord): Promise<UnknownRecord>;
}

export class MicroserviceServiceProvider {
  constructor(app: unknown);
  register(): this;
  boot(): Promise<this>;
  teardown(): Promise<void>;
}

export class MicroserviceError extends Error { code: string; status: number; retryable: boolean; expose: boolean; details: UnknownRecord; }
export class MicroserviceConfigurationError extends MicroserviceError {}
export class ContractViolationError extends MicroserviceError {}
export class ServiceNotFoundError extends MicroserviceError {}
export class OperationNotFoundError extends MicroserviceError {}
export class DiscoveryError extends MicroserviceError {}
export class TransportError extends MicroserviceError {}
export class DeadlineExceededError extends MicroserviceError {}
export class CircuitOpenError extends MicroserviceError {}
export class BulkheadRejectedError extends MicroserviceError {}
export class IdempotencyConflictError extends MicroserviceError {}
export class SignatureVerificationError extends MicroserviceError {}
export class AuthorizationError extends MicroserviceError {}
export class DeliveryUncertainError extends MicroserviceError {}

export interface DeliveryPolicy {
  readonly mode: DeliveryMode;
  readonly inbox: boolean;
  readonly awaitDuplicate: boolean;
  readonly returnPreviousResult: boolean;
  readonly requiresAcknowledgement: boolean;
  readonly retainFailure: boolean;
  readonly retryBeforeWrite: boolean;
  readonly retryAfterWrite: boolean;
}
export const DELIVERY_POLICIES: Readonly<Record<DeliveryMode, DeliveryPolicy>>;
export function deliveryPolicy(mode?: DeliveryMode): DeliveryPolicy;
export const resolveDeliveryPolicy: typeof deliveryPolicy;
export function canRetryDelivery(mode: DeliveryMode, error: unknown, context?: UnknownRecord): boolean;
export function assertDeliveryAcknowledged<T>(mode: DeliveryMode, result: T, context?: UnknownRecord): T;

export class SemanticProfileEnforcer {
  constructor(profile?: string | UnknownRecord, options?: UnknownRecord);
  validateEnvelope(envelope: ServiceEnvelope, service: ServiceDefinition, operation: OperationDefinition, options?: UnknownRecord): true;
  requiresSignature(options?: { remote?: boolean }): boolean;
  shouldSign(options?: { remote?: boolean; sign?: boolean }): boolean;
  discoveryOptions(options?: UnknownRecord): UnknownRecord;
  allowTransportFallback(options?: UnknownRecord): boolean;
  retryContext(context?: UnknownRecord): UnknownRecord;
  snapshot(): UnknownRecord;
}
export { SemanticProfileEnforcer as ProfileEnforcer };

export const RAWNODE_MICROSERVICE_VERSION: '1.1.0';
export const RAWNODE_MICROSERVICE_API_LEVEL: 1;
export const RAWNODE_MICROSERVICE_CONTRACT_LEVEL: 1;
export const RAWNODE_MICROSERVICE_ENVELOPE_VERSION: 1;

export const OPERATION_KINDS: readonly OperationKind[];
export const DELIVERY_MODES: readonly DeliveryMode[];
export const SERVICE_INSTANCE_STATES: readonly InstanceState[];
export const SERVICE_ENVELOPE_SCHEMA: 'rawnode.microservice.envelope/v1';
export const SERVICE_ENVELOPE_BYTES: symbol;
export const DeliveryState: Readonly<Record<string, DeliveryStateValue>>;
export const MICROSERVICE_STATES: Readonly<Record<string, string>>;
export const MICROSERVICE_COMPATIBILITY_PROFILES: Readonly<Record<string, UnknownRecord>>;
export function resolveMicroserviceCompatibilityProfile(profile?: string | UnknownRecord, overrides?: UnknownRecord): Readonly<UnknownRecord>;

export default MicroserviceManager;
