
'use strict';

// src/submodules/colors/index.js (ESM)

// -------------------------------
// Imports (ESM)
// -------------------------------
import originalObject from "../color/core.js";

import detect from "./detect/index.js";
import * as esc from "./esc/index.js";
import * as width from "./width/index.js";
import * as parse from "./parse/index.js";
import * as conv from "./convert/index.js";
import * as degrade from "./degrade/index.js";
import * as hooks from "./hooks/index.js";
import * as palette from "./palette/index.js";
import { createStyleRoot } from "./style/index.js";
import Inline from "../color-functions/index.js";


// -------------------------------------------
// Function to safely add missing properties
// -------------------------------------------
function addMissingProperties(target, source) {
    const sourceDescriptors = Object.getOwnPropertyDescriptors(source);

    for (const key in sourceDescriptors) {
        if (Object.prototype.hasOwnProperty.call(source, key) &&
            !Object.prototype.hasOwnProperty.call(target, key)) {
            Object.defineProperty(target, key, sourceDescriptors[key]);
        }
    }

    const symbolKeys = Object.getOwnPropertySymbols(source);
    for (const sym of symbolKeys) {
        if (!Object.prototype.hasOwnProperty.call(target, sym)) {
            const descriptor = Object.getOwnPropertyDescriptor(source, sym);
            Object.defineProperty(target, sym, descriptor);
        }
    }

    return target;
}


// -------------------------------
// Metrics
// -------------------------------
const _metrics = {
    colors_apply_total: 0,
    colors_degrade_total: Object.create(null),
    colors_strip_bytes_total: 0,
    colors_visible_length_total: 0,
    colors_link_total: { enabled: 0, disabled: 0 },
    colors_errors_total: Object.create(null),
};


// -------------------------------
// Level / config helpers
// -------------------------------
export function level(opts) {
    const stream = opts?.stream || process.stdout;
    return detect.level({ stream });
}

export function detectColorLevel(opts) {
    const stream = opts?.stream || process.stdout;
    return detect.detectColorLevel({ stream });
}

export function setColorLevel(n, opts) {
    const stream = opts?.stream || process.stdout;
    return detect.setColorLevel(n, { stream });
}

export function supportsHyperlinks(stream) {
    return detect.supportsHyperlinks(stream);
}


// -------------------------------
// Env object passed to style engine
// -------------------------------
const _env = {
    getLevel: (forced) => {
        if (forced === 0 || forced === 1 || forced === 2 || forced === 3) {
            return forced;
        }
        return level();
    },
    sanitize: esc.sanitize,
    strip: esc.strip,
    visibleLength: (s) => {
        const len = width.visibleLength(s);
        _metrics.colors_visible_length_total += len > 0 ? len : 0;
        return len;
    },
    parseColor: parse.parseColor,
    toOKLCH: (c) => conv.to("oklch", c),
    toRGB: (c) => conv.to("rgb", c),
    mixLinearRGB: conv.mix,
    degradeFG: degrade.sgrForFG,
    degradeBG: degrade.sgrForBG,
    hooks,
    metrics: _metrics,
};


// -------------------------------
// Base Colors instance
// -------------------------------
const Colors = createStyleRoot(_env);


// -------------------------------
// Static helpers on Colors
// -------------------------------
Object.defineProperties(Colors, {
    strip: {
        value: (s) => {
            const input = String(s);
            const out = esc.strip(input);
            _metrics.colors_strip_bytes_total += input.length;
            return out;
        },
        enumerable: true,
    },
    sanitize: { value: esc.sanitize, enumerable: true },
    visibleLength: { value: _env.visibleLength, enumerable: true },

    link: {
        value: (text, url, opts) => {
            const when = opts?.when || "tty";
            const enable = when === "always"
                ? true
                : when === "never"
                    ? false
                    : supportsHyperlinks();

            if (enable) {
                _metrics.colors_link_total.enabled++;
            } else {
                _metrics.colors_link_total.disabled++;
            }

            return esc.osc8Link(String(text), String(url), enable);
        },
        enumerable: true,
    },

    tag: {
        value: function (strings, ...values) {
            let out = "";
            for (let i = 0; i < strings.length; i++) {
                out += strings[i];
                if (i < values.length) {
                    const v = values[i];
                    out += _env.sanitize(typeof v === "string" ? v : String(v));
                }
            }
            return out;
        },
        enumerable: true,
    },

    format: {
        value: function (fmt, ...args) {
            return Inline.format(fmt, ...args);
        },
        enumerable: true,
    },

    gradient: {
        value: (stops, opts) => {
            return palette.makeGradient(stops, opts, {
                parse: _env.parseColor,
                to: conv.to,
                segmentGraphemes: width.segmentGraphemes,
                applyFG: (rgb, s) => Colors.fg(rgb)(s),
                env: _env
            });
        },
        enumerable: true,
    },

    theme: {
        value: (defs) => {
            const out = Object.create(null);
            for (const k of Object.keys(defs)) {
                const v = defs[k];
                if (typeof v === "function") {
                    out[k] = v;
                }
            }
            return Object.freeze(out);
        },
        enumerable: true,
    },

    parse: { value: parse.parseColor, enumerable: true },
    to: { value: conv.to, enumerable: true },
    mix: { value: conv.mix, enumerable: true },
    contrast: { value: conv.contrast, enumerable: true },
    chooseOn: { value: conv.chooseOn, enumerable: true },

    use: {
        value: (plugin, options) => hooks.usePlugin(plugin, options, Colors),
        enumerable: true,
    },

    hooks: { value: hooks.hooks, enumerable: true },

    stats: {
        value: () => ({
            colors_apply_total: _metrics.colors_apply_total,
            colors_degrade_total: { ..._metrics.colors_degrade_total },
            colors_strip_bytes_total: _metrics.colors_strip_bytes_total,
            colors_visible_length_total: _metrics.colors_visible_length_total,
            colors_link_total: {
                enabled: _metrics.colors_link_total.enabled,
                disabled: _metrics.colors_link_total.disabled
            },
            colors_errors_total: { ..._metrics.colors_errors_total },
        }),
        enumerable: true,
    },

    explain: {
        value: function (input) {
            if (typeof input === "function" && input.__rnc?.pipeline) {
                return {
                    type: "style",
                    level: level(),
                    ops: input.__rnc.pipeline.map((op) => op.describe())
                };
            }
            const s = String(input);
            return {
                type: "string",
                level: level(),
                sequences: esc.explainSequences(s)
            };
        },
        enumerable: true,
    },

    inline: { value: Inline, enumerable: true },
    colorFunctions: { value: Inline.fns, enumerable: true },
    fns: { value: Inline.fns, enumerable: true },
});

// ----------------------------------
// format(...) adapter for chains
// ----------------------------------
const __RESET = "\x1b[0m";

function __stripTrailingReset(s) {
    return typeof s === "string" && s.endsWith(__RESET)
        ? s.slice(0, -__RESET.length)
        : s;
}

function __wrapBuilderForFormat(builder) {
    if (typeof builder !== "function" || !builder.__rnc) return builder;

    return new Proxy(builder, {
        apply(target, thisArg, args) {
            return Reflect.apply(target, thisArg, args);
        },
        get(target, prop, receiver) {
            if (prop === "format") {
                return function (fmt, ...args) {
                    let rendered = Inline.format(fmt, ...args);
                    rendered = __stripTrailingReset(rendered);
                    return target(rendered);
                };
            }

            const val = Reflect.get(target, prop, receiver);
            if (typeof val === "function" && val.__rnc) {
                return __wrapBuilderForFormat(val);
            }
            return val;
        }
    });
}


// -----------------------------
// Root Proxy
// -----------------------------
const ColorsProxy = new Proxy(Colors, {
    get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        if (typeof v === "function" && v.__rnc) {
            return __wrapBuilderForFormat(v);
        }
        return v;
    },
    apply(target, thisArg, args) {
        return Reflect.apply(target, thisArg, args);
    },
});

// Inline formatter shortcut
Colors.inlineFormat = Inline.format;


// -----------------------------
// Add missing CJS object props
// -----------------------------
addMissingProperties(ColorsProxy, originalObject);


// -----------------------------
// Final ESM export
// -----------------------------
export default ColorsProxy;
export { ColorsProxy as Colors };
