'use strict';
import ChatDoctorCommand from './ChatDoctorCommand.js';
import ChatManifestCommand from './ChatManifestCommand.js';
import ChatReconcileCommand from './ChatReconcileCommand.js';
import ChatPresenceCommand from './ChatPresenceCommand.js';
import ChatProbeCommand from './ChatProbeCommand.js';
export const CHAT_COMMANDS = Object.freeze([ChatDoctorCommand, ChatManifestCommand, ChatReconcileCommand, ChatPresenceCommand, ChatProbeCommand]);
export function registerChatCommands(app) {
  const registered = [];
  for (const Command of CHAT_COMMANDS) {
    const sample = new Command(app);
    const name = String(sample.signature).trim().split(/\s+/u)[0];
    const key = `command.${name}`;
    if (has(app, key)) continue;
    bind(app, key, () => new Command(app));
    try { (app.container || app).tag?.(key, 'console.command'); } catch {}
    registered.push(name);
  }
  return registered;
}
function has(app, key) { try { return app?.has?.(key) || app?.container?.has?.(key) || false; } catch { return false; } }
function bind(app, key, factory) {
  if (typeof app?.singleton === 'function') return app.singleton(key, factory);
  if (typeof app?.container?.singleton === 'function') return app.container.singleton(key, factory);
  throw new TypeError(`Application cannot register singleton '${key}'.`);
}
