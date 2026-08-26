'use strict';

// src/console/commands/StorageLinksCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue } from './LiveCommandSupport.js';
import {
  inspectStorageLink,
  selectLinks,
  tableRowsForLinks,
} from '../utils/StorageLinkUtils.js';

export class StorageLinksCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'storage:links {link}';
    this.aliases = ['fs:links', 'rnfs:links', 'storage:link-status'];
    this.description = 'List configured filesystem/public storage links and their health status.';
  }

  async handle() {
    const flags = parseFlags();
    const name = String(flagValue(flags, 'name', this.argument('link') || '') || '').trim();
    const root = flagValue(flags, 'root', undefined);
    const from = flagValue(flags, 'from', flagValue(flags, 'source', undefined));
    const to = flagValue(flags, 'to', flagValue(flags, 'target', undefined));
    const url = flagValue(flags, 'url', undefined);

    const links = selectLinks(this.app, { name, root, from, to, url });
    const inspected = [];
    for (const link of links) inspected.push({ link, after: await inspectStorageLink(link) });

    const payload = {
      ok: inspected.every((item) => ['linked', 'not-linked', 'source-missing'].includes(item.after.status)),
      links: inspected.map((item) => item.after),
    };

    if (flagOn(flags, 'json')) return payload;

    this.table(tableRowsForLinks(inspected));
    return payload;
  }
}

export default StorageLinksCommand;
