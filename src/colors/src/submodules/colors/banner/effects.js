
// src/submodules/colors/banner-effects.js

import { rgb } from "./core.js";
import { visibleWidth } from "./width.js";

// Default subtle shadow color (dark blue / blackish)
const DEFAULT_SHADOW_COLOR = rgb(30, 30, 40);

// Default glow (light blue)
const DEFAULT_GLOW_COLOR = rgb(120, 160, 255);

// Outline color
const DEFAULT_OUTLINE_COLOR = rgb(200, 200, 200);

/**
 * Creates a drop-shadow effect by duplicating the banner
 * slightly offset behind the main text.
 *
 * options:
 *  - dx, dy: shadow offset
 *  - color: rgb() style function
 */
export function applyShadow(lines, opts = {}) {
    const {
        dx = 2,
        dy = 1,
        color = DEFAULT_SHADOW_COLOR,
    } = opts;

    const height = lines.length;
    const width = Math.max(...lines.map((l) => visibleWidth(l)));

    // Build shadow grid
    const shadow = Array.from({ length: height + dy }, () =>
        " ".repeat(width + dx)
    );

    // Place shadow text
    for (let i = 0; i < height; i++) {
        const row = lines[i];
        shadow[i + dy] =
            shadow[i + dy].slice(0, dx) +
            color(row) +
            shadow[i + dy].slice(dx + visibleWidth(row));
    }

    // Overlay original on top of shadow
    const out = shadow.slice();
    for (let i = 0; i < height; i++) {
        if (!out[i]) out[i] = "";
        out[i] =
            out[i].slice(0, 0) + lines[i] + out[i].slice(visibleWidth(lines[i]));
    }

    return out;
}

/**
 * Glow effect: a soft duplicated outline around each row.
 * We fake glow by duplicating each row above and below.
 */
export function applyGlow(lines, opts = {}) {
    const {
        color = DEFAULT_GLOW_COLOR,
        size = 1 // thickness
    } = opts;

    const topGlow = lines.map((l) => color(l));
    const bottomGlow = lines.map((l) => color(l));

    // Insert glow rows
    const out = [
        ...topGlow.slice(0, size),
        ...lines,
        ...bottomGlow.slice(0, size)
    ];

    return out;
}

/**
 * Outline effect: draw a 1-pixel border made from characters of
 * the outline font color around all rows.
 */
export function applyOutline(lines, opts = {}) {
    const {
        color = DEFAULT_OUTLINE_COLOR,
        char = "█"
    } = opts;

    const width = Math.max(...lines.map((l) => visibleWidth(l)));

    const top = color(char.repeat(width + 4));
    const bottom = color(char.repeat(width + 4));

    const body = lines.map((l) =>
        color(`${char} `) +
        l +
        color(` ${char}`)
    );

    return [top, ...body, bottom];
}


// ---------------------------------------------------------------------------
// Unified Effects API
// ---------------------------------------------------------------------------
export const bannerEffects = {
    shadow(lines, opts) {
        return applyShadow(lines, opts);
    },

    glow(lines, opts) {
        return applyGlow(lines, opts);
    },

    outline(lines, opts) {
        return applyOutline(lines, opts);
    }
};

export default bannerEffects;
