'use strict';
import { SdspaDoctorCommand } from './SdspaDoctorCommand.js';
import { SdspaManifestCommand } from './SdspaManifestCommand.js';
import { SdspaStatusCommand } from './SdspaStatusCommand.js';
import { SdspaTraceCommand } from './SdspaTraceCommand.js';
import { SdspaExplainCommand } from './SdspaExplainCommand.js';
import { SdspaApplicationsCommand } from './SdspaApplicationsCommand.js';
import { SdspaPagesCommand } from './SdspaPagesCommand.js';
import { SdspaCompileCommand } from './SdspaCompileCommand.js';
import { SdspaMigrateScanCommand } from './SdspaMigrateScanCommand.js';

export {
  SdspaDoctorCommand,
  SdspaManifestCommand,
  SdspaStatusCommand,
  SdspaTraceCommand,
  SdspaExplainCommand,
  SdspaApplicationsCommand,
  SdspaPagesCommand,
  SdspaCompileCommand,
  SdspaMigrateScanCommand,
};

export const SDSPA_COMMANDS = Object.freeze([
  SdspaDoctorCommand,
  SdspaManifestCommand,
  SdspaStatusCommand,
  SdspaTraceCommand,
  SdspaExplainCommand,
  SdspaApplicationsCommand,
  SdspaPagesCommand,
  SdspaCompileCommand,
  SdspaMigrateScanCommand,
]);
