'use strict';

// src/console/commands/EnvGetCommand.js

import { Command } from '../Command.js';
import { flagOn, flagValue } from './LiveCommandSupport.js';
import {
  commandFlags,
  commonEnvOptions,
  envArgument,
  envManager,
} from './EnvCommandSupport.js';

export class EnvGetCommand extends Command {
  signature = 'env:get {key} {file}';
  aliases = ['env:show'];
  description = 'Read one effective env value; secret-classified values are masked unless --reveal is explicit.';

  async handle() {
    const flags = commandFlags(this);
    const key = String(envArgument(this, 'key', flags, 0, flagValue(flags, 'key', ''))).trim();
    const file = String(envArgument(this, 'file', flags, 1, flagValue(flags, 'file', '.env')));
    const result = await envManager(this).get(key, file, {
      ...commonEnvOptions(flags),
      reveal: flagOn(flags, 'reveal', 'raw', 'unsafe'),
    });

    if (!this._jsonMode) this.line(`${result.key}=${result.value}`);
    return result;
  }
}

export default EnvGetCommand;
