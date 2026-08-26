'use strict';

// src/console/commands/StorageDoctorCommand.js

import { Command } from '../Command.js';
import { parseFlags, flagOn, flagValue } from './LiveCommandSupport.js';
import {
  inspectStorageLink,
  selectLinks,
  tableRowsForLinks,
} from '../utils/StorageLinkUtils.js';

export class StorageDoctorCommand extends Command {
  constructor(app) {
    super(app);
    this.signature = 'storage:doctor {link}';
    this.aliases = ['fs:doctor', 'rnfs:doctor'];
    this.description = 'Diagnose public storage link configuration, conflicts, broken links, and URL mapping.';
  }

  async handle() {
    const flags = parseFlags();
    const name = String(flagValue(flags, 'name', this.argument('link') || '') || '').trim();
    const root = flagValue(flags, 'root', undefined);
    const links = selectLinks(this.app, { name, root });

    if (!links.length) throw new Error(`No filesystem link matched${name ? ` [${name}]` : ''}.`);

    const inspected = [];
    const issues = [];

    for (const link of links) {
      const status = await inspectStorageLink(link);
      inspected.push({ link, after: status });

      if (!status.sourceExists) issues.push({ link: link.name, level: link.required ? 'error' : 'warning', message: `Source missing: ${link.source}` });
      if (status.status === 'broken') issues.push({ link: link.name, level: 'error', message: `Broken symlink: ${link.target}` });
      if (status.status === 'conflict') issues.push({ link: link.name, level: 'error', message: `Target exists but does not point to source: ${link.target}` });
      if (status.status === 'not-linked') issues.push({ link: link.name, level: 'warning', message: `Target is not linked yet: ${link.target}` });
    }

    const ok = !issues.some((item) => item.level === 'error');
    const payload = { ok, issues, links: inspected.map((item) => item.after) };

    if (flagOn(flags, 'json')) return payload;

    this.table(tableRowsForLinks(inspected));

    if (!issues.length) {
      this.success('Storage links look healthy.');
    } else {
      this.section('Storage link diagnostics');
      for (const issue of issues) {
        issue.level === 'error'
          ? this.error(`[${issue.link}] ${issue.message}`)
          : this.warning(`[${issue.link}] ${issue.message}`);
      }
    }

    return payload;
  }
}

export default StorageDoctorCommand;
