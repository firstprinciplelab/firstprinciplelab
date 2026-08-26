'use strict';

// src/console/commands/MakeEventCommand.js

import { Command } from "../Command.js";
import {
  ensureDir,
  assertNotExists,
  normalizeName,
  resolveAppRoot,
  parseFlags,
} from "../utils/GeneratorUtils.js";
import fs from "node:fs/promises";
import path from "node:path";

function toClassName(input) {
  const s = String(input || "")
    .replace(/\.js$/i, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim();

  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "NewEvent";

  let out = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  if (/^[0-9]/.test(out)) out = "E" + out;
  return out;
}

function deriveEventName(className) {
  // If the class ends with "Event", strip it for eventName derivation
  const base = className.endsWith("Event") && className.length > 5
    ? className.slice(0, -5)
    : className;

  const spaced = base
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");

  const tokens = spaced
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.toLowerCase());

  return tokens.join(":") || "event:unknown";
}

function renderPlainEvent({ relPath, className, eventName }) {
  return `'use strict';

// ${relPath}

import { Event } from '#events/Event.js';

/**
 * Example dispatch:
 *   const events = app.resolve('events');
 *   events.dispatch(new ${className}({ foo: 'bar' }));
 */
export class ${className} extends Event {
  static eventName = ${JSON.stringify(eventName)};

  constructor(payload = {}, meta = {}) {
    super(payload, meta);
  }
}
`;
}

function renderBroadcastEvent({ relPath, className, eventName }) {
  return `'use strict';

// ${relPath}

import { Event } from '#events/Event.js';
import { Broadcastable } from '#events/Broadcastable.js';

/**
 * Broadcastable event scaffold.
 * - Your Broadcastable mixin uses broadcastChannel()/broadcastAs()
 * - We also add Laravel-ish aliases broadcastOn()/broadcastName()
 */
export class ${className} extends Broadcastable(Event) {
  static eventName = ${JSON.stringify(eventName)};

  constructor(payload = {}, meta = {}) {
    super(payload, meta);
  }

  // Override channel / name as needed
  broadcastChannel() {
    return 'public';
  }

  broadcastAs() {
    return this.constructor.eventName || this.constructor.name;
  }

  // Aliases (quality-of-life)
  broadcastOn() {
    return this.broadcastChannel();
  }

  broadcastName() {
    return this.broadcastAs();
  }
}
`;
}

export class MakeEventCommand extends Command {
  signature = "make:event {name}";
  description = "Create a new event class in app/Events (use --broadcast to scaffold a Broadcastable event).";

  async handle() {
  const name = this.argument("name");
  if (!name) {
    return this.error("Event name is required. Example: make:event UserRegistered");
  }

  const argv = process.argv.slice(2);
  const flags = parseFlags(argv);

  const broadcast = !!(flags["--broadcast"] || flags["-b"]);
  const explicitEventName =
    flags["--event"] ||
    flags["--eventName"] ||
    flags["--event-name"] ||
    flags["--name"] ||
    null;

  const normalized = normalizeName(name);
  const parts = normalized.split("/").filter(Boolean);

  const rawBase = parts.pop();
  const className = toClassName(rawBase);
  const dirParts = parts.map(toClassName);

  const appRoot = resolveAppRoot(this.app);
  const outDir = path.join(appRoot, "app", "Events", ...dirParts);

  await ensureDir(outDir);

  const filePath = path.join(outDir, `${className}.js`);
  await assertNotExists(filePath);

  const eventName = explicitEventName
    ? String(explicitEventName)
    : deriveEventName(className);

  const relPath = path.relative(appRoot, filePath).replace(/\\/g, "/");

  const code = broadcast
    ? renderBroadcastEvent({ relPath, className, eventName })
    : renderPlainEvent({ relPath, className, eventName });

  await fs.writeFile(filePath, code, "utf8");
  this.info(`Event created: ${relPath}`);
  this.info(`eventName: ${eventName}`);
}

}
