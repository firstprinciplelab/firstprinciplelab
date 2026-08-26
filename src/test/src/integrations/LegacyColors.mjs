'use strict';

import { stripTerminalControls } from '../internal/escaping.mjs';

const DEFINITIONS = Object.freeze({
  bold: [1, 22], dim: [2, 22], italic: [3, 23], underline: [4, 24], inverse: [7, 27],
  black: [30, 39], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39],
  magenta: [35, 39], cyan: [36, 39], white: [37, 39], gray: [90, 39], grey: [90, 39],
  bgBlack: [40, 49], bgRed: [41, 49], bgGreen: [42, 49], bgYellow: [43, 49], bgBlue: [44, 49],
  bgMagenta: [45, 49], bgCyan: [46, 49], bgWhite: [47, 49],
});

function enabled(options = {}) {
  if (options.forceLevel === 0 || options.level === 0 || process.env.NO_COLOR != null || process.env.FORCE_COLOR === '0') return false;
  if (options.forceLevel > 0 || options.level > 0 || process.env.FORCE_COLOR) return true;
  return Boolean(process.stdout.isTTY);
}

function compile(styles, value, options) {
  const text = String(value ?? '');
  if (!enabled(options)) return stripTerminalControls(text);
  let open = '';
  let close = '';
  for (const style of styles) {
    const definition = DEFINITIONS[style];
    if (!definition) continue;
    open += `\x1b[${definition[0]}m`;
    close = `\x1b[${definition[1]}m${close}`;
  }
  return `${open}${stripTerminalControls(text)}${close}`;
}

function chain(styles = []) {
  const target = function colors(value, options = {}) { return compile(styles, value, options); };
  return new Proxy(target, {
    get(_target, property) {
      if (property === 'strip' || property === 'stripAnsi') return stripTerminalControls;
      if (property === 'enabled') return enabled();
      if (property === 'supportsColor') return enabled() ? { level: 1, hasBasic: true, has256: false, has16m: false } : false;
      if (property === 'toString') return () => '[RawNode Test colors compatibility facade]';
      if (typeof property === 'string' && DEFINITIONS[property]) return chain([...styles, property]);
      return Reflect.get(target, property);
    },
    apply(_target, _thisArg, args) { return compile(styles, args[0], args[1] || {}); },
  });
}

export const colors = chain();
export default colors;
