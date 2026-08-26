
"use strict";
import fns from "../color-functions/fns.js";
import detect from "../colors/detect/index.js";
import esc from "../colors/esc/index.js";
import width from "../colors/width/index.js";
import degrade from "../colors/degrade/index.js";
import hooks from "../colors/hooks/index.js";
import palette from "../colors/palette/index.js";
import util from "node:util";
import { createStyleRoot } from "../colors/style/index.js";


// --- Core Engine Imports ---
// We are using the superior, standalone fns.js suite as our core color science engine.// moved import for fns

// --- Terminal-Aware Environment Imports (from the 'colors' module) ---// moved import for detect// moved import for esc// moved import for width// moved import for degrade// moved import for hooks// moved import for palette// moved import for { createStyleRoot }

const _metrics = {
    colors_apply_total: 0,
    colors_degrade_total: Object.create(null),
    colors_strip_bytes_total: 0,
    colors_visible_length_total: 0,
    colors_link_total: { enabled: 0, disabled: 0 },
    colors_errors_total: Object.create(null),
};

// ---- Level / config API ----
function level(opts) {
    const stream = opts && opts.stream ? opts.stream : process.stdout;
    return detect.level({ stream });
}
function detectColorLevel(opts) {
    const stream = opts && opts.stream ? opts.stream : process.stdout;
    return detect.detectColorLevel({ stream });
}
function setColorLevel(n, opts) {
    const stream = opts && opts.stream ? opts.stream : process.stdout;
    return detect.setColorLevel(n, { stream });
}
function supportsHyperlinks(stream) {
    return detect.supportsHyperlinks(stream || process.stdout);
}

// ---- The Unified Environment Bag ----
const _env = {
    getLevel: (forcedLevel) => {
        if ([0, 1, 2, 3].includes(forcedLevel)) return forcedLevel;
        return level();
    },
    sanitize: esc.sanitize,
    strip: esc.strip,
    visibleLength: width.visibleLength,
    degradeFG: degrade.sgrForFG,
    degradeBG: degrade.sgrForBG,
    hooks,
    metrics: _metrics,
    parseColor: fns.parse,
    toOKLCH: fns.toOKLCH,
    toRGB: (c) => fns.fromLinearSRGB(fns.toLinearSRGB(c)),
    mixLinearRGB: (a, b, t) => fns.mix(a, b, t, "linear"),
};

// ---- Root builder (The main chainable object) ----
const rawnode = createStyleRoot(_env);

// ---- Attaching Static Helpers to the Main Export ----
Object.defineProperties(rawnode, {
    strip: { value: esc.strip, enumerable: true },
    sanitize: { value: esc.sanitize, enumerable: true },
    visibleLength: { value: _env.visibleLength, enumerable: true },
    link: {
        value: (text, url, opts) => {
            const when = opts && opts.when ? opts.when : "tty";
            const enable = when === "always" ? true : when === "never" ? false : supportsHyperlinks();
            if (enable) _metrics.colors_link_total.enabled += 1;
            else _metrics.colors_link_total.disabled += 1;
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
                    out += typeof v === "string" ? _env.sanitize(v) : _env.sanitize(String(v));
                }
            }
            return out;
        },
        enumerable: true,
    },
    format: {
        value: function (fmt, ...args) {
           // moved import for util
            const msg = util.format(fmt, ...args);
            return msg.replace(/\{(bold|dim|italic|underline|strikethrough|fg=#[0-9a-fA-F]{3,8}|bg=#[0-9a-fA-F]{3,8})\s+([^}]+)\}/g, (_m, token, content) => {
                try {
                    if (['bold', 'dim', 'italic', 'underline', 'strikethrough'].includes(token)) {
                        return rawnode[token](content);
                    }
                    if (token.startsWith("fg=")) return rawnode.fg(token.slice(3))(content);
                    if (token.startsWith("bg=")) return rawnode.bg(token.slice(3))(content);
                } catch (err) {
                    hooks.emitError(err, { where: "format" });
                }
                return content;
            });
        },
        enumerable: true,
    },
    gradient: {
        value: function (stops, opts) {
            return palette.makeGradient(stops, opts, {
                parse: fns.parse,
                to: (space, c) => fns[`to${space.charAt(0).toUpperCase() + space.slice(1)}`](c),
                segmentGraphemes: width.segmentGraphemes,
                applyFG: (rgb, s) => rawnode.fg(rgb)(s),
                env: _env,
            });
        },
        enumerable: true,
    },
    theme: {
        value: function (defs) {
            const out = Object.create(null);
            Object.keys(defs).forEach(k => {
                if (typeof defs[k] === "function") out[k] = defs[k];
            });
            return Object.freeze(out);
        },
        enumerable: true,
    },

    // --- Direct Access to the Advanced FNS Color Engine ---
    parse: { value: fns.parse, enumerable: true },
    stringify: { value: fns.stringify, enumerable: true },
    mix: { value: fns.mix, enumerable: true },
    lighten: { value: fns.lighten, enumerable: true },
    darken: { value: fns.darken, enumerable: true },
    saturate: { value: fns.saturate, enumerable: true },
    desaturate: { value: fns.desaturate, enumerable: true },
    rotateHue: { value: fns.rotateHue, enumerable: true },
    contrast: { value: fns.contrastWcag, enumerable: true },
    chooseOn: { value: fns.chooseOn, enumerable: true },
    scale: { value: fns.scale, enumerable: true },

    // Hooks, stats, and other utilities
    use: {
        value: function (plugin, options) {
            return hooks.usePlugin(plugin, options, rawnode);
        },
        enumerable: true,
    },
    hooks: { value: hooks.hooks, enumerable: true },
    stats: {
        value: function () {
            // Return a shallow snapshot
            const degradeTotals = Object.assign({}, _metrics.colors_degrade_total);
            const errorsTotals = Object.assign({}, _metrics.colors_errors_total);
            return {
                colors_apply_total: _metrics.colors_apply_total,
                colors_degrade_total: degradeTotals,
                colors_strip_bytes_total: _metrics.colors_strip_bytes_total,
                colors_visible_length_total: _metrics.colors_visible_length_total,
                colors_link_total: { enabled: _metrics.colors_link_total.enabled, disabled: _metrics.colors_link_total.disabled },
                colors_errors_total: errorsTotals,
            };
        },
        enumerable: true,
    },
    explain: {
        value: function (input) {
            if (typeof input === "function" && input.__rnc && input.__rnc.pipeline) {
                const ops = input.__rnc.pipeline.map((op) => op.describe());
                return { type: "style", level: level(), ops };
            }
            const s = String(input);
            const parsed = esc.explainSequences(s);
            return { type: "string", level: level(), sequences: parsed };
        },
        enumerable: true,
    },
});

// ---- Final Export ----
export default rawnode;

export { level, detectColorLevel, setColorLevel, supportsHyperlinks };
