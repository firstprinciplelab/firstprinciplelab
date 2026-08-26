'use strict';

import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { stripTerminalControls } from '../internal/escaping.mjs';

const CODES = Object.freeze({
  reset: [0, 0], bold: [1, 22], dim: [2, 22], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39], magenta: [35, 39], cyan: [36, 39], gray: [90, 39],
});

function internalEnabled(config, stream) {
  if (config.colors.enabled === false || process.env.NO_COLOR != null) return false;
  if (config.colors.level === 0 || process.env.FORCE_COLOR === '0') return false;
  if (config.colors.enabled === true || config.colors.level > 0 || process.env.FORCE_COLOR) return true;
  return Boolean(stream?.isTTY);
}

function internalStyler(config, stream) {
  const enabled = internalEnabled(config, stream);
  const apply = (name, value) => {
    const text = stripTerminalControls(value);
    if (!enabled) return text;
    const code = CODES[name];
    return code ? `\x1b[${code[0]}m${text}\x1b[${code[1]}m` : text;
  };
  const api = { enabled, strip: stripTerminalControls, dispose: async () => {} };
  for (const name of Object.keys(CODES)) api[name] = (value) => apply(name, value);
  return api;
}

async function loadConfiguredModule(value, rootDir) {
  if (!value) return import('rawnode-colors');
  if (typeof value !== 'string') return value;
  const specifier = value.startsWith('.') || path.isAbsolute(value) ? pathToFileURL(path.resolve(rootDir, value)).href : value;
  return import(specifier);
}

export async function createTerminalStyler(config, stream = process.stdout) {
  if (config.colors.enabled === false) return internalStyler(config, stream);
  try {
    const module = await loadConfiguredModule(config.colors.module, config.rootDir);
    const create = module.createColors || module.default?.createColors;
    const colors = typeof create === 'function'
      ? create({
          profile: config.colors.profile || 'safe',
          forcedLevel: config.colors.level,
          stream,
          legacy: true,
          terminal: { manageSignals: false },
        })
      : module.default;
    if (!colors || typeof colors !== 'function') throw new TypeError('Configured colors module does not expose a callable colors instance.');
    const style = (name) => (value) => {
      const candidate = colors[name];
      return typeof candidate === 'function' ? candidate(stripTerminalControls(value)) : stripTerminalControls(value);
    };
    return {
      enabled: colors.capabilities?.().level > 0,
      strip: (value) => colors.strip?.(value) ?? stripTerminalControls(value),
      bold: style('bold'), dim: style('dim'), red: style('red'), green: style('green'), yellow: style('yellow'), blue: style('blue'), magenta: style('magenta'), cyan: style('cyan'), gray: style('gray'), reset: style('reset'),
      dispose: async () => { await colors.dispose?.(); },
      raw: colors,
    };
  } catch {
    return internalStyler(config, stream);
  }
}
