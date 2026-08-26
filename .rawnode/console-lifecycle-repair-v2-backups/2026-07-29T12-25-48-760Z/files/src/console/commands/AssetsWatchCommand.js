'use strict';

// src/console/commands/AssetsWatchCommand.js

import { Command } from '../Command.js';
import { parseFlags } from '../utils/GeneratorUtils.js';
import {
  resolveAssetsPaths,
  watchAssets,
  parseBool,
  normalizeConcurrency,
  normalizeDebounceMs,
  resolveProjectRoot,
} from '../utils/AssetsUtils.js';

export class AssetsWatchCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'assets:watch';
    this.description = 'Watch resources/assets and incrementally publish to public/assets';
  }

  async handle() {
    const flags = parseFlags(process.argv.slice(2));

    const cwd = resolveProjectRoot(this.app, flags);
    const clean = parseBool(flags.clean, false);
    const dryRun = parseBool(flags.dryRun ?? flags.dry, false);

    // Accept either --debounce=50 or --debounceMs=50
    const debounceMs = normalizeDebounceMs(flags.debounceMs ?? flags.debounce);
    const concurrency = normalizeConcurrency(flags.concurrency);

    const { sourceRoot, destRoot } = await resolveAssetsPaths({ cwd, flags });

    const watcher = await watchAssets({
      sourceRoot,
      destRoot,
      clean,
      concurrency,
      debounceMs,
      dryRun,
      onLog: (msg) => this.info(msg),
      onError: (e) => this.error(`[assets:watch] ${e?.message || e}`),
    });

    // Graceful shutdown (optional)
    const shutdown = async () => {
      try {
        await watcher.stop();
        this.info('[assets:watch] stopped');
      } finally {
        process.exit(0);
      }
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }
}
