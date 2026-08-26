'use strict';

// src/console/commands/_UdpCommandSupport.js
// Shared, dependency-free helpers for RawNode UDP console commands.

export function safeResolve(app, key, fallback = null) {
  try {
    if (app && typeof app.resolve === 'function') {
      const value = app.resolve(key);
      return value === undefined ? fallback : value;
    }
  } catch {}
  return fallback;
}

export function requireUdpManager(app, injected = null) {
  const manager = injected || safeResolve(app, 'udp.manager', null);
  if (!manager) {
    const error = new Error(
      'RawNode UDP manager is not available. Ensure UdpServiceProvider is registered before running this command.',
    );
    error.name = 'UdpConsoleCommandError';
    error.code = 'UDP_MANAGER_UNAVAILABLE';
    throw error;
  }
  return manager;
}

export function normalizeServer(value) {
  const server = String(value ?? '').trim();
  return server || null;
}

export function flagOn(command, ...names) {
  const flags = command?.flags || command?.args || Object.create(null);
  return names.some((name) => {
    const canonical = String(name || '').replace(/^--/, '');
    const value = flags[canonical] ?? flags[`--${canonical}`];
    if (value === true) return true;
    if (value === false || value == null) return false;
    return ['1', 'true', 'yes', 'y', 'on', 'enabled'].includes(String(value).trim().toLowerCase());
  });
}

export function writeCommandValue(command, value, output = null) {
  if (command?._jsonMode && !output) return value;

  const text = typeof value === 'string'
    ? value
    : JSON.stringify(value, null, 2);

  if (output && typeof output.write === 'function') output.write(`${text}\n`);
  else if (output && typeof output.log === 'function') output.log(text);
  else if (command && typeof command.line === 'function') command.line(text);
  else console.log(text);

  return value;
}

export function legacyServerArgument(args) {
  if (Array.isArray(args)) return normalizeServer(args[0]);
  if (args && typeof args === 'object') return normalizeServer(args.server ?? args[0]);
  return null;
}
