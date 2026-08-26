'use strict';

// src/console/commands/AssetsPublishCommand.js

import path from 'node:path';
import { Command } from '../Command.js';
import { parseFlags } from '../utils/GeneratorUtils.js';
import { resolveAssetsPaths, publishAssets, parseBool, normalizeConcurrency, resolveProjectRoot } from '../utils/AssetsUtils.js';

export class AssetsPublishCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'assets:publish';
    this.description = 'Publish resources/assets -> public/assets (streaming, non-blocking)';
  }

  async handle() {
    const flags = parseFlags(process.argv.slice(2));

    const cwd = resolveProjectRoot(this.app, flags);
    const clean = parseBool(flags.clean, false);
    const dryRun = parseBool(flags.dryRun ?? flags.dry, false);
    const concurrency = normalizeConcurrency(flags.concurrency);

    const { sourceRoot, destRoot } = await resolveAssetsPaths({ cwd, flags });

    this.info(`[assets:publish] src=${sourceRoot}`);
    this.info(`[assets:publish] dst=${destRoot}`);

    const res = await publishAssets({
      sourceRoot,
      destRoot,
      clean,
      concurrency,
      dryRun,
    });

    const suffix = dryRun ? ' (dry-run)' : '';
    this.info(`[assets:publish] done: copied=${res.copied} skipped=${res.skipped}${suffix}`);

    // Optional: show how to use cwd flag with your parseFlags format
    if (flags.cwd) {
      this.line(`[assets:publish] cwd=${path.resolve(String(flags.cwd))}`);
    }
  }
}
