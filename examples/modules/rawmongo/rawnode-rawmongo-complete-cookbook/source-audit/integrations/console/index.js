'use strict';

/* -------------------------------------------------------------------------- */
/* Stable V1 public surface                                                    */
/* -------------------------------------------------------------------------- */

export { ConsoleServiceProvider } from './ConsoleServiceProvider.js';
export { CommandRegistry, COMMAND_TAG } from './CommandRegistry.js';
export { Command } from './Command.js';
export { Kernel, parseProcessArgv, normalizeArgv } from './Kernel.js';

export { CommandListCommand } from './commands/CommandListCommand.js';
export { DoctorCommand } from './commands/DoctorCommand.js';
export { EnvCommand } from './commands/EnvCommand.js';
export { EnvDoctorCommand } from './commands/EnvDoctorCommand.js';
export { EnvAuditCommand } from './commands/EnvAuditCommand.js';
export { EnvCleanCommand } from './commands/EnvCleanCommand.js';
export { EnvInstallCommand } from './commands/EnvInstallCommand.js';
export { EnvExampleCommand } from './commands/EnvExampleCommand.js';
export { EnvGetCommand } from './commands/EnvGetCommand.js';
export { EnvSetCommand } from './commands/EnvSetCommand.js';
export { EnvUnsetCommand } from './commands/EnvUnsetCommand.js';
export { EnvReloadCommand } from './commands/EnvReloadCommand.js';
export { EnvModularizeCommand } from './commands/EnvModularizeCommand.js';
export { EnvVerifyCommand } from './commands/EnvVerifyCommand.js';
export { EnvRollbackCommand } from './commands/EnvRollbackCommand.js';
export { EnvFileManager, EnvDocument, createEnvFileManager } from './env/EnvFileManager.js';
export { EnvMigrationManager } from './env/EnvMigrationManager.js';

export { LiveDoctorCommand } from './commands/LiveDoctorCommand.js';
export { LiveManifestCommand } from './commands/LiveManifestCommand.js';
export { LiveHealthCommand } from './commands/LiveHealthCommand.js';
export { LiveMetricsCommand } from './commands/LiveMetricsCommand.js';
export { LiveRoomsCommand } from './commands/LiveRoomsCommand.js';
export { LiveStateCommand } from './commands/LiveStateCommand.js';
export { LiveFlushCommand } from './commands/LiveFlushCommand.js';
export { LiveInspectCommand } from './commands/LiveInspectCommand.js';
export { LiveActionCommand } from './commands/LiveActionCommand.js';
export { LivePublishAssetsCommand } from './commands/LivePublishAssetsCommand.js';
export { LiveInstallCommand } from './commands/LiveInstallCommand.js';
export { LiveTestCommand } from './commands/LiveTestCommand.js';
export { LiveBenchCommand } from './commands/LiveBenchCommand.js';
export { LiveListCommand } from './commands/LiveListCommand.js';

export { CacheClearCommand } from './commands/CacheClearCommand.js';
export { ClearCacheCommand } from './commands/ClearCacheCommand.js';
export { ViewClearCommand } from './commands/ViewClearCommand.js';
export { ViewWarmCommand } from './commands/ViewWarmCommand.js';

export { AssetsPublishCommand } from './commands/AssetsPublishCommand.js';
export { AssetsWatchCommand } from './commands/AssetsWatchCommand.js';

export { StorageDoctorCommand } from './commands/StorageDoctorCommand.js';
export { StorageLinkCommand } from './commands/StorageLinkCommand.js';
export { StorageLinksCommand } from './commands/StorageLinksCommand.js';
export { StorageUnlinkCommand } from './commands/StorageUnlinkCommand.js';

export { UdpDoctorCommand } from './commands/UdpDoctorCommand.js';
export { UdpStatsCommand } from './commands/UdpStatsCommand.js';
export { UdpSecretsGenerateCommand } from './commands/UdpSecretsGenerateCommand.js';

export { EventsListCommand } from './commands/EventsListCommand.js';
export { EventsTailCommand } from './commands/EventsTailCommand.js';
export { DbSeedCommand } from './commands/DbSeedCommand.js';
export { ServeCommand } from './commands/ServeCommand.js';

export { MakeControllerCommand } from './commands/MakeControllerCommand.js';
export { MakeViewCommand } from './commands/MakeViewCommand.js';
export { MakeLayoutCommand } from './commands/MakeLayoutCommand.js';
export { MakeComponentCommand } from './commands/MakeComponentCommand.js';
export { MakeReactiveCommand } from './commands/MakeReactiveCommand.js';
export { MakeEventCommand } from './commands/MakeEventCommand.js';
export { MakeListenerCommand } from './commands/MakeListenerCommand.js';
export { MakeSubscriberCommand } from './commands/MakeSubscriberCommand.js';
export { MakeJobCommand } from './commands/MakeJobCommand.js';
export { MakeCommandCommand } from './commands/MakeCommandCommand.js';
export { MakeEventListenerCommand } from './commands/MakeEventListenerCommand.js';
export { MakeFactoryCommand } from './commands/MakeFactoryCommand.js';
export { MakeGuardCommand } from './commands/MakeGuardCommand.js';
export { MakeMiddlewareCommand } from './commands/MakeMiddlewareCommand.js';
export { MakeModelCommand } from './commands/MakeModelCommand.js';
export { MakeObserverCommand } from './commands/MakeObserverCommand.js';
export { MakeObserverEventCommand } from './commands/MakeObserverEventCommand.js';
export { MakePolicyCommand } from './commands/MakePolicyCommand.js';
export { MakeProviderCommand } from './commands/MakeProviderCommand.js';
export { MakeRepositoryCommand } from './commands/MakeRepositoryCommand.js';
export { MakeResourceCommand } from './commands/MakeResourceCommand.js';
export { MakeSeedCommand } from './commands/MakeSeedCommand.js';
export { MakeServiceCommand } from './commands/MakeServiceCommand.js';
export { MakeValidatorCommand } from './commands/MakeValidatorCommand.js';
export { MakeLiveCommand } from './commands/MakeLiveCommand.js';

/* -------------------------------------------------------------------------- */
/* Enterprise runtime                                                         */
/* -------------------------------------------------------------------------- */

export { CORE_COMMANDS } from './commands/core.js';
export { CONSOLE_COMMAND_CATALOG } from './commands/catalog.js';
export { ConsoleManager } from './foundation/ConsoleManager.js';
export { ConsoleConfiguration, CONSOLE_DEFAULTS } from './foundation/ConsoleConfiguration.js';
export { CommandContext } from './execution/CommandContext.js';

export { ArgvTokenizer, GLOBAL_OPTIONS } from './input/ArgvTokenizer.js';
export { CommandInput } from './input/CommandInput.js';
export {
  SignatureCompiler,
  SignatureDefinition,
  compileSignature,
} from './input/SignatureCompiler.js';

export {
  ConsoleIO,
  stripAnsi,
  visibleLength,
  visibleWidth,
  padEndVisible,
  stringifySafe,
} from './io/ConsoleIO.js';
export { TerminalCapabilities, sanitizeTerminal, resolveColorLevel } from './io/TerminalCapabilities.js';

export {
  NamespaceRegistry,
  DEFAULT_NAMESPACES,
  CommandTree,
  CommandTreeNode,
  normalizeCommandPath,
  CommandSearchIndex,
  scoreCommand,
  NavigatorInput,
  tokenizeNavigatorInput,
  NavigatorRenderer,
  commandRuntimeBadge,
  NavigatorResult,
  ConsoleNavigator,
  isContinuousIntegration,
  ConsoleNavigatorService,
} from './navigation/index.js';

export { CommandResult, normalizeCommandResult } from './contracts/CommandResult.js';
export { CommandDescriptor } from './contracts/CommandDescriptor.js';
export { CommandDefinitionBuilder, defineCommand } from './contracts/CommandDefinitionBuilder.js';
export { ExitCode, normalizeExitCode, exitStatus } from './contracts/ExitCode.js';
export * from './errors/ConsoleError.js';

export { CommandRunner } from './execution/CommandRunner.js';
export { CommandInvoker } from './execution/CommandInvoker.js';
export {
  CommandPipeline,
  confirmationMiddleware,
  environmentPolicyMiddleware,
  requiredServicesMiddleware,
  lockMiddleware,
} from './execution/CommandPipeline.js';
export { Deadline } from './execution/Deadline.js';
export { BootProfileResolver, bootProfileMiddleware } from './execution/BootProfileResolver.js';
export {
  CONSOLE_BOOT_STORAGE,
  CONSOLE_BOOT_INTENT,
  normalizeConsoleBootIntent,
  runWithConsoleBootIntent,
  currentConsoleBootIntent,
  isConsoleInvocation,
  allowsTransportAutoStart,
} from './execution/ConsoleBootContext.js';
export { SignalManager, linkAbortSignals } from './execution/SignalManager.js';
export { ProcessExitGuard, ProcessExitSignal } from './execution/ProcessExitGuard.js';
export { LocalMutex } from './execution/LocalMutex.js';
export { OutputCapture, writeUncaptured } from './io/OutputCapture.js';
export { BoundedMemoryOutput, createMemoryOutput } from './io/BoundedMemoryOutput.js';

export { EnforceEnvironmentPolicy } from './middleware/EnforceEnvironmentPolicy.js';
export { ConfirmDestructiveOperation } from './middleware/ConfirmDestructiveOperation.js';
export { AcquireCommandLock } from './middleware/AcquireCommandLock.js';
export { EnforceRequiredServices } from './middleware/EnforceRequiredServices.js';

export { ConsoleMetrics } from './diagnostics/ConsoleMetrics.js';
export { ConsoleAudit } from './diagnostics/ConsoleAudit.js';
export { ConsoleFlightRecorder } from './diagnostics/ConsoleFlightRecorder.js';
export { redact as redactConsoleValue, redact, redactArgv } from './diagnostics/redact.js';

export { CommandManifest } from './registry/CommandManifest.js';
export { PathPolicy } from './generation/PathPolicy.js';
export { AtomicWriter } from './generation/AtomicWriter.js';
export { GenerationPlan } from './generation/GenerationPlan.js';
export { GenerationManager } from './generation/GenerationManager.js';
export { GenerationTransaction } from './generation/GenerationTransaction.js';
export { StubRegistry } from './generation/StubRegistry.js';
export { DiffRenderer, renderUnifiedDiff } from './generation/DiffRenderer.js';
export { CompletionGenerator } from './completion/CompletionGenerator.js';
export { CronExpression } from './scheduling/CronExpression.js';
export { ScheduledCommand } from './scheduling/ScheduledCommand.js';
export { Schedule } from './scheduling/Schedule.js';
export { SchedulerRuntime } from './scheduling/SchedulerRuntime.js';
export { ConsoleLauncher } from './launcher/ConsoleLauncher.js';
export { runConsole } from './launcher/runConsole.js';
export { ConsoleExtensionRegistry } from './extensions/ConsoleExtensionRegistry.js';
export { RecipeRegistry } from './recipes/RecipeRegistry.js';
export { RecipeRunner } from './recipes/RecipeRunner.js';
export { CommandProgressBus } from './realtime/CommandProgressBus.js';
export { TenantCommandRunner } from './tenancy/TenantCommandRunner.js';
export { MessageCatalog } from './i18n/MessageCatalog.js';
export { ConsoleControlPlane } from './control/ConsoleControlPlane.js';
export {
  CONSOLE_COMPATIBILITY_PROFILES,
  resolveConsoleCompatibilityProfile,
} from './compatibility/CompatibilityProfile.js';

export { ConsoleHarness } from './testing/ConsoleHarness.js';
export { MemoryTTY } from './testing/MemoryTTY.js';
export { OutputRecorder } from './testing/OutputRecorder.js';
export { ScriptedInput } from './testing/ScriptedInput.js';

/* -------------------------------------------------------------------------- */
/* Enterprise diagnostics and operations commands                              */
/* -------------------------------------------------------------------------- */

export { CommandInspectCommand } from './commands/CommandInspectCommand.js';
export { CommandWhyCommand } from './commands/CommandWhyCommand.js';
export { CommandCheckCommand } from './commands/CommandCheckCommand.js';
export { CommandGraphCommand } from './commands/CommandGraphCommand.js';
export { CompletionCommand } from './commands/CompletionCommand.js';
export { ConsoleDoctorCommand } from './commands/ConsoleDoctorCommand.js';
export { ConsoleCacheCommand } from './commands/ConsoleCacheCommand.js';
export { ConsoleClearCommand } from './commands/ConsoleClearCommand.js';
export { ConsoleMetricsCommand } from './commands/ConsoleMetricsCommand.js';
export { ConsoleAuditCommand } from './commands/ConsoleAuditCommand.js';
export { AboutCommand } from './commands/AboutCommand.js';
export { CommandSearchCommand } from './commands/CommandSearchCommand.js';
export { CommandNamespacesCommand } from './commands/CommandNamespacesCommand.js';
export { CommandTreeCommand } from './commands/CommandTreeCommand.js';
export { ConsoleNavigatorDoctorCommand } from './commands/ConsoleNavigatorDoctorCommand.js';
export { ScheduleListCommand } from './commands/ScheduleListCommand.js';
export { ScheduleRunCommand } from './commands/ScheduleRunCommand.js';
export { ScheduleWorkCommand } from './commands/ScheduleWorkCommand.js';
export { RecipeListCommand } from './commands/RecipeListCommand.js';
export { RecipeRunCommand } from './commands/RecipeRunCommand.js';
export { ConsoleExtensionsCommand } from './commands/ConsoleExtensionsCommand.js';
export { ConsoleProgressCommand } from './commands/ConsoleProgressCommand.js';
export { TenantRunCommand } from './commands/TenantRunCommand.js';
export { ConsoleControlStatusCommand } from './commands/ConsoleControlStatusCommand.js';
export * from './middleware/ResolveBootProfile.js';
