'use strict';

// src/console/commands/MakeObserverEventCommand.js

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
  if (parts.length === 0) return 'NewObserverEvent';

  let out = parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  if (/^[0-9]/.test(out)) out = 'O' + out;
  return out.endsWith('Observer') ? out : out + 'Observer';
}

function toEventClassName(base) {
  return base.endsWith('Event') ? base : base + 'Event';
}

function toEventName(base) {
  return base
    .replace(/([a-z0-9])([A-Z])/g, '$1:$2')
    .toLowerCase();
}

function renderObserverEvent({ relPath, className, modelName, eventClass, eventName }) {
  return `'use strict';

// ${relPath}

import ${eventClass} from '#app/Events/${eventClass}.js';

/**
 * Observer → Event bridge.
 *
 * This observer listens to model lifecycle hooks and
 * dispatches domain events via the event bus.
 *
 * Example registration:
 *   UserModel.observe(new ${className}(app))
 */
export default class ${className} {
  constructor(app) {
    this.app = app;
    this.events = app.resolve('events');
  }

  /**
   * After a model is created.
   */
  async created(model) {
    this.events.dispatch(
      new ${eventClass}({
        model: '${modelName}',
        action: 'created',
        data: model,
      })
    );
  }

  /**
   * After a model is updated.
   */
  async updated(model) {
    this.events.dispatch(
      new ${eventClass}({
        model: '${modelName}',
        action: 'updated',
        data: model,
      })
    );
  }

  /**
   * After a model is deleted.
   */
  async deleted(model) {
    this.events.dispatch(
      new ${eventClass}({
        model: '${modelName}',
        action: 'deleted',
        data: model,
      })
    );
  }
}
`;
}

export class MakeObserverEventCommand extends Command {
  signature = 'make:observer:event {name}';
  description = 'Create an observer that bridges model lifecycle events to domain events';

  async handle() {
    const name = this.argument('name');
    if (!name) {
      return this.error(
        'Name is required. Example: make:observer:event User'
      );
    }

    const normalized = normalizeName(name);
    const parts = normalized.split('/').filter(Boolean);

    const rawBase = parts.pop();
    const modelName = rawBase;
    const observerClass = toClassName(rawBase);
    const dirParts = parts.map(toClassName);

    const eventClass = toEventClassName(rawBase);
    const eventName = toEventName(rawBase);

    const appRoot = resolveAppRoot(this.app);
    const outDir = path.join(appRoot, 'app', 'Observers', ...dirParts);

    await ensureDir(outDir);

    const filePath = path.join(outDir, `${observerClass}.js`);
    await assertNotExists(filePath);

    const relPath = path.relative(appRoot, filePath).replace(/\\/g, '/');
    const code = renderObserverEvent({
      relPath,
      className: observerClass,
      modelName,
      eventClass,
      eventName,
    });

    await fs.writeFile(filePath, code, 'utf8');
    this.info(`Observer-event bridge created: ${relPath}`);
  }
}
