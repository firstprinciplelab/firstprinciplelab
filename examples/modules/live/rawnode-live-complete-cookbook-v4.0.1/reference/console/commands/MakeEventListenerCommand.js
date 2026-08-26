'use strict';

// src/console/commands/MakeEventListenerCommand.js

import { Command } from '../Command.js';
import {
  ensureDir,
  assertNotExists,
  normalizeName,
  resolveAppRoot,
} from '../utils/GeneratorUtils.js';
import fs from 'node:fs/promises';
import path from 'node:path';

function toClassName(input) {
  const s = String(input || '')
    .replace(/\.js$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NewEventListener';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'L' + out;
  return out.endsWith('Listener') ? out : out + 'Listener';
}

function toJobClassName(base) {
  return base.endsWith('Job') ? base : base + 'Job';
}

function toEventName(base) {
  return base
    .replace(/([a-z0-9])([A-Z])/g, '$1:$2')
    .toLowerCase();
}

function renderEventListener({ relPath, className, jobClass, eventName }) {
  return `'use strict';

// ${relPath}

import ${jobClass} from '#app/Jobs/${jobClass}.js';

/**
 * Event → Job Listener.
 *
 * Listens for the "${eventName}" event
 * and forwards it into ${jobClass}.
 *
 * Register in config/events.js:
 *   listeners: {
 *     '${eventName}': ['@listeners/${className}'],
 *   }
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
    this.job = new ${jobClass}(app);
  }

  async handle(event) {
    // Forward payload + context to job
    await this.job.handle(event.payload, event.context);
  }
}
`;
}

export class MakeEventListenerCommand extends Command {
  signature = 'make:event:listener {name}';
  description = 'Create a listener that forwards an event into a job';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error(
        'Name is required. Example: make:event:listener UserRegistered'
      );
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const baseName = rawBase;

    const listenerClass = toClassName(baseName);
    const jobClass = toJobClassName(baseName);
    const eventName = toEventName(baseName);
    const dirParts = parts.map(toClassName);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Listeners', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${listenerClass}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderEventListener({
      relPath,
      className: listenerClass,
      jobClass,
      eventName,
    });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Event → Job listener created: ${relPath}`);
    this.info(`Listens for event: "${eventName}"`);
    this.info(`Forwards to job: ${jobClass}`);
  }
}
