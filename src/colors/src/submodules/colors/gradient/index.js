
// src/submodules/colors/gradient.js

import { parseHex } from "./core.js";
import { getColorLevel } from "./core.js";
import { rgb } from "./core.js";

// -----------------------------------------------------------------------------
// INTERNAL UTILS
// -----------------------------------------------------------------------------

function clamp(n, min = 0, max = 255) {
    return n < min ? min : n > max ? max : n;
}

function lerp(a, b, t) {
    return a + (b - a) * t;
}

// Linear RGB interpolation
function mixRGB(a, b, t) {
    return {
        r: clamp(Math.round(lerp(a.r, b.r, t))),
        g: clamp(Math.round(lerp(a.g, b.g, t))),
        b: clamp(Math.round(lerp(a.b, b.b, t))),
    };
}

// Parse string or array into RGB object
function normalizeColor(c) {
    if (typeof c === "string") {
        if (c.startsWith("#")) return parseHex(c);
        throw new Error(`Unsupported color format: ${c}`);
    }
    if (Array.isArray(c)) {
        return { r: c[0], g: c[1], b: c[2] };
    }
    return c; // assume object {r,g,b}
}

// -----------------------------------------------------------------------------
// GRADIENT CLASS
// -----------------------------------------------------------------------------

export class Gradient {
    constructor(stops = []) {
        if (!Array.isArray(stops) || stops.length < 2) {
            throw new Error("Gradient requires at least two stops.");
        }

        this.stops = stops.map(normalizeColor);
    }

    /**
     * Get interpolated color at t ∈ [0,1]
     */
    at(t) {
        if (t <= 0) return this.stops[0];
        if (t >= 1) return this.stops[this.stops.length - 1];

        const n = this.stops.length - 1;
        const scaled = t * n;
        const idx = Math.floor(scaled);
        const localT = scaled - idx;

        return mixRGB(this.stops[idx], this.stops[idx + 1], localT);
    }

    /**
     * Apply gradient across characters of a string
     */
    apply(str) {
        const level = getColorLevel();
        if (level === 0) return str;

        const length = [...str].length; // grapheme-safe iteration
        if (length === 0) return str;

        const chars = [...str];
        let out = "";

        for (let i = 0; i < length; i++) {
            const t = length > 1 ? i / (length - 1) : 0;
            const { r, g, b } = this.at(t);
            out += rgb(r, g, b)(chars[i]);
        }

        return out;
    }

    /**
     * Apply per-word gradient
     */
    applyWords(str) {
        const parts = str.split(/(\s+)/);
        const colored = [];
        let index = 0;

        const totalWords = parts.filter((p) => !/^\s+$/.test(p)).length;

        for (const part of parts) {
            if (/^\s+$/.test(part)) {
                colored.push(part);
                continue;
            }

            const t = totalWords > 1 ? index / (totalWords - 1) : 0;
            const { r, g, b } = this.at(t);
            colored.push(rgb(r, g, b)(part));
            index++;
        }

        return colored.join("");
    }
}

// -----------------------------------------------------------------------------
// FACTORY
// -----------------------------------------------------------------------------

export function gradient(stops) {
    return new Gradient(stops);
}
