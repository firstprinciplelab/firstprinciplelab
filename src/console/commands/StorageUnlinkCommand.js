'use strict';

// src/console/commands/StorageUnlinkCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue } from './LiveCommandSupport.js';
import {
  selectLinks,
  summarizeLinkResult,
  tableRowsForLinks,
  unlinkStorageLink,
} from '../utils/StorageLinkUtils.js';

export class StorageUnlinkCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'storage:unlink {link}';
    this.aliases = ['fs:unlink', 'rnfs:unlink'];
    this.description = 'Remove configured public storage links safely without deleting uploaded files.';
  }

  async handle() {
    const flags = parseFlags();
    const name = String(flagValue(flags, 'name', this.argument('link') || '') || '').trim();
    const root = flagValue(flags, 'root', undefined);
    const from = flagValue(flags, 'from', flagValue(flags, 'source', undefined));
    const to = flagValue(flags, 'to', flagValue(flags, 'target', undefined));

    const links = selectLinks(this.app, { name, root, from, to });
    if (!links.length) throw new Error(`No filesystem link matched${name ? ` [${name}]` : ''}.`);

    const options = {
      dryRun: flagOn(flags, 'dry-run', 'dry', 'plan'),
      force: flagOn(flags, 'force', 'f'),
      allowOutsideRoot: flagOn(flags, 'allow-outside-root'),
      dangerouslyDeleteTarget: flagOn(flags, 'dangerously-delete-target'),
    };

    const results = [];
    for (const link of links) results.push(await unlinkStorageLink(link, options));

    const payload = {
      ok: results.every((item) => item.ok),
      dryRun: options.dryRun,
      links: results.map(summarizeLinkResult),
    };

    if (flagOn(flags, 'json')) return payload;

    options.dryRun
      ? this.info('Storage unlink plan:')
      : this.success(`Storage unlink operation completed for ${results.length} link(s).`);

    this.table(tableRowsForLinks(results));
    return payload;
  }
}

export default StorageUnlinkCommand;
