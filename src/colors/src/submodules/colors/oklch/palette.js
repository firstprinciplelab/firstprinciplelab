
// src/submodules/colors/oklch-palette.js

import { parseHex } from "./core.js";
import { rgb } from "./core.js";
import { lin_srgb_to_oklab, oklab_to_lin_srgb } from "./oklab.js";
import { oklabToOklch, oklchToOklab } from "./oklch.js";

// ============================================================================
// INTERNAL HELPERS
// ============================================================================

function normalizeInput(c) {
    if (typeof c === "string") {
        if (c.startsWith("#")) return parseHex(c);
        throw new Error(`Unsupported palette color format: ${c}`);
    }
    if (Array.isArray(c)) {
        return { r: c[0], g: c[1], b: c[2] };
    }
    return c;
}

function rgbToOklch(rgbColor) {
    const { r, g, b } = rgbColor;
    const lab = lin_srgb_to_oklab(r / 255, g / 255, b / 255);
    return oklabToOklch(lab);
}

function oklchToRGB(oklchColor) {
    const { L, C, H } = oklchColor;
    const lab = oklchToOklab({ L, C, H });
    const srgb = oklab_to_lin_srgb(lab.L, lab.a, lab.b);
    return {
        r: Math.min(255, Math.max(0, srgb.r)),
        g: Math.min(255, Math.max(0, srgb.g)),
        b: Math.min(255, Math.max(0, srgb.b)),
    };
}

function mixHue(h1, h2, t) {
    let dh = h2 - h1;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    return (h1 + dh * t + 360) % 360;
}

function mixOKLCH(a, b, t) {
    return {
        L: a.L + (b.L - a.L) * t,
        C: a.C + (b.C - a.C) * t,
        H: mixHue(a.H, b.H, t),
    };
}

// ============================================================================
// PALETTE GENERATOR
// ============================================================================

/**
 * Generate a perceptually-uniform OKLCH ramp of N colors.
 *
 * Example:
 *    oklchPalette(["#ff0000", "#00ff00"], 5)
 */
export function oklchPalette(stops, count) {
    if (!Array.isArray(stops) || stops.length < 2) {
        throw new Error("oklchPalette requires at least two color stops.");
    }
    if (count < 2) {
        throw new Error("oklchPalette requires count >= 2.");
    }

    // Normalize input into OKLCH colors
    const oklchStops = stops.map((c) =>
        rgbToOklch(normalizeInput(c))
    );

    const result = [];
    const totalSegments = oklchStops.length - 1;

    for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const scaled = t * totalSegments;
        const idx = Math.floor(scaled);
        const lt = scaled - idx;

        const mixedOKLCH = mixOKLCH(
            oklchStops[idx],
            oklchStops[idx + 1],
            lt
        );

        const { r, g, b } = oklchToRGB(mixedOKLCH);
        result.push(rgb(r, g, b));
    }

    return result;
}

// ============================================================================
// PREDEFINED PALETTE SETS (OPTIONAL)
// ============================================================================

export const palettePresets = {
    rainbow: (count = 7) =>
        oklchPalette(
            ["#ff0000", "#ff00ff", "#0000ff", "#00ffff", "#00ff00", "#ffff00", "#ff0000"],
            count
        ),

    heatmap: (count = 5) =>
        oklchPalette(
            ["#0000ff", "#00ffff", "#00ff00", "#ffff00", "#ff0000"],
            count
        ),

    rawnode: (count = 5) =>
        oklchPalette(
            ["#1e3a8a", "#3b82f6", "#60a5fa", "#3b82f6", "#1e3a8a"], 
            count
        ),
};
