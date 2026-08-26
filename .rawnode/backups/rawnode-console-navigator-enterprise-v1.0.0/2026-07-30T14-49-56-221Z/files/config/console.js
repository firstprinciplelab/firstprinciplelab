'use strict';

// config/console.js

const TRUE = new Set(['1', 'true', 'yes', 'y', 'on', 'enable', 'enabled']);
const FALSE = new Set(['0', 'false', 'no', 'n', 'off', 'disable', 'disabled']);

function bool(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (TRUE.has(normalized)) return true;
  if (FALSE.has(normalized)) return false;
  return fallback;
}

function list(name, fallback = []) {
  const value = process.env[name];
  if (value === undefined || value === null || value === '') return [...fallback];
  return String(value).split(',').map((x) => x.trim()).filter(Boolean);
}

const env = process.env.APP_ENV || process.env.NODE_ENV || 'development';
const production = env === 'production';

export default {
  enabled: bool('CONSOLE_ENABLED', true),
  env,
  failFast: bool('CONSOLE_FAIL_FAST', production),
  bootSummary: bool('CONSOLE_BOOT_SUMMARY', false),
  strict: bool('CONSOLE_STRICT', false),
  exposeAppHelpers: bool('CONSOLE_APP_HELPERS', true),

  discover: {
    enabled: bool('CONSOLE_AUTO_DISCOVER', true),
    recursive: bool('CONSOLE_DISCOVER_RECURSIVE', true),
    once: bool('CONSOLE_DISCOVER_ONCE', true),
    paths: list('CONSOLE_DISCOVER_PATHS', [
      'src/console/commands',
      'app/Console/Commands',
      'app/Commands',
    ]),
  },

  commands: {
    providerCommands: bool('CONSOLE_PROVIDER_COMMANDS', true),
    tagCommands: bool('CONSOLE_TAG_COMMANDS', true),
    bindings: list('CONSOLE_COMMAND_BINDINGS', [
      'command.live.doctor',
      'command.session.doctor',
      'command.faker.doctor',
      'command.cache.doctor',
      'command.view.doctor',
    ]),
  },

  health: {
    onBoot: bool('CONSOLE_HEALTH_ON_BOOT', false),
    requireCommands: bool('CONSOLE_REQUIRE_COMMANDS', false),
  },

  execution: {
    suppressTransportAutoStart: bool('CONSOLE_SUPPRESS_TRANSPORT_AUTOSTART', true),
    suppressBackgroundAutoStart: bool('CONSOLE_SUPPRESS_BACKGROUND_AUTOSTART', true),
    suppressLifecycleOutput: bool('CONSOLE_SUPPRESS_LIFECYCLE_OUTPUT', true),
    installRuntimeStartGuard: bool('CONSOLE_RUNTIME_START_GUARD', true),
  },

  signals: {
    enabled: bool('CONSOLE_SIGNALS', true),
  },
};