'use strict';

import { commandNamespace, firstToken, normalizeName, uniqueStrings } from '../support/values.js';

export const COMMAND_PROCESS_MODES = Object.freeze({
  FINITE: 'finite',
  LONG_RUNNING: 'long-running',
});

const BOOT_PROFILES = new Set(['none', 'registration', 'environment', 'config', 'application', 'full']);
const EXPLICIT_SERVER_COMMANDS = new Set(['serve']);
const LONG_RUNNING_COMMANDS = new Set(['serve', 'assets:watch', 'events:tail', 'schedule:work']);
const NO_BOOT_COMMANDS = new Set([
  'about', 'completion', 'clear:cache', 'recipe:list', 'schedule:list',
]);
const NO_BOOT_NAMESPACES = new Set(['make', 'command', 'console', 'assets']);

const NAMESPACE_REQUIREMENTS = Object.freeze({
  access: ['access'],
  auth: ['auth'],
  cache: ['cache'],
  db: ['mongo'],
  editor: ['editor'],
  events: ['events'],
  event: ['events'],
  faker: ['faker'],
  fs: ['storage'],
  hash: ['hash'],
  http: ['http'],
  jwt: ['jwt'],
  live: ['live'],
  mail: ['mailer'],
  mongo: ['mongo'],
  payment: ['payment'],
  phone: ['phone'],
  pm: ['pm'],
  rawmongo: ['mongo'],
  redis: ['redis'],
  routes: ['routes'],
  route: ['routes'],
  session: ['session'],
  storage: ['storage'],
  tcp: ['tcp'],
  test: ['test'],
  udp: ['udp'],
  unified: ['unified.manager'],
  validator: ['validator.manager'],
  view: ['view'],
  websocket: ['websocket'],
  ws: ['websocket'],
});

function bool(value, fallback = false) {
  return value === undefined ? fallback : value === true;
}

function normalizeBoot(value, fallback = 'application') {
  const normalized = String(value || fallback).trim().toLowerCase();
  return BOOT_PROFILES.has(normalized) ? normalized : fallback;
}

function inferBoot(name, namespace) {
  if (EXPLICIT_SERVER_COMMANDS.has(name)) return 'full';
  if (name.startsWith('env:')) return name === 'env:reload' ? 'application' : 'environment';
  if (namespace === 'config') return 'config';
  if (NO_BOOT_COMMANDS.has(name) || NO_BOOT_NAMESPACES.has(namespace)) return 'none';
  return 'application';
}

function inferProcessMode(name) {
  return LONG_RUNNING_COMMANDS.has(name)
    ? COMMAND_PROCESS_MODES.LONG_RUNNING
    : COMMAND_PROCESS_MODES.FINITE;
}

function normalizeProcessMode(value, fallback) {
  const normalized = String(value || fallback).trim().toLowerCase();
  return normalized === COMMAND_PROCESS_MODES.LONG_RUNNING
    ? COMMAND_PROCESS_MODES.LONG_RUNNING
    : COMMAND_PROCESS_MODES.FINITE;
}

/**
 * Apply RawNode's invocation policy to a command descriptor without removing
 * any command-supplied metadata. Only the exact `serve` command is granted
 * transport ownership by the built-in policy. Custom commands must opt in
 * explicitly and can still be denied by deployment policy or the primitive
 * listener guard.
 */
export function commandRuntimePolicy(input = {}, overrides = {}) {
  const signature = String(overrides.signature || input.signature || input.name || '').trim();
  const name = normalizeName(overrides.name || input.name || firstToken(signature));
  const namespace = String(overrides.namespace || input.namespace || commandNamespace(name)).trim().toLowerCase();
  const metadata = { ...(input.metadata || {}), ...(overrides.metadata || {}) };
  const explicit = EXPLICIT_SERVER_COMMANDS.has(name);
  const processMode = normalizeProcessMode(
    overrides.processMode ?? input.processMode ?? metadata.processMode,
    inferProcessMode(name),
  );

  const suppliedTransportPermission = overrides.allowTransportStart
    ?? input.allowTransportStart
    ?? metadata.allowTransportStart;
  const suppliedTransportAutoPermission = overrides.allowTransportAutoStart
    ?? input.allowTransportAutoStart
    ?? metadata.allowTransportAutoStart;
  const suppliedBackgroundPermission = overrides.allowBackgroundStart
    ?? input.allowBackgroundStart
    ?? metadata.allowBackgroundStart;
  const suppliedBackgroundAutoPermission = overrides.allowBackgroundAutoStart
    ?? input.allowBackgroundAutoStart
    ?? metadata.allowBackgroundAutoStart;

  const allowTransportStart = explicit || bool(suppliedTransportPermission, false);
  // Provider configuration is never sufficient to start listeners during a
  // console boot. Serve starts the canonical manager explicitly after boot.
  const allowTransportAutoStart = bool(suppliedTransportAutoPermission, false);
  const allowBackgroundStart = explicit
    || LONG_RUNNING_COMMANDS.has(name)
    || bool(suppliedBackgroundPermission, false);
  const allowBackgroundAutoStart = explicit
    ? bool(suppliedBackgroundAutoPermission, true)
    : bool(suppliedBackgroundAutoPermission, false);

  const requirements = uniqueStrings([
    ...(input.requires || []),
    ...(overrides.requires || []),
    ...(NAMESPACE_REQUIREMENTS[namespace] || []),
    ...(explicit ? ['unified.manager'] : []),
  ]);
  const optional = uniqueStrings([
    ...(input.optional || []),
    ...(overrides.optional || []),
    'logger',
  ]);

  return Object.freeze({
    name,
    signature: signature || name,
    namespace,
    boot: normalizeBoot(overrides.boot ?? input.boot ?? metadata.boot, inferBoot(name, namespace)),
    requires: Object.freeze(requirements),
    optional: Object.freeze(optional),
    processMode,
    allowTransportStart,
    allowTransportAutoStart,
    allowBackgroundStart,
    allowBackgroundAutoStart,
    ownsProcess: processMode === COMMAND_PROCESS_MODES.LONG_RUNNING,
    explicitServerCommand: explicit,
  });
}

export function applyCommandRuntimePolicy(input = {}, overrides = {}) {
  const policy = commandRuntimePolicy(input, overrides);
  return {
    ...input,
    ...overrides,
    name: policy.name,
    signature: policy.signature,
    namespace: policy.namespace,
    boot: policy.boot,
    requires: [...policy.requires],
    optional: [...policy.optional],
    processMode: policy.processMode,
    allowTransportStart: policy.allowTransportStart,
    allowTransportAutoStart: policy.allowTransportAutoStart,
    allowBackgroundStart: policy.allowBackgroundStart,
    allowBackgroundAutoStart: policy.allowBackgroundAutoStart,
    metadata: {
      ...(input.metadata || {}),
      ...(overrides.metadata || {}),
      runtimePolicy: {
        processMode: policy.processMode,
        allowTransportStart: policy.allowTransportStart,
        allowTransportAutoStart: policy.allowTransportAutoStart,
        allowBackgroundStart: policy.allowBackgroundStart,
        allowBackgroundAutoStart: policy.allowBackgroundAutoStart,
        explicitServerCommand: policy.explicitServerCommand,
      },
    },
  };
}

export function isExplicitServerCommand(value) {
  const name = normalizeName(typeof value === 'string' ? value : value?.name || value?.meta?.name);
  return EXPLICIT_SERVER_COMMANDS.has(name);
}

export function commandMayOwnTransports(value) {
  if (isExplicitServerCommand(value)) return true;
  return value?.allowTransportStart === true || value?.meta?.allowTransportStart === true;
}

export default commandRuntimePolicy;

