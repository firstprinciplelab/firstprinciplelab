
'use strict';
import colors from "../color-functions/index.js";
import util from "node:util";


// src/submodules/core/index.js

// Bridge to the advanced chainable formatter + pure color math// moved import for colors   // chainable surface
const fns = colors.fns;                         // pure math & utilities// moved import for util


// Use the main façade for accurate grapheme/width when available
let ColorsMain = null;
try { ColorsMain = await import("../colors/index.js"); } catch (_e) { /* optional */ }


// -------------------------- Observability (cheap) ----------------------------
const __metrics = {
  themes_created: 0,
  status_calls_total: 0,
};

function metrics() {
  return {
    themes_created: __metrics.themes_created,
    status_calls_total: __metrics.status_calls_total,
  };
}

function visibleLen(s) {
  try {
    if (ColorsMain && typeof ColorsMain.visibleLength === 'function') {
      return ColorsMain.visibleLength(String(s));
    }
  } catch (_e) { /* ignore */ }
  // Fallback: grapheme-ish
  return Array.from(String(s)).length;
}

function cellColsForCharToken(tok) {
  const v = String(tok);
  if (v === 'space2' || v === '__') return 2;
  if (v === 'space') return 1;
  if (/^u[0-9a-fA-F]{4,6}$/.test(v) === true) return 1;
  return Array.from(v).length || 1;
}

function stopsToString(stops) {
  // accept array of strings or SRGB-ish objects
  const arr = Array.isArray(stops) ? stops : [stops];
  const out = new Array(arr.length);
  for (let i = 0; i < arr.length; i += 1) {
    const s = arr[i];
    out[i] = (typeof s === 'string') ? s : fns.stringify(s, 'hex');
  }
  return out.join(',');
}

const ROLE_GRADIENTS = Object.freeze({
  error:   ['#ef4444', '#7f1d1d'],
  warn:    ['#f59e0b', '#7c2d12'],
  info:    ['#22d3ee', '#0ea5e9'],
  success: ['#10b981', '#065f46'],
  debug:   ['#a78bfa', '#4c1d95'],
  prompt:  ['#9333ea', '#7c3aed'],
});

function roleStops(type, theme, opts) {
  if (opts && opts.gradient) return Array.isArray(opts.gradient) ? opts.gradient : String(opts.gradient).split(/\s*,\s*/);
  if (theme && theme.brand) {
    // Slightly vary brand for nicer two-stop ramp
    return [ fns.lighten(theme.brand, -0.18), fns.lighten(theme.brand, 0.18) ];
  }
  return ROLE_GRADIENTS[type] || ROLE_GRADIENTS.info;
}


// ---------------------------- Helpers (pure) ---------------------------------
const DEFAULT_MIN_CONTRAST = 4.5;

function toHex(color) {
  // Use engine stringify; safe for SRGB or any parseable color
  return fns.stringify(color, 'hex');
}

function pickReadableFg(bg, min) {
  const res = fns.chooseOn(bg, { min: min !== undefined ? min : DEFAULT_MIN_CONTRAST });
  return toHex(res.fg); // -> "#rrggbb"
}

function coerceBool(v) { return v === true; }

function cloneThemeShape(src) {
  const out = Object.create(null);
  const keys = ['error', 'warn', 'info', 'success', 'debug', 'prompt'];
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (typeof src[k] === 'function') out[k] = src[k];
  }
  return out;
}

// Build a readable on‑background builder (fg chosen by WCAG contrast)
function builderOnBg(bg, opts) {
  const min = (opts && opts.minContrast) !== undefined ? opts.minContrast : DEFAULT_MIN_CONTRAST;
  const fg = pickReadableFg(bg, min);
  let b = colors.bg(bg).fg(fg);
  if (opts && opts.bold === true) b = b.bold;
  return b;
}

// ------------------------- Built‑in Named Themes -----------------------------
const themes = Object.freeze({
  neon: Object.freeze({
    error: colors.fg('#ff0055').bold,
    warn: colors.fg('#ffff00'),
    info: colors.fg('#00ffff'),
    success: colors.fg('#57ff14'),
    debug: colors.fg('#f72585'),
    prompt: colors.fg('#7209b7'),
  }),
  earth: Object.freeze({
    error: colors.fg('#c1121f'), // Blood red
    warn: colors.fg('#ffba08'),  // Gold
    info: colors.fg('#0081a7'),  // Cerulean blue
    success: colors.fg('#00a300'), // Forest green
    debug: colors.fg('#a52a2a'), // Brown
    prompt: colors.fg('#6b8e23'), // Olive drab
  }),
  default: Object.freeze({
    error: colors.red.bold,
    warn: colors.yellow,
    info: colors.cyan,
    success: colors.green,
    debug: colors.magenta,
    prompt: colors.gray,
  }),
});

// --------------------------- Theme Factory (DX) ------------------------------
/**
 * Creates a theme object with ready-to-use styling functions.
 *
 * Compat usage:
 *   createTheme('default')
 *
 * Extended usage:
 *   createTheme('default', { bg:'#0b1220', minContrast:7.0, strong:true })
 *   createTheme({ error: colors.fg('#f00').bold, ... }, { bg:'#111827' })
 *
 * @param {string|object} themeOrName - 'default'|'neon'|'earth' or a theme-like object of builders.
 * @param {object} [opts]
 * @param {string} [opts.bg]           - Global background; role builders are made readable on this bg.
 * @param {number} [opts.minContrast]  - WCAG minimum (default 4.5).
 * @param {boolean} [opts.strong]      - If true, base builders are bold when painting on bg.
 * @param {string} [opts.brand]        - Optional brand color for palette ramps (see: theme.palette).
 * @param {number} [opts.steps=7]      - Number of palette steps if brand is provided.
 * @returns {object} theme
 */
function createTheme(themeOrName = 'default', opts) {
  const options = opts || {};
  const min = options.minContrast !== undefined ? options.minContrast : DEFAULT_MIN_CONTRAST;
  const strong = coerceBool(options.strong);
  const bg = options.bg;

  // Resolve base
  const base =
    typeof themeOrName === 'string'
      ? (themes[themeOrName] || themes.default)
      : themeOrName;

  // Do not mutate built‑ins; copy relevant keys into a fresh theme
  const out = cloneThemeShape(base);

  // If a global background is provided, make each role readable on that bg
  if (bg !== undefined) {
    const keys = Object.keys(out);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      // Replace role builder with a composed builder: bg + readable fg
      out[k] = builderOnBg(bg, { minContrast: min, bold: strong });
    }
    // Expose the chosen background
    Object.defineProperty(out, 'bg', { value: toHex(bg), enumerable: true });
  }

  // status(fmt|msg, ...args): uses chain‑level .format if available
  out.status = function status(statusType, fmt, ...args) {
    __metrics.status_calls_total += 1;
    const role = out[statusType];
    if (typeof role === 'function' && typeof role.format === 'function') {
      return role.format(String(fmt), ...args);
    }
    const text = util.format(String(fmt), ...args);
    return typeof role === 'function' ? role(text) : text;
  };

  // print.* helpers (write lines with role styles)
  out.print = Object.freeze({
    error: (fmt, ...args) => process.stdout.write(out.status('error', fmt, ...args) + '\n'),
    warn:  (fmt, ...args) => process.stdout.write(out.status('warn',  fmt, ...args) + '\n'),
    info:  (fmt, ...args) => process.stdout.write(out.status('info',  fmt, ...args) + '\n'),
    success:(fmt, ...args) => process.stdout.write(out.status('success', fmt, ...args) + '\n'),
    debug: (fmt, ...args) => process.stdout.write(out.status('debug', fmt, ...args) + '\n'),
    prompt:(fmt, ...args) => process.stdout.write(out.status('prompt',fmt, ...args) + '\n'),
  });

  // label(type, text?, { pad=1, bg? }): an inline pill with auto‑contrast
  out.label = function label(type, text, opt) {
    const o = opt || {};
    const pad = (o.pad | 0) > 0 ? (o.pad | 0) : 1;
    const labelBg = o.bg !== undefined ? o.bg : (bg !== undefined ? bg : '#111827');
    const fgHex = pickReadableFg(labelBg, min);
    const cell = ' '.repeat(pad);
    const tag = '[' + String(type).toUpperCase() + ']';
    const body = text !== undefined ? (tag + ' ' + String(text)) : tag;
    return colors.bg(labelBg).fg(fgHex).bold(cell + body + cell);
  };


    // badge(type, text, opts): renders a full gradient block with border/shadow + a readable label next to it.
  // NOTE: The text is printed *next to* the block, not inside it (engine currently does not embed content into bgBlock).
  out.badge = function badge(type, text, opt) {
    const o = opt || {};
    const kind = String(type || 'info').toLowerCase();
    const labelText = (text === undefined || text === null) ? String(type).toUpperCase() : String(text);

    // Choose gradient stops & mid color for contrast-picking
    const stops = roleStops(kind, out, o);
    const space = (o.space === 'oklab' || o.space === 'hsl') ? o.space : 'oklch';
    const ramp = fns.scale(stops, { space, correctLightness: true });
    const mid = ramp(0.5);
    const min = (o.minContrast !== undefined) ? o.minContrast : DEFAULT_MIN_CONTRAST;
    const fgHex = o.fg ? toHex(o.fg) : pickReadableFg(mid, min);

    // Block geometry
    const charTok = o.char || 'space2';        // 'space' | 'space2' | 'u2588' | custom char
    const charCols = cellColsForCharToken(charTok);
    const textPad = (o.textPad | 0) >= 0 ? (o.textPad | 0) : 1; // pad around label (for computing width)
    const wantCols = visibleLen(labelText) + (textPad * 2);
    let wCells = Math.max(1, Math.ceil(wantCols / charCols));
    if (o.w !== undefined) {
      const ow = (o.w | 0);
      if (ow > 0) wCells = ow;
    }
    const hCells = (o.h | 0) > 0 ? (o.h | 0) : 1;
    const dir = (o.dir === 'v' || o.dir === 'vertical') ? 'v' : (o.dir === 'diag' ? 'diag' : 'h');

    // Border & padding
    const border = (o.border || 'rounded');
    const borderPad = o.borderPad ? String(o.borderPad) : '1x0';
    const borderFg = o.borderFg ? toHex(o.borderFg) : (o.borderFg === '' ? '' : '');
    const borderBg = o.borderBg ? toHex(o.borderBg) : (o.borderBg === '' ? '' : '');
    const padBg   = o.padBg   ? toHex(o.padBg)   : (o.padBg === ''   ? '' : '');

    // Outer margins & shadow
    const borderMargin = o.borderMargin ? String(o.borderMargin) : (o.marginX || o.marginY ? `${o.marginX|0}x${o.marginY|0}` : '');
    const marginBg     = o.marginBg     ? toHex(o.marginBg) : (o.marginBg === '' ? '' : '');
    const marginShadow = o.marginShadow ? String(o.marginShadow) : '';

    // Compose bgBlock token segment
    const tokens = [];
    tokens.push(`bgBlockGradient=${stopsToString(stops)}`);
    tokens.push(`bgBlockSpace=${space}`);
    tokens.push(`bgBlockDir=${dir}`);
    tokens.push(`bgBlockW=${wCells}`);
    tokens.push(`bgBlockH=${hCells}`);
    tokens.push(`bgBlockChar=${charTok}`);
    tokens.push(`border=${border}`);
    if (borderFg) tokens.push(`borderFg=${borderFg}`);
    if (borderBg) tokens.push(`borderBg=${borderBg}`);
    if (borderPad) tokens.push(`borderPad=${borderPad}`);
    if (padBg) tokens.push(`padBg=${padBg}`);
    if (borderMargin) tokens.push(`borderMargin=${borderMargin}`);
    if (marginBg) tokens.push(`marginBg=${marginBg}`);
    if (marginShadow) tokens.push(`marginShadow=${marginShadow}`);

    const gap = (o.gap | 0) >= 0 ? (o.gap | 0) : 1; // spaces between block and label
    const blockStr = colors.format(`{${tokens.join(' ')} }`);
    const labelBuilder = (o.strong === true || (o.strong === undefined && coerceBool(out.strong))) ? colors.bold.fg(fgHex) : colors.fg(fgHex);
    const labelStr = labelBuilder(labelText);

    return blockStr + ' '.repeat(gap) + labelStr;
  };

  // print helper for badges
  out.badgePrint = function badgePrint(type, text, opt) {
    const s = out.badge(type, text, opt);
    process.stdout.write(s + '\n');
  };


  // Optional: brand palette ramp (OKLCH, lightness-corrected)
  if (options.brand !== undefined) {
    const N = (options.steps | 0) > 1 ? (options.steps | 0) : 7;
    const brand = options.brand;
    const ramp = fns.scale(
      // Use perceptual edits to build a gentle 3-stop ramp around brand
      [ fns.lighten(brand, -0.25), brand, fns.lighten(brand, 0.25) ],
      { space: 'oklch', correctLightness: true }
    );
    const steps = new Array(N);
    for (let i = 0; i < N; i += 1) {
      const t = N === 1 ? 0 : i / (N - 1);
      steps[i] = toHex(ramp(t));
    }
    Object.defineProperty(out, 'palette', { value: Object.freeze(steps), enumerable: true });
    Object.defineProperty(out, 'brand',   { value: toHex(brand),         enumerable: true });
  }

  // Convenience passthroughs
  Object.defineProperty(out, 'format', { value: colors.format, enumerable: true }); // advanced formatter
  Object.defineProperty(out, 'inline', { value: colors,        enumerable: true }); // chainable surface
  Object.defineProperty(out, 'fns',    { value: fns,           enumerable: true }); // pure math

  __metrics.themes_created += 1;
  return out;
}

// ------------------------- Brand theme convenience ---------------------------
/**
 * createBrandTheme({ brand, bg?, minContrast?, strong?, steps? })
 * Quickly build a role set + palette using a brand color and an optional bg.
 * Roles default to sensible hues; all are readable on bg if provided.
 */
function createBrandTheme({ brand, bg, minContrast, strong, steps } = {}) {
  const roles = Object.create(null);
  // Use a consistent set of role hues; brand is used for `prompt` by default
  roles.error   = colors.fg('#ef4444').bold;
  roles.warn    = colors.fg('#f59e0b');
  roles.info    = colors.fg('#22d3ee');
  roles.success = colors.fg('#10b981');
  roles.debug   = colors.fg('#a78bfa');
  roles.prompt  = colors.fg(brand || '#8b5cf6');

  const t = createTheme(roles, { bg, minContrast, strong, brand, steps });
  return t;
}

export default {
  createTheme,
  createBrandTheme,
  themes,
  metrics,
};
