'use strict';

import { ServeCommand } from './ServeCommand.js';
import { LiveListCommand } from './LiveListCommand.js';
import { MakeControllerCommand } from './MakeControllerCommand.js';
import { MakeViewCommand } from './MakeViewCommand.js';
import { MakeLayoutCommand } from './MakeLayoutCommand.js';
import { MakeComponentCommand } from './MakeComponentCommand.js';
import { MakeReactiveCommand } from './MakeReactiveCommand.js';
import { AssetsPublishCommand } from './AssetsPublishCommand.js';
import { AssetsWatchCommand } from './AssetsWatchCommand.js';
import { MakeEventCommand } from './MakeEventCommand.js';
import { MakeListenerCommand } from './MakeListenerCommand.js';
import { MakeSubscriberCommand } from './MakeSubscriberCommand.js';
import { ClearCacheCommand } from './ClearCacheCommand.js';
import { EventsListCommand } from './EventsListCommand.js';
import { EventsTailCommand } from './EventsTailCommand.js';
import { MakeJobCommand } from './MakeJobCommand.js';
import { DbSeedCommand } from './DbSeedCommand.js';
import { MakeCommandCommand } from './MakeCommandCommand.js';
import { MakeEventListenerCommand } from './MakeEventListenerCommand.js';
import { MakeFactoryCommand } from './MakeFactoryCommand.js';
import { MakeGuardCommand } from './MakeGuardCommand.js';
import { MakeMiddlewareCommand } from './MakeMiddlewareCommand.js';
import { MakeModelCommand } from './MakeModelCommand.js';
import { MakeObserverCommand } from './MakeObserverCommand.js';
import { MakeObserverEventCommand } from './MakeObserverEventCommand.js';
import { MakePolicyCommand } from './MakePolicyCommand.js';
import { MakeProviderCommand } from './MakeProviderCommand.js';
import { MakeRepositoryCommand } from './MakeRepositoryCommand.js';
import { MakeResourceCommand } from './MakeResourceCommand.js';
import { MakeSeedCommand } from './MakeSeedCommand.js';
import { MakeServiceCommand } from './MakeServiceCommand.js';
import { MakeValidatorCommand } from './MakeValidatorCommand.js';
import { MakeLiveCommand } from './MakeLiveCommand.js';
import { CommandListCommand } from './CommandListCommand.js';
import { DoctorCommand } from './DoctorCommand.js';
import { EnvCommand } from './EnvCommand.js';
import { EnvDoctorCommand } from './EnvDoctorCommand.js';
import { EnvAuditCommand } from './EnvAuditCommand.js';
import { EnvCleanCommand } from './EnvCleanCommand.js';
import { EnvInstallCommand } from './EnvInstallCommand.js';
import { EnvExampleCommand } from './EnvExampleCommand.js';
import { EnvGetCommand } from './EnvGetCommand.js';
import { EnvSetCommand } from './EnvSetCommand.js';
import { EnvUnsetCommand } from './EnvUnsetCommand.js';
import { EnvReloadCommand } from './EnvReloadCommand.js';
import { EnvModularizeCommand } from './EnvModularizeCommand.js';
import { EnvVerifyCommand } from './EnvVerifyCommand.js';
import { EnvRollbackCommand } from './EnvRollbackCommand.js';
import { LiveDoctorCommand } from './LiveDoctorCommand.js';
import { LiveManifestCommand } from './LiveManifestCommand.js';
import { LiveHealthCommand } from './LiveHealthCommand.js';
import { LiveMetricsCommand } from './LiveMetricsCommand.js';
import { LiveRoomsCommand } from './LiveRoomsCommand.js';
import { LiveStateCommand } from './LiveStateCommand.js';
import { LiveFlushCommand } from './LiveFlushCommand.js';
import { LiveInspectCommand } from './LiveInspectCommand.js';
import { LiveActionCommand } from './LiveActionCommand.js';
import { LivePublishAssetsCommand } from './LivePublishAssetsCommand.js';
import { LiveInstallCommand } from './LiveInstallCommand.js';
import { LiveTestCommand } from './LiveTestCommand.js';
import { LiveBenchCommand } from './LiveBenchCommand.js';
import { CacheClearCommand } from './CacheClearCommand.js';
import { ViewClearCommand } from './ViewClearCommand.js';
import { ViewWarmCommand } from './ViewWarmCommand.js';
import { StorageDoctorCommand } from './StorageDoctorCommand.js';
import { StorageLinkCommand } from './StorageLinkCommand.js';
import { StorageLinksCommand } from './StorageLinksCommand.js';
import { StorageUnlinkCommand } from './StorageUnlinkCommand.js';
import { UdpDoctorCommand } from './UdpDoctorCommand.js';
import { UdpStatsCommand } from './UdpStatsCommand.js';
import { UdpSecretsGenerateCommand } from './UdpSecretsGenerateCommand.js';
import { CommandInspectCommand } from './CommandInspectCommand.js';
import { CommandWhyCommand } from './CommandWhyCommand.js';
import { CommandCheckCommand } from './CommandCheckCommand.js';
import { CommandGraphCommand } from './CommandGraphCommand.js';
import { CompletionCommand } from './CompletionCommand.js';
import { ConsoleCacheCommand } from './ConsoleCacheCommand.js';
import { ConsoleClearCommand } from './ConsoleClearCommand.js';
import { ConsoleMetricsCommand } from './ConsoleMetricsCommand.js';
import { ConsoleAuditCommand } from './ConsoleAuditCommand.js';
import { ConsoleDoctorCommand } from './ConsoleDoctorCommand.js';
import { AboutCommand } from './AboutCommand.js';
import { CommandSearchCommand } from './CommandSearchCommand.js';
import { CommandNamespacesCommand } from './CommandNamespacesCommand.js';
import { CommandTreeCommand } from './CommandTreeCommand.js';
import { ConsoleNavigatorDoctorCommand } from './ConsoleNavigatorDoctorCommand.js';
import { ScheduleListCommand } from './ScheduleListCommand.js';
import { ScheduleRunCommand } from './ScheduleRunCommand.js';
import { ScheduleWorkCommand } from './ScheduleWorkCommand.js';
import { RecipeListCommand } from './RecipeListCommand.js';
import { RecipeRunCommand } from './RecipeRunCommand.js';
import { ConsoleExtensionsCommand } from './ConsoleExtensionsCommand.js';
import { ConsoleProgressCommand } from './ConsoleProgressCommand.js';
import { TenantRunCommand } from './TenantRunCommand.js';
import { ConsoleControlStatusCommand } from './ConsoleControlStatusCommand.js';

export const CORE_COMMANDS = Object.freeze([
  ServeCommand, LiveListCommand,
  MakeControllerCommand, MakeViewCommand, MakeLayoutCommand, MakeComponentCommand, MakeReactiveCommand,
  AssetsPublishCommand, AssetsWatchCommand,
  MakeEventCommand, MakeListenerCommand, MakeSubscriberCommand,
  ClearCacheCommand, CacheClearCommand, EventsListCommand, EventsTailCommand,
  MakeJobCommand, DbSeedCommand, MakeCommandCommand, MakeEventListenerCommand,
  MakeFactoryCommand, MakeGuardCommand, MakeMiddlewareCommand, MakeModelCommand,
  MakeObserverCommand, MakeObserverEventCommand, MakePolicyCommand, MakeProviderCommand,
  MakeRepositoryCommand, MakeResourceCommand, MakeSeedCommand, MakeServiceCommand,
  MakeValidatorCommand, MakeLiveCommand,
  CommandListCommand, DoctorCommand,
  EnvCommand, EnvDoctorCommand, EnvAuditCommand, EnvCleanCommand, EnvInstallCommand,
  EnvExampleCommand, EnvGetCommand, EnvSetCommand, EnvUnsetCommand, EnvReloadCommand,
  EnvModularizeCommand, EnvVerifyCommand, EnvRollbackCommand,
  LiveDoctorCommand, LiveManifestCommand, LiveHealthCommand, LiveMetricsCommand,
  LiveRoomsCommand, LiveStateCommand, LiveFlushCommand, LiveInspectCommand,
  LiveActionCommand, LivePublishAssetsCommand, LiveInstallCommand, LiveTestCommand, LiveBenchCommand,
  ViewClearCommand, ViewWarmCommand,
  StorageDoctorCommand, StorageLinkCommand, StorageLinksCommand, StorageUnlinkCommand,
  UdpDoctorCommand, UdpStatsCommand, UdpSecretsGenerateCommand,
  CommandInspectCommand, CommandWhyCommand, CommandCheckCommand, CommandGraphCommand,
  CompletionCommand, ConsoleDoctorCommand, ConsoleCacheCommand, ConsoleClearCommand, ConsoleMetricsCommand, ConsoleAuditCommand,
  AboutCommand, CommandSearchCommand, CommandNamespacesCommand, CommandTreeCommand, ConsoleNavigatorDoctorCommand,
  ScheduleListCommand, ScheduleRunCommand, ScheduleWorkCommand,
  RecipeListCommand, RecipeRunCommand,
  ConsoleExtensionsCommand, ConsoleProgressCommand, ConsoleControlStatusCommand,
  TenantRunCommand,
].filter(Boolean));

export default CORE_COMMANDS;
