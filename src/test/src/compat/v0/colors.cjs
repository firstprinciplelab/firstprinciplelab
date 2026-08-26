'use strict';

const DEFINITIONS = Object.freeze({
  bold: [1, 22], dim: [2, 22], italic: [3, 23], underline: [4, 24], inverse: [7, 27],
  black: [30, 39], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39],
  magenta: [35, 39], cyan: [36, 39], white: [37, 39], gray: [90, 39], grey: [90, 39],
  bgBlack: [40, 49], bgRed: [41, 49], bgGreen: [42, 49], bgYellow: [43, 49], bgBlue: [44, 49],
  bgMagenta: [45, 49], bgCyan: [46, 49], bgWhite: [47, 49],
});
const CONTROL = /[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d\/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))|[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
function strip(value) { return String(value ?? '').replace(CONTROL, ''); }
function enabled(options = {}) {
  if (options.forceLevel === 0 || options.level === 0 || process.env.NO_COLOR != null || process.env.FORCE_COLOR === '0') return false;
  if (options.forceLevel > 0 || options.level > 0 || process.env.FORCE_COLOR) return true;
  return Boolean(process.stdout.isTTY);
}
function render(styles, value, options = {}) {
  const text = strip(value);
  if (!enabled(options)) return text;
  let open = ''; let close = '';
  for (const style of styles) { const pair = DEFINITIONS[style]; if (pair) { open += `\x1b[${pair[0]}m`; close = `\x1b[${pair[1]}m${close}`; } }
  return `${open}${text}${close}`;
}
function chain(styles = []) {
  const fn = (value, options) => render(styles, value, options);
  return new Proxy(fn, {
    get(target, property) {
      if (property === 'strip' || property === 'stripAnsi') return strip;
      if (property === 'enabled') return enabled();
      if (property === 'supportsColor') return enabled() ? { level: 1, hasBasic: true, has256: false, has16m: false } : false;
      if (typeof property === 'string' && DEFINITIONS[property]) return chain(styles.concat(property));
      return Reflect.get(target, property);
    },
  });
}
module.exports = chain();
