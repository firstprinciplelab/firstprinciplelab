
// ============================================================================
// CAPABILITY DETECTION
// ============================================================================

function detectColorLevel() {
    if (process.env.NO_COLOR !== undefined) return 0;
    if (process.env.FORCE_COLOR !== undefined) return 3;

    const isTTY = process.stdout && process.stdout.isTTY === true;

    if (!isTTY) return 0;

    const term = process.env.TERM || "";
    const colorterm = process.env.COLORTERM || "";

    if (colorterm.toLowerCase().includes("truecolor")) return 3;
    if (term.includes("256color")) return 2;
    if (term.includes("color") || term.includes("ansi")) return 1;

    return 0;
}

let COLOR_LEVEL = detectColorLevel();

export function setColorLevel(level) {
    COLOR_LEVEL = level >= 0 && level <= 3 ? level : COLOR_LEVEL;
}

export function getColorLevel() {
    return COLOR_LEVEL;
}

// ============================================================================
// INTERNAL HELPERS
// ============================================================================

const RESET = "\x1b[0m";

// Fallback: truecolor → 256-color → 16-color
function degradeTo256(r, g, b) {
    // Standard xterm 256 formula
    const r6 = Math.round((r / 255) * 5);
    const g6 = Math.round((g / 255) * 5);
    const b6 = Math.round((b / 255) * 5);
    return 16 + 36 * r6 + 6 * g6 + b6;
}

function degradeTo16(r, g, b) {
    // Simple luminance-based map
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum < 50) return 30;  // black
    if (lum < 100) return 31; // red
    if (lum < 150) return 32; // green
    if (lum < 200) return 33; // yellow
    if (lum < 230) return 34; // blue
    return 37;                // white
}

function toANSI(r, g, b, level) {
    // Level 0: no color
    if (level === 0) return null;

    // Level 1: 16-color
    if (level === 1) {
        const code = degradeTo16(r, g, b);
        return `\x1b[${code}m`;
    }

    // Level 2: 256-color
    if (level === 2) {
        const code = degradeTo256(r, g, b);
        return `\x1b[38;5;${code}m`;
    }

    // Level 3: TrueColor
    return `\x1b[38;2;${r};${g};${b}m`;
}

// Validate number
function clampRGB(n) {
    return n < 0 ? 0 : n > 255 ? 255 : n;
}

// Parse #RRGGBB or #RGB
export function parseHex(hex) {
    hex = hex.replace("#", "").trim();

    if (hex.length === 3) {
        const r = clampRGB(parseInt(hex[0] + hex[0], 16));
        const g = clampRGB(parseInt(hex[1] + hex[1], 16));
        const b = clampRGB(parseInt(hex[2] + hex[2], 16));
        return { r, g, b };
    }

    if (hex.length === 6) {
        const r = clampRGB(parseInt(hex.slice(0, 2), 16));
        const g = clampRGB(parseInt(hex.slice(2, 4), 16));
        const b = clampRGB(parseInt(hex.slice(4, 6), 16));
        return { r, g, b };
    }

    throw new Error(`Invalid hex color: ${hex}`);
}

// ============================================================================
// UNIVERSAL BUILDERS — fg() & bg()
// ============================================================================

export function fg(color) {
    if (typeof color === "string") {
        if (color.startsWith("#")) color = parseHex(color);
        else throw new Error("Named colors not implemented in fg(); use rgb() or hex.");
    }

    const { r, g, b } = color;
    return buildStyle({ type: "fg", r, g, b });
}

export function bg(color) {
    if (typeof color === "string") {
        if (color.startsWith("#")) color = parseHex(color);
        else throw new Error("Named colors not implemented in bg(); use rgb() or hex.");
    }

    const { r, g, b } = color;
    return buildStyle({ type: "bg", r, g, b });
}

// ============================================================================
// CHAINABLE STYLE PIPELINE ENGINE
// ============================================================================

function buildStyle(stage, pipeline = []) {
    const next = [...pipeline, stage];

    const apply = (text) => {
        if (COLOR_LEVEL === 0) return text;

        let out = "";
        for (const step of next) {
            if (step.type === "fg") {
                const code = toANSI(step.r, step.g, step.b, COLOR_LEVEL);
                if (code) out += code;
            } else if (step.type === "bg") {
                const code = buildBG(step.r, step.g, step.b);
                if (code) out += code;
            } else if (step.type === "sgr") {
                out += `\x1b[${step.code}m`;
            }
        }
        return out + text + RESET;
    };

    // Chainable API
    apply.bold = buildStyle({ type: "sgr", code: 1 }, next);
    apply.italic = buildStyle({ type: "sgr", code: 3 }, next);
    apply.underline = buildStyle({ type: "sgr", code: 4 }, next);
    apply.dim = buildStyle({ type: "sgr", code: 2 }, next);
    apply.inverse = buildStyle({ type: "sgr", code: 7 }, next);
    apply.hidden = buildStyle({ type: "sgr", code: 8 }, next);
    apply.strikethrough = buildStyle({ type: "sgr", code: 9 }, next);

    // Allow chaining .fg() .bg()
    apply.fg = (r, g, b) => buildStyle({ type: "fg", r, g, b }, next);
    apply.bg = (r, g, b) => buildStyle({ type: "bg", r, g, b }, next);

    return apply;
}

// Background helper
function buildBG(r, g, b) {
    if (COLOR_LEVEL === 0) return "";

    if (COLOR_LEVEL === 1) {
        return `\x1b[${40 + Math.round((r + g + b) / 255)}m`;
    }
    if (COLOR_LEVEL === 2) {
        return `\x1b[48;5;${degradeTo256(r, g, b)}m`;
    }
    return `\x1b[48;2;${r};${g};${b}m`;
}

// Public rgb() now uses the chainable engine
export function rgb(r, g, b) {
    return buildStyle({ type: "fg", r, g, b });
}

// ============================================================================
// THEMES
// ============================================================================

export function theme(defs) {
    const t = {};

    for (const key of Object.keys(defs)) {
        const val = defs[key];

        if (typeof val === "function") {
            t[key] = val;
        } else if (typeof val === "string" && val.startsWith("#")) {
            const { r, g, b } = parseHex(val);
            t[key] = rgb(r, g, b);
        } else if (Array.isArray(val)) {
            const [r, g, b] = val;
            t[key] = rgb(r, g, b);
        } else if (typeof val === "object") {
            const { r, g, b } = val;
            t[key] = rgb(r, g, b);
        } else {
            throw new Error(`Invalid theme value for ${key}`);
        }
    }

    return t;
}



// ============================================================================
// SANITIZER + WIDTH ENGINE — ZERO DEPENDENCY
// ============================================================================

// ---------------------------------------------------------------------------
// 1. ANSI / OSC STRIPPER
// ---------------------------------------------------------------------------

// Matches CSI sequences (ESC [ ... letters)
const CSI =
  /\x1b\[[0-9;?]*[a-zA-Z]/g;

// Matches OSC-8 hyperlinks + OSC sequences: ESC ] ... BEL or ST
const OSC =
  /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;

// Matches other escape fragments
const ESC_MISC =
  /\x1b(?:[@-Z\\-_])/g;

/**
 * Remove *all* ANSI + OSC escape codes.
 * Safe for logs, DB storage, plain terminal, JSON, etc.
 */
export function stripANSI(input = "") {
  if (typeof input !== "string") return "";

  return input
    .replace(OSC, "")
    .replace(CSI, "")
    .replace(ESC_MISC, "");
}

/**
 * Sanitize unsafe escape fragments (keeps harmless text)
 * - Kills incomplete escape sequences
 * - Kills unbalanced OSC chunks
 * - Leaves valid ANSI clean
 */
export function sanitize(input = "") {
  if (typeof input !== "string") return "";

  let out = "";
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (ch !== "\x1b") {
      out += ch;
      i++;
      continue;
    }

    // ESC start → validate sequence
    const next = input[i + 1];

    // Skip broken ESC
    if (next === undefined) {
      i++;
      continue;
    }

    // CSI sequence ESC [
    if (next === "[") {
      const match = /^\x1b\[[0-9;?]*[a-zA-Z]/.exec(input.slice(i));
      if (match) {
        out += match[0]; // keep valid ANSI
        i += match[0].length;
        continue;
      }
      i++;
      continue;
    }

    // OSC sequence ESC ]
    if (next === "]") {
      const rest = input.slice(i);
      const match = /^\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/.exec(rest);

      if (match) {
        out += match[0]; // keep valid OSC if needed
        i += match[0].length;
        continue;
      }
      i++;
      continue;
    }

    // Other known single ESC types
    const miscMatch = /^\x1b[@-Z\\-_]/.exec(input.slice(i));
    if (miscMatch) {
      out += miscMatch[0];
      i += miscMatch[0].length;
      continue;
    }

    // Unknown ESC → skip
    i++;
  }

  return out;
}


// ============================================================================
// 2. WIDTH ENGINE — Unicode Accurate (Emoji + CJK + Combining + ZWJ)
// ============================================================================

// Combining ranges — same used by wcwidth
const COMBINING_RANGES = [
  [0x0300, 0x036F], // combining diacritics
  [0x1AB0, 0x1AFF],
  [0x1DC0, 0x1DFF],
  [0x20D0, 0x20FF],
  [0xFE20, 0xFE2F],
];

function isCombining(code) {
  for (const [a, b] of COMBINING_RANGES) {
    if (code >= a && code <= b) return true;
  }
  return false;
}

// East Asian wide ranges
const EAST_ASIAN_WIDE = [
  [0x1100, 0x115F],
  [0x2329, 0x232A],
  [0x2E80, 0xA4CF],
  [0xAC00, 0xD7A3],
  [0xF900, 0xFAFF],
  [0xFE10, 0xFE19],
  [0xFE30, 0xFE6F],
  [0xFF00, 0xFF60],
  [0xFFE0, 0xFFE6],
];

function isWide(code) {
  for (const [a, b] of EAST_ASIAN_WIDE) {
    if (code >= a && code <= b) return true;
  }
  return false;
}

/**
 * Full-width calculation
 * Handles:
 * - Emoji 👀 👨‍👩‍👧‍👦
 * - CJK
 * - Combining marks
 * - Zero-width joiners
 */
export function visibleWidth(str = "") {
  if (typeof str !== "string") return 0;

  // Remove ANSI first
  str = stripANSI(str);

  let width = 0;
  let i = 0;

  while (i < str.length) {
    const code = str.codePointAt(i);

    // Advance pointer by 1 or 2 depending on surrogate pair
    const size = code > 0xffff ? 2 : 1;

    // Zero-width joiner (ZWJ) keeps width unchanged
    if (code === 0x200d) {
      i += size;
      continue;
    }

    // Combining diacritic → no width
    if (isCombining(code)) {
      i += size;
      continue;
    }

    // Emoji block → width = 2
    if (code >= 0x1f300 && code <= 0x1faff) {
      width += 2;
      i += size;
      continue;
    }

    // East Asian wide → width = 2
    if (isWide(code)) {
      width += 2;
      i += size;
      continue;
    }

    // Control characters → width = 0
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      i += size;
      continue;
    }

    // Default case → width = 1
    width += 1;
    i += size;
  }

  return width;
}
