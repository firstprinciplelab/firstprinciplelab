'use strict';

// src/console/commands/LiveManifestCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, resolveLive } from './LiveCommandSupport.js';

export class LiveManifestCommand extends Command {
  signature = 'live:manifest';
  description = 'Print RawNode Live protocol/runtime manifest.';

  async handle() {
    const flags = parseFlags();
    const live = await resolveLive(this.app);
    const manifest = typeof live.manifest === 'function' ? live.manifest() : {};
    if (flagOn(flags, 'json')) return manifest;
    console.log(JSON.stringify(manifest, null, 2));
    return manifest;
  }
}

export default LiveManifestCommand;
