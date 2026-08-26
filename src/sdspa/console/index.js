'use strict';
import { SdspaDoctorCommand } from './SdspaDoctorCommand.js';
import { SdspaManifestCommand } from './SdspaManifestCommand.js';
import { SdspaStatusCommand } from './SdspaStatusCommand.js';
import { SdspaTraceCommand } from './SdspaTraceCommand.js';

export { SdspaDoctorCommand, SdspaManifestCommand, SdspaStatusCommand, SdspaTraceCommand };
export const SDSPA_COMMANDS = Object.freeze([
  SdspaDoctorCommand,
  SdspaManifestCommand,
  SdspaStatusCommand,
  SdspaTraceCommand,
]);
