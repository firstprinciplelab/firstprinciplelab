/** RawNode Console enterprise runtime. Zero runtime dependencies. */

export type ConsoleProfileName = 'compat' | 'enterprise' | 'production' | 'strict';
export type ConsoleOutputFormat = 'auto' | 'ansi' | 'plain' | 'json' | 'jsonl' | 'prometheus';
export type CommandBootProfile = 'none' | 'environment' | 'config' | 'application' | 'full';
export type CommandExitStatus = 'success' | 'failure' | 'usage' | 'configuration' | 'unavailable' | 'denied' | 'partial' | 'internal' | 'timeout' | 'interrupted' | 'terminated';
export type CommandMiddleware = (context: CommandContext, next: () => Promise<unknown>) => unknown | Promise<unknown>;

export interface ConsoleBootIntent {
  readonly runtime: 'console';
  readonly command: string;
  readonly profile: CommandBootProfile;
  readonly allowTransportStart: boolean;
  readonly correlationId: string | null;
  readonly tenant: string | null;
  readonly startedAt: number;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export interface ConsoleBootIntentInput {
  command?: string;
  profile?: CommandBootProfile | string;
  allowTransportStart?: boolean;
  correlationId?: string | null;
  tenant?: string | null;
  startedAt?: number;
  metadata?: Record<string, unknown>;
}

export const CONSOLE_BOOT_STORAGE: symbol;
export const CONSOLE_BOOT_INTENT: symbol;
export const CONSOLE_TRANSPORT_BOUNDARY: symbol;
export function installConsoleTransportBoundary(): boolean;
export function normalizeConsoleBootIntent(input?: ConsoleBootIntentInput): ConsoleBootIntent;
export function runWithConsoleBootIntent<T>(intent: ConsoleBootIntentInput, callback: () => T): T;
export function currentConsoleBootIntent(app?: unknown): ConsoleBootIntent | null;
export function isConsoleInvocation(app?: unknown): boolean;
export function allowsTransportAutoStart(app?: unknown): boolean;
export function allowsTransportStart(app?: unknown): boolean;
export function assertTransportStartAllowed(app?: unknown, operation?: string): true;
export function runWithConsoleTransportStartPermission<T>(
  app: unknown,
  callback: () => T,
  options?: { operation?: string },
): T;

export interface CommandMetadata {
  name: string;
  signature: string;
  description: string;
  namespace: string;
  aliases: readonly string[];
  hidden: boolean;
  deprecated: boolean | string;
  examples: readonly string[];
  middleware: readonly CommandMiddleware[];
  boot: CommandBootProfile;
  requires: readonly string[];
  optional: readonly string[];
  sensitiveOptions: readonly string[];
  outputFormats: readonly string[];
  environments: readonly string[];
  destructive: boolean;
  lock: unknown;
  timeoutMs: number;
  invocation: string;
  input: Readonly<Record<string, unknown>>;
  owner: string | null;
  source: unknown;
  registrationSource: string;
  binding: string | null;
  modulePath: string | null;
  exportName: string | null;
  priority: number;
  remoteAllowed: boolean;
  tags: readonly string[];
  registeredAt: string;
  metadata: Readonly<Record<string, unknown>>;
}

export interface CommandRegistryEntry {
  kind: 'class' | 'instance' | 'function' | 'binding' | 'module';
  source: unknown;
  meta: CommandMetadata;
  owner?: string;
  registration?: string;
  sourceFile?: string | null;
  exportName?: string | null;
  priority?: number;
  registeredAt?: string;
}

export interface CommandResultShape<T = unknown> {
  ok: boolean;
  status: CommandExitStatus | string;
  exitCode: number;
  data: T | null;
  message: string | null;
  warnings: readonly unknown[];
  diagnostics: Readonly<Record<string, unknown>> | null;
  command: string | null;
  correlationId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  output?: unknown;
}

export const COMMAND_TAG: 'console.command';
export const ExitCode: Readonly<Record<string, number>>;
export function normalizeExitCode(value: unknown, fallback?: number): number;
export function exitStatus(exitCode: number): CommandExitStatus | string;

export class CommandResult<T = unknown> implements CommandResultShape<T> {
  constructor(input?: Partial<CommandResultShape<T>>);
  readonly ok: boolean;
  readonly status: CommandExitStatus | string;
  readonly exitCode: number;
  readonly data: T | null;
  readonly message: string | null;
  readonly warnings: readonly unknown[];
  readonly diagnostics: Readonly<Record<string, unknown>> | null;
  readonly command: string | null;
  readonly correlationId: string | null;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly durationMs: number | null;
  readonly output?: unknown;
  toJSON(): CommandResultShape<T>;
}
export function normalizeCommandResult<T = unknown>(value: unknown, options?: Record<string, unknown>): CommandResult<T>;

export class CommandDescriptor implements CommandMetadata {
  constructor(input: Partial<CommandMetadata> & { name?: string; signature?: string });
  readonly name: string;
  readonly signature: string;
  readonly description: string;
  readonly namespace: string;
  readonly aliases: readonly string[];
  readonly hidden: boolean;
  readonly deprecated: boolean | string;
  readonly examples: readonly string[];
  readonly middleware: readonly CommandMiddleware[];
  readonly boot: CommandBootProfile;
  readonly requires: readonly string[];
  readonly optional: readonly string[];
  readonly sensitiveOptions: readonly string[];
  readonly outputFormats: readonly string[];
  readonly environments: readonly string[];
  readonly destructive: boolean;
  readonly lock: unknown;
  readonly timeoutMs: number;
  readonly invocation: string;
  readonly input: Readonly<Record<string, unknown>>;
  readonly owner: string | null;
  readonly source: unknown;
  readonly registrationSource: string;
  readonly binding: string | null;
  readonly modulePath: string | null;
  readonly exportName: string | null;
  readonly priority: number;
  readonly remoteAllowed: boolean;
  readonly tags: readonly string[];
  readonly registeredAt: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  toJSON(): CommandMetadata;
}

export class CommandDefinitionBuilder {
  constructor(name?: string);
  static command(name: string): CommandDefinitionBuilder;
  static define(name: string): CommandDefinitionBuilder;
  name(value: string): this;
  signature(value: string): this;
  describe(value: string): this;
  description(value: string): this;
  namespace(value: string): this;
  alias(...values: (string | readonly string[])[]): this;
  aliases(...values: (string | readonly string[])[]): this;
  hidden(value?: boolean): this;
  deprecated(message?: boolean | string): this;
  owner(value: string | null): this;
  priority(value: number): this;
  boot(value: CommandBootProfile): this;
  require(...services: (string | readonly string[])[]): this;
  requires(...services: (string | readonly string[])[]): this;
  optional(...services: (string | readonly string[])[]): this;
  through(...values: (CommandMiddleware | string | readonly (CommandMiddleware | string)[])[]): this;
  middleware(...values: (CommandMiddleware | string | readonly (CommandMiddleware | string)[])[]): this;
  example(...values: (string | readonly string[])[]): this;
  examples(...values: (string | readonly string[])[]): this;
  formats(...values: (ConsoleOutputFormat | string | readonly string[])[]): this;
  sensitive(...values: (string | readonly string[])[]): this;
  destructive(value?: boolean): this;
  lock(value?: unknown): this;
  timeout(milliseconds: number): this;
  invocation(value: string): this;
  environments(...values: (string | readonly string[])[]): this;
  tags(...values: (string | readonly string[])[]): this;
  remote(value?: boolean): this;
  input(options?: Record<string, unknown>): this;
  meta(value?: Record<string, unknown>): this;
  binding(key: string): this;
  module(path: string, exportName?: string): this;
  handler(value: (...args: any[]) => unknown): this;
  build(overrides?: Partial<CommandMetadata> & Record<string, unknown>): CommandDescriptor;
  toJSON(): CommandMetadata;
}
export function defineCommand(signature: string): CommandDefinitionBuilder;

export interface CompiledArgumentDefinition {
  name: string;
  required: boolean;
  variadic: boolean;
  oneOrMore: boolean;
  defaultValue?: unknown;
  description?: string;
}
export interface CompiledOptionDefinition {
  name: string;
  aliases: readonly string[];
  acceptsValue: boolean;
  valueRequired: boolean;
  repeatable: boolean;
  negatable: boolean;
  defaultValue?: unknown;
  description?: string;
}
export class SignatureDefinition {
  readonly raw: string;
  readonly name: string;
  readonly arguments: readonly CompiledArgumentDefinition[];
  readonly options: readonly CompiledOptionDefinition[];
  toJSON(): Record<string, unknown>;
}
export class SignatureCompiler {
  constructor(options?: Record<string, unknown>);
  compile(signature: string): SignatureDefinition;
}
export function compileSignature(signature: string, options?: Record<string, unknown>): SignatureDefinition;

export class ArgvTokenizer {
  constructor(options?: Record<string, unknown>);
  tokenize(argv?: readonly string[]): { command: string | null; positionals: string[]; options: Record<string, unknown>; raw: string[] };
}
export const GLOBAL_OPTIONS: Readonly<Record<string, unknown>>;

export class CommandInput {
  constructor(definition?: SignatureDefinition | string | null, argv?: readonly string[], options?: Record<string, unknown>);
  readonly commandName: string | null;
  readonly raw: readonly string[];
  argument<T = unknown>(name: string, fallback?: T): T;
  option<T = unknown>(name: string, fallback?: T): T;
  hasOption(name: string): boolean;
  arguments(): Readonly<Record<string, unknown>>;
  options(): Readonly<Record<string, unknown>>;
  toJSON(): Record<string, unknown>;
}

export class Command {
  constructor(app?: unknown);
  app: any;
  signature: string;
  description: string;
  args: Record<string, unknown>;
  flags: Record<string, unknown>;
  input?: CommandInput;
  context?: CommandContext;
  parse(inputArgs: string[]): boolean;
  argument<T = unknown>(key: string, fallback?: T): T;
  option<T = unknown>(key: string, fallback?: T): T;
  hasOption(key: string): boolean;
  ask(question: string, defaultValue?: string): Promise<string>;
  secret(question: string, options?: Record<string, unknown>): Promise<string>;
  confirm(question: string, defaultValue?: boolean): Promise<boolean>;
  select<T = string>(question: string, choices: readonly T[]): Promise<T>;
  setVerbosity(options?: { quiet?: boolean; verbose?: boolean | number }): this;
  line(message?: unknown): this;
  info(message: unknown): this;
  success(message: unknown): this;
  warning(message: unknown): this;
  error(message: unknown): this;
  critical(message: unknown): this;
  debug(message: unknown): this;
  section(message: unknown): this;
  table(headers: readonly unknown[], rows: readonly unknown[][]): this;
  progress(total: number, options?: Record<string, unknown>): unknown;
  handle(...args: any[]): unknown | Promise<unknown>;
}

export class CommandRegistry {
  constructor(app?: unknown, options?: Record<string, unknown>);
  readonly size: number;
  readonly state: string;
  readonly revision: number;
  readonly finalized: boolean;
  readonly frozen: boolean;
  setApplication(app: unknown): this;
  add(command: unknown, options?: Record<string, unknown>): this;
  addMany(commands?: readonly unknown[]): this;
  addBinding(binding: string, options?: Record<string, unknown>): this;
  addModule(modulePath: string, options?: Record<string, unknown>): this;
  remove(nameOrAlias: string): boolean;
  has(nameOrAlias: string): boolean;
  resolveName(nameOrAlias: string): string | null;
  get(nameOrAlias: string): CommandRegistryEntry | null;
  list(options?: { includeHidden?: boolean }): CommandMetadata[];
  groups(options?: { includeHidden?: boolean }): Record<string, CommandMetadata[]>;
  resolve(nameOrAlias: string, app?: unknown): unknown;
  resolveAsync(nameOrAlias: string, app?: unknown): Promise<unknown>;
  parse(nameOrAlias: string, inputArgs?: string[], app?: unknown): unknown;
  discover(directory: string, options?: Record<string, unknown>): Promise<this>;
  syncFromContainer(app?: unknown, options?: Record<string, unknown>): Promise<this>;
  finalize(options?: Record<string, unknown>): Promise<this>;
  freeze(): this;
  inspect(nameOrAlias: string): Record<string, unknown> | null;
  why(nameOrAlias: string): Record<string, unknown>;
  diagnostics(): Record<string, unknown>;
}

export class ConsoleConfiguration {
  constructor(input?: Record<string, unknown>, options?: { root?: string });
  readonly profile: Readonly<Record<string, unknown>>;
  readonly value: Readonly<Record<string, unknown>>;
  get<T = unknown>(key?: string, fallback?: T): T;
  toJSON(): Readonly<Record<string, unknown>>;
  static fromApplication(app: unknown, overrides?: Record<string, unknown>): ConsoleConfiguration;
}
export const CONSOLE_DEFAULTS: Readonly<Record<string, unknown>>;

export class ConsoleIO {
  constructor(options?: Record<string, unknown>);
  readonly format: ConsoleOutputFormat | string;
  line(value?: unknown): Promise<void> | void;
  info(value: unknown): Promise<void> | void;
  success(value: unknown): Promise<void> | void;
  warning(value: unknown): Promise<void> | void;
  error(value: unknown): Promise<void> | void;
  debug(value: unknown): Promise<void> | void;
  write(value: unknown): Promise<void> | void;
  writeError(value: unknown): Promise<void> | void;
  table(headers: readonly unknown[], rows: readonly unknown[][], options?: Record<string, unknown>): Promise<void> | void;
  ask(question: string, defaultValue?: string): Promise<string>;
  secret(question: string, options?: Record<string, unknown>): Promise<string>;
  confirm(question: string, defaultValue?: boolean): Promise<boolean>;
  select<T = string>(question: string, choices: readonly T[]): Promise<T>;
  flush(): Promise<void>;
  snapshot(): Record<string, unknown>;
}
export function stripAnsi(value: unknown): string;
export function visibleLength(value: unknown): number;
export function visibleWidth(value: unknown): number;
export function padEndVisible(value: unknown, width: number, fill?: string): string;
export function stringifySafe(value: unknown, spacing?: number): string;


export class TerminalCapabilities {
  constructor(stream?: unknown, options?: Record<string, unknown>);
  readonly isTTY: boolean;
  readonly columns: number;
  readonly rows: number;
  readonly colorLevel: number;
  readonly unicode: boolean;
  toJSON(): Record<string, unknown>;
}
export function resolveColorLevel(stream?: unknown, options?: Record<string, unknown>): number;
export function sanitizeTerminal(value: unknown): string;

export class OutputCapture {
  constructor(options?: Record<string, unknown>);
  push(channel: 'stdout' | 'stderr' | string, buffer: unknown): void;
  run<T>(callback: () => T | Promise<T>): Promise<T>;
  snapshot(): { stdout: string; stderr: string; bytes: number; truncated: boolean };
}
export function writeUncaptured(channel: 'stdout' | 'stderr' | string, value: unknown): void;

export class BoundedMemoryOutput {
  constructor(options?: Record<string, unknown>);
  readonly bytes: number;
  readonly truncated: boolean;
  write(value: unknown): boolean;
  text(): string;
  snapshot(): { text: string; bytes: number; truncated: boolean; maximumBytes: number };
  clear(): this;
}
export function createMemoryOutput(options?: Record<string, unknown>): BoundedMemoryOutput;

export class CommandContext {
  constructor(input?: Record<string, unknown>);
  readonly app: any;
  readonly container: any;
  readonly command: CommandMetadata | null;
  readonly input: CommandInput;
  readonly io: ConsoleIO;
  readonly signal: AbortSignal;
  readonly correlationId: string;
  readonly tenant: unknown;
  readonly environment: string;
  progress(payload: unknown): unknown;
  throwIfAborted(): void;
  toJSON(): Record<string, unknown>;
}

export class CommandInvoker {
  constructor(options?: Record<string, unknown>);
  createInput(descriptor: CommandMetadata, argv?: readonly string[], options?: Record<string, unknown>): CommandInput;
  invoke(command: unknown, context: CommandContext, options?: Record<string, unknown>): Promise<unknown>;
}

export class CommandPipeline {
  constructor(options?: Record<string, unknown>);
  compile(middleware: readonly (CommandMiddleware | string | object)[], destination: (context: CommandContext) => unknown): (context: CommandContext) => Promise<unknown>;
}
export function environmentPolicyMiddleware(allowed?: readonly string[]): CommandMiddleware;
export function requiredServicesMiddleware(required?: readonly string[], optional?: readonly string[]): CommandMiddleware;
export function confirmationMiddleware(options?: Record<string, unknown>): CommandMiddleware;
export function lockMiddleware(options?: Record<string, unknown>): CommandMiddleware;

export class BootProfileResolver {
  constructor(options?: {
    application?: unknown;
    app?: unknown;
    createApplication?: (options?: Record<string, unknown>) => unknown | Promise<unknown>;
    defaultProfile?: CommandBootProfile;
    profiles?: Record<string, unknown>;
    suppressTransportAutoStart?: boolean;
    [key: string]: unknown;
  });
  readonly suppressTransportAutoStart: boolean;
  profileFor(descriptor?: Partial<CommandMetadata> | null): CommandBootProfile;
  requirementsFor(descriptor?: Partial<CommandMetadata> | null): {
    profile: CommandBootProfile;
    requires: readonly string[];
    optional: readonly string[];
  };
  intentFor(descriptor?: Partial<CommandMetadata> | null, options?: Record<string, unknown>): ConsoleBootIntentInput;
  applicationInstance(options?: Record<string, unknown>): Promise<unknown>;
  boot(descriptor?: Partial<CommandMetadata> | null, options?: Record<string, unknown>): Promise<unknown>;
  run<T>(
    descriptor: Partial<CommandMetadata> | null | undefined,
    options: Record<string, unknown> | undefined,
    callback: (app: unknown) => T | Promise<T>,
  ): Promise<T>;
  shutdown(options?: Record<string, unknown>): Promise<void>;
}
export function bootProfileMiddleware(resolver?: BootProfileResolver | null): CommandMiddleware;

export class EnforceEnvironmentPolicy {
  constructor(environments?: readonly string[]);
  handle(context: CommandContext, next: () => Promise<unknown>): Promise<unknown>;
}
export class ConfirmDestructiveOperation {
  constructor(options?: Record<string, unknown>);
  handle(context: CommandContext, next: () => Promise<unknown>): Promise<unknown>;
}
export class AcquireCommandLock {
  constructor(options?: Record<string, unknown>);
  handle(context: CommandContext, next: () => Promise<unknown>): Promise<unknown>;
}
export class EnforceRequiredServices {
  constructor(required?: readonly string[], optional?: readonly string[]);
  handle(context: CommandContext, next: () => Promise<unknown>): Promise<unknown>;
}
export class ResolveBootProfile {
  constructor(options?: Record<string, unknown>);
  handle(context: CommandContext, next: () => Promise<unknown>): Promise<unknown>;
}

export class CommandRunner {
  constructor(options?: Record<string, unknown>);
  run(command: string | readonly string[], options?: Record<string, unknown>): Promise<CommandResult>;
}
export class ConsoleManager {
  constructor(app?: unknown, options?: Record<string, unknown>);
  readonly registry: CommandRegistry;
  readonly configuration: ConsoleConfiguration;
  run(command: string | readonly string[], options?: Record<string, unknown>): Promise<CommandResult>;
  finalize(options?: Record<string, unknown>): Promise<this>;
  health(): Record<string, unknown>;
  close(): Promise<void>;
}
export class Kernel {
  constructor(app?: unknown, options?: Record<string, unknown>);
  commands: unknown[];
  registry: CommandRegistry;
  register(command: unknown, options?: Record<string, unknown>): this;
  loadCommandsFrom(directory: string): Promise<this>;
  handle(argv?: string[], options?: Record<string, unknown>): Promise<CommandResult | undefined>;
  printHelp(options?: Record<string, unknown>): unknown;
}
export function normalizeArgv(argv?: string[]): string[];

export class ConsoleServiceProvider {
  static dependencies: readonly string[];
  static priority: number;
  constructor(app: unknown);
  register(): void | Promise<void>;
  boot(): void | Promise<void>;
  teardown(): void | Promise<void>;
}

export class Deadline {
  constructor(timeoutMs?: number, options?: Record<string, unknown>);
  readonly signal: AbortSignal;
  readonly expired: boolean;
  remaining(): number;
  throwIfExpired(): void;
  close(): void;
}
export class SignalManager {
  constructor(options?: Record<string, unknown>);
  readonly signal: AbortSignal;
  install(): this;
  close(): void;
}
export function linkAbortSignals(signals?: readonly (AbortSignal | null | undefined)[]): { signal: AbortSignal; dispose(): void };


export class ProcessExitSignal extends Error {
  readonly code: number;
  constructor(code?: number);
}
export class ProcessExitGuard {
  constructor(options?: Record<string, unknown>);
  start(): this;
  stop(): this;
  run<T>(callback: () => T | Promise<T>): Promise<T>;
}
export class LocalMutex {
  readonly key: string;
  readonly released: boolean;
  release(): void;
  static acquire(key: string, options?: Record<string, unknown>): Promise<LocalMutex>;
}

export class CommandManifest {
  constructor(input?: Record<string, unknown>);
  static fromRegistry(registry: CommandRegistry, options?: Record<string, unknown>): CommandManifest;
  static fromFile(file: string, options?: Record<string, unknown>): Promise<CommandManifest>;
  write(file: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  verify(options?: Record<string, unknown>): Promise<boolean>;
  toJSON(): Record<string, unknown>;
}

export class PathPolicy {
  constructor(root: string, options?: Record<string, unknown>);
  resolve(candidate: string): Promise<string>;
  assert(candidate: string): Promise<string>;
}
export class AtomicWriter {
  constructor(options?: Record<string, unknown>);
  write(file: string, data: string | Uint8Array, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class GenerationManager {
  constructor(options?: Record<string, unknown>);
  plan(nameOrOptions?: string | Record<string, unknown>, options?: Record<string, unknown>): GenerationPlan;
  transaction(options?: Record<string, unknown>): GenerationTransaction;
  render(stub: string, data?: Record<string, unknown>): string;
  registerStub(name: string, renderer: string | ((data: Record<string, unknown>) => string), options?: Record<string, unknown>): this;
  path(relative: string): string;
  write(plan: GenerationPlan, relative: string, content: string | Uint8Array, options?: Record<string, unknown>): GenerationPlan;
  remove(plan: GenerationPlan, relative: string, options?: Record<string, unknown>): GenerationPlan;
}

export class GenerationPlan {
  constructor(rootOrOptions?: string | Record<string, unknown>, options?: Record<string, unknown>);
  readonly count: number;
  write(path: string, content: string | Uint8Array, options?: Record<string, unknown>): this;
  remove(path: string, options?: Record<string, unknown>): this;
  delete(path: string, options?: Record<string, unknown>): this;
  inspect(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  execute(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class GenerationTransaction {
  constructor(options?: Record<string, unknown>);
  execute(plan: GenerationPlan | readonly unknown[], options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  rollback(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class StubRegistry {
  constructor(options?: Record<string, unknown>);
  register(name: string, value: string | ((context: unknown) => string), options?: Record<string, unknown>): this;
  has(name: string): boolean;
  render(name: string, context?: Record<string, unknown>): string;
  names(): string[];
  freeze(): this;
}
export class DiffRenderer {
  render(before: string, after: string, options?: Record<string, unknown>): string;
}
export function renderUnifiedDiff(before: string, after: string, options?: Record<string, unknown>): string;

export class CronExpression {
  constructor(expression?: string);
  matches(date?: Date): boolean;
  next(after?: Date, options?: Record<string, unknown>): Date | null;
}
export class ScheduledCommand {
  constructor(commandOrCallback: string | ((context: unknown) => unknown), expression?: string, options?: Record<string, unknown>);
  name(value: string): this;
  cron(value: string): this;
  everyMinute(): this;
  everyFiveMinutes(): this;
  hourly(): this;
  daily(): this;
  dailyAt(time: string): this;
  environments(...values: string[]): this;
  withoutOverlapping(value?: boolean): this;
  onOneServer(value?: boolean): this;
  due(date?: Date, context?: Record<string, unknown>): boolean;
}
export class Schedule {
  constructor(options?: Record<string, unknown>);
  command(name: string, args?: readonly string[] | Record<string, unknown>): ScheduledCommand;
  call(callback: (context: unknown) => unknown, args?: Record<string, unknown>): ScheduledCommand;
  all(): ScheduledCommand[];
  find(name: string): ScheduledCommand | null;
}
export class SchedulerRuntime {
  constructor(options?: Record<string, unknown>);
  runDue(date?: Date, options?: Record<string, unknown>): Promise<unknown[]>;
  start(options?: Record<string, unknown>): this;
  stop(): Promise<void>;
  snapshot(): Record<string, unknown>;
}

export class ConsoleExtensionRegistry {
  constructor(options?: Record<string, unknown>);
  register(name: string, extension: unknown, options?: Record<string, unknown>): this;
  get(name: string): unknown;
  list(): unknown[];
  freeze(): this;
}
export class RecipeRegistry {
  constructor(options?: Record<string, unknown>);
  register(name: string, recipe: unknown, options?: Record<string, unknown>): this;
  get(name: string): unknown;
  list(): unknown[];
  freeze(): this;
}
export class RecipeRunner {
  constructor(options?: Record<string, unknown>);
  run(name: string, options?: Record<string, unknown>): Promise<CommandResult>;
}
export class CommandProgressBus {
  constructor(options?: Record<string, unknown>);
  publish(event: unknown): unknown;
  history(options?: Record<string, unknown>): unknown[];
  subscribe(callback: (event: unknown) => void): () => void;
  close(): Promise<void>;
}
export class TenantCommandRunner {
  constructor(options?: Record<string, unknown>);
  run(command: string | readonly string[], tenants: readonly unknown[], options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export class MessageCatalog {
  constructor(options?: Record<string, unknown>);
  add(locale: string, messages: Record<string, string>): this;
  get(key: string, parameters?: Record<string, unknown>, locale?: string): string;
}
export class ConsoleControlPlane {
  constructor(options?: Record<string, unknown>);
  execute(request: Record<string, unknown>, context?: Record<string, unknown>): Promise<CommandResult>;
  status(): Record<string, unknown>;
  close(): void;
}

export class ConsoleLauncher {
  constructor(options?: Record<string, unknown>);
  run(argv?: readonly string[], options?: Record<string, unknown>): Promise<CommandResult>;
}
export function requestedCommand(argv?: readonly string[]): string;
export function runConsole(options?: Record<string, unknown>): Promise<CommandResult>;

export const CONSOLE_COMPATIBILITY_PROFILES: Readonly<Record<ConsoleProfileName, Readonly<Record<string, unknown>>>>;
export function resolveConsoleCompatibilityProfile(profile?: ConsoleProfileName | Record<string, unknown>, overrides?: Record<string, unknown>): Readonly<Record<string, unknown>>;
export const CORE_COMMANDS: readonly unknown[];
export const CONSOLE_COMMAND_CATALOG: readonly Readonly<Record<string, unknown>>[];

export class EnvDocument {
  constructor(source?: string, options?: Record<string, unknown>);
  clone(): EnvDocument;
  assignments(): unknown[];
  malformed(): unknown[];
  groups(): unknown[];
  effectiveMap(strategy?: 'first' | 'last'): Map<string, unknown>;
  duplicateGroups(): unknown[];
  render(options?: Record<string, unknown>): string;
  dedupe(strategy?: 'first' | 'last'): this;
  fixUnquotedHashValues(mode?: string): this;
  compactBlankLines(maxConsecutive?: number): this;
  set(key: string, value: unknown, options?: Record<string, unknown>): this;
  unset(key: string): this;
  createExample(options?: Record<string, unknown>): string;
}
export class EnvFileManager {
  constructor(app?: unknown, options?: Record<string, unknown>);
  resolvePath(candidate?: string, options?: Record<string, unknown>): string;
  read(candidate?: string, options?: Record<string, unknown>): Promise<EnvDocument>;
  audit(candidate?: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  set(key: string, value: unknown, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  unset(key: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
export function createEnvFileManager(app?: unknown, options?: Record<string, unknown>): EnvFileManager;
export class EnvMigrationManager {
  constructor(app?: unknown, options?: Record<string, unknown>);
  plan(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  install(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  verify(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  rollback(options?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export class ConsoleMetrics {
  constructor(options?: Record<string, unknown>);
  snapshot(): Record<string, unknown>;
  prometheus(): string;
}
export class ConsoleAudit {
  constructor(options?: Record<string, unknown>);
  record(event: Record<string, unknown>): Promise<unknown>;
  history(options?: Record<string, unknown>): unknown[];
  health(): Record<string, unknown>;
  close(): Promise<void>;
}
export class ConsoleFlightRecorder {
  constructor(options?: Record<string, unknown>);
  record(event: unknown): unknown;
  snapshot(options?: Record<string, unknown>): unknown[];
  clear(): void;
}
export function redact<T = unknown>(value: T, options?: Record<string, unknown>): T;
export const redactConsoleValue: typeof redact;
export function redactArgv(argv: readonly string[], options?: Record<string, unknown>): string[];

export class CompletionGenerator {
  constructor(registry: CommandRegistry, options?: Record<string, unknown>);
  commands(): unknown[];
  suggest(command?: string | null, prefix?: string): string[];
  generate(shell?: 'bash' | 'zsh' | 'fish' | 'powershell' | 'pwsh', options?: Record<string, unknown>): string;
}

export class ConsoleError extends Error { code?: string; details?: unknown; exitCode?: number; }
export class CommandNotFoundError extends ConsoleError {}
export class CommandManifestError extends ConsoleError {}
export class CommandConflictError extends ConsoleError {}
export class CommandInputError extends ConsoleError {}
export class CommandUnavailableError extends ConsoleError {}
export class CommandPolicyError extends ConsoleError {}
export class CommandTimeoutError extends ConsoleError {}
export class CommandCancelledError extends ConsoleError {}
export class CommandLockError extends ConsoleError {}
export class CommandDiscoveryError extends ConsoleError {}
export class CommandOutputError extends ConsoleError {}

export class ConsoleHarness {
  constructor(options?: Record<string, unknown>);
  run(command: string | readonly string[], options?: Record<string, unknown>): Promise<CommandResult>;
  assertSuccessful(result?: CommandResult): this;
  assertExitCode(code: number, result?: CommandResult): this;
  assertOutputContains(value: string, result?: CommandResult): this;
}
export class MemoryTTY {
  constructor(options?: Record<string, unknown>);
  write(value: unknown): boolean;
  toString(): string;
  clear(): void;
}
export class OutputRecorder {
  constructor(options?: Record<string, unknown>);
  write(value: unknown): boolean;
  all(): unknown[];
  text(): string;
  clear(): void;
}
export class ScriptedInput {
  constructor(values?: readonly unknown[]);
  next(): Promise<unknown>;
}

/* Existing and enterprise command classes. */
export class CommandListCommand extends Command {}
export class DoctorCommand extends Command {}
export class EnvCommand extends Command {}
export class EnvDoctorCommand extends Command {}
export class EnvAuditCommand extends Command {}
export class EnvCleanCommand extends Command {}
export class EnvInstallCommand extends Command {}
export class EnvExampleCommand extends Command {}
export class EnvGetCommand extends Command {}
export class EnvSetCommand extends Command {}
export class EnvUnsetCommand extends Command {}
export class EnvReloadCommand extends Command {}
export class EnvModularizeCommand extends Command {}
export class EnvVerifyCommand extends Command {}
export class EnvRollbackCommand extends Command {}
export class LiveDoctorCommand extends Command {}
export class LiveManifestCommand extends Command {}
export class LiveHealthCommand extends Command {}
export class LiveMetricsCommand extends Command {}
export class LiveRoomsCommand extends Command {}
export class LiveStateCommand extends Command {}
export class LiveFlushCommand extends Command {}
export class LiveInspectCommand extends Command {}
export class LiveActionCommand extends Command {}
export class LivePublishAssetsCommand extends Command {}
export class LiveInstallCommand extends Command {}
export class LiveTestCommand extends Command {}
export class LiveBenchCommand extends Command {}
export class LiveListCommand extends Command {}
export class CacheClearCommand extends Command {}
export class ClearCacheCommand extends Command {}
export class ViewClearCommand extends Command {}
export class ViewWarmCommand extends Command {}
export class AssetsPublishCommand extends Command {}
export class AssetsWatchCommand extends Command {}
export class StorageDoctorCommand extends Command {}
export class StorageLinkCommand extends Command {}
export class StorageLinksCommand extends Command {}
export class StorageUnlinkCommand extends Command {}
export class UdpDoctorCommand extends Command {}
export class UdpStatsCommand extends Command {}
export class UdpSecretsGenerateCommand extends Command {}
export class EventsListCommand extends Command {}
export class EventsTailCommand extends Command {}
export class DbSeedCommand extends Command {}
export class ServeCommand extends Command {}
export class MakeControllerCommand extends Command {}
export class MakeViewCommand extends Command {}
export class MakeLayoutCommand extends Command {}
export class MakeComponentCommand extends Command {}
export class MakeEventCommand extends Command {}
export class MakeListenerCommand extends Command {}
export class MakeSubscriberCommand extends Command {}
export class MakeJobCommand extends Command {}
export class MakeCommandCommand extends Command {}
export class MakeEventListenerCommand extends Command {}
export class MakeFactoryCommand extends Command {}
export class MakeGuardCommand extends Command {}
export class MakeMiddlewareCommand extends Command {}
export class MakeModelCommand extends Command {}
export class MakeObserverCommand extends Command {}
export class MakeObserverEventCommand extends Command {}
export class MakePolicyCommand extends Command {}
export class MakeProviderCommand extends Command {}
export class MakeRepositoryCommand extends Command {}
export class MakeResourceCommand extends Command {}
export class MakeSeedCommand extends Command {}
export class MakeServiceCommand extends Command {}
export class MakeValidatorCommand extends Command {}
export class MakeLiveCommand extends Command {}
export class CommandInspectCommand extends Command {}
export class CommandWhyCommand extends Command {}
export class CommandCheckCommand extends Command {}
export class CommandGraphCommand extends Command {}
export class CompletionCommand extends Command {}
export class ConsoleDoctorCommand extends Command {}
export class ConsoleCacheCommand extends Command {}
export class ConsoleClearCommand extends Command {}
export class ConsoleMetricsCommand extends Command {}
export class ConsoleAuditCommand extends Command {}
export class AboutCommand extends Command {}
export class CommandSearchCommand extends Command {}
export class ScheduleListCommand extends Command {}
export class ScheduleRunCommand extends Command {}
export class ScheduleWorkCommand extends Command {}
export class RecipeListCommand extends Command {}
export class RecipeRunCommand extends Command {}
export class ConsoleExtensionsCommand extends Command {}
export class ConsoleProgressCommand extends Command {}
export class TenantRunCommand extends Command {}
export class ConsoleControlStatusCommand extends Command {}
