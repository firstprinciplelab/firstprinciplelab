'use strict';

// src/console/commands/EnvCommand.js

import { Command } from '../Command.js';
import { flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
  printAudit,
  setExitCode,
} from './EnvCommandSupport.js';

const COMMANDS = Object.freeze([
  ['env:audit', 'Audit structure, duplicates, secrets, permissions, and Dotenv policy'],
  ['env:clean', 'Build a deterministic duplicate-free environment file'],
  ['env:install', 'Audit and atomically install a reviewed environment file'],
  ['env:doctor', 'Combine file audit, provider health, and runtime drift'],
  ['env:example', 'Generate a sanitized .env.example'],
  ['env:get', 'Read one effective value with secret masking'],
  ['env:set', 'Atomically set one value, with stdin support for secrets'],
  ['env:unset', 'Remove every occurrence of one key atomically'],
  ['env:reload', 'Reload the RawNode Dotenv runtime snapshot'],
]);

export class EnvCommand extends Command {
  signature = 'env:status {file}';
  aliases = ['env'];
  description = 'Show a safe environment audit summary, Dotenv runtime status, and available env commands.';

  async handle() {
    const flags = commandFlags(this);
    const file = String(envArgument(this, 'file', flags, 0, flagValue(flags, 'file', '.env')));
    const result = await envManager(this).doctor(file, commonEnvOptions(flags));
    const payload = { ...result, commands: COMMANDS.map(([command, purpose]) => ({ command, purpose })) };

    if (!this._jsonMode) {
      printAudit(this, result.audit);
      this.section('Dotenv Runtime');
      this.table([
        ['Field', 'Value'],
        ['Provider available', result.provider ? 'yes' : 'no'],
        ['Provider healthy', result.provider ? (result.provider.ok ? 'yes' : 'no') : 'not loaded'],
        ['Provider status', result.provider?.status || 'unavailable'],
        ['Environment', result.provider?.env || result.audit.environment],
        ['Runtime drift keys', String(result.runtimeDrift.count)],
      ]);
      this.section('Environment Commands');
      this.table([
        ['Command', 'Purpose'],
        ...COMMANDS,
      ]);
      result.ok ? this.success('Environment subsystem is healthy.') : this.warning('Environment subsystem needs attention.');
    }

    setExitCode(result.ok);
    return payload;
  }
}

export default EnvCommand;
