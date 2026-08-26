'use strict';

// src/console/commands/StorageLinkCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue } from './LiveCommandSupport.js';
import {
  createStorageLink,
  selectLinks,
  summarizeLinkResult,
  tableRowsForLinks,
} from '../utils/StorageLinkUtils.js';

function pickName(command, flags) {
  return String(flagValue(flags, 'name', command.argument('link') || '') || '').trim();
}

function optionsFromFlags(flags) {
  return {
    dryRun: flagOn(flags, 'dry-run', 'dry', 'plan'),
    force: flagOn(flags, 'force', 'f'),
    backup: !flagOn(flags, 'no-backup'),
    verify: !flagOn(flags, 'no-verify'),
    relative: flagOn(flags, 'absolute') ? false : !flagOn(flags, 'no-relative'),
    allowOutsideRoot: flagOn(flags, 'allow-outside-root'),
    dangerouslyDeleteTarget: flagOn(flags, 'dangerously-delete-target'),
    copyOnUnsupported: !flagOn(flags, 'no-copy-fallback'),
    strategy: flagOn(flags, 'copy')
      ? 'copy'
      : String(flagValue(flags, 'strategy', flagValue(flags, 'mode', '')) || '').trim() || undefined,
  };
}

export class StorageLinkCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'storage:link {link}';
    this.aliases = ['fs:link', 'rnfs:link', 'storage:publish'];
    this.description = 'Create production-safe public storage links, e.g. public/assets/images -> public/storage.';
  }

  async handle() {
    const flags = parseFlags();
    const name = pickName(this, flags);
    const from = flagValue(flags, 'from', flagValue(flags, 'source', undefined));
    const to = flagValue(flags, 'to', flagValue(flags, 'target', undefined));
    const url = flagValue(flags, 'url', undefined);
    const root = flagValue(flags, 'root', undefined);
    const options = optionsFromFlags(flags);

    const links = selectLinks(this.app, {
      name,
      from,
      to,
      url,
      root,
      relative: options.relative,
      strategy: options.strategy,
      copyOnUnsupported: options.copyOnUnsupported,
    });

    if (!links.length) {
      throw new Error(`No filesystem link matched${name ? ` [${name}]` : ''}. Check config/filesystem.js links.`);
    }

    const results = [];
    for (const link of links) {
      results.push(await createStorageLink(link, options));
    }

    const payload = {
      ok: results.every((item) => item.ok),
      dryRun: options.dryRun,
      links: results.map(summarizeLinkResult),
    };

    if (flagOn(flags, 'json')) return payload;

    if (options.dryRun) this.info('Storage link plan:');
    else this.success(`Storage link operation completed for ${results.length} link(s).`);

    this.table(tableRowsForLinks(results));

    for (const result of results) {
      if (result.action === 'copy-fallback') {
        this.warning(`Link [${result.link.name}] used copy fallback because symlinks are unavailable for this environment.`);
      }
      if (result.backupPath) this.info(`Backup created: ${result.backupPath}`);
    }

    return payload;
  }
}

export default StorageLinkCommand;
