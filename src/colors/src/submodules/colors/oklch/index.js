
// src/submodules/colors/oklch.js

import { parseHex } from "../core.js";
import { getColorLevel } from "../core.js";
import { rgb } from "../core.js";
import { lin_srgb_to_oklab, oklab_to_lin_srgb } from "../oklab/index.js"; 
// (import them from your existing oklab module)

// ============================================================================
// OKLAB ⇄ OKLCH
// ============================================================================

export function oklabToOklch({ L, a, b }) {
    const C = Math.sqrt(a * a + b * b);
    const H = (Math.atan2(b, a) * 180) / Math.PI;
    const Hpos = H < 0 ? H + 360 : H;
    return { L, C, H: Hpos };
}

export function oklchToOklab({ L, C, H }) {
    const rad = (H * Math.PI) / 180;
    return {
        L,
        a: C * Math.cos(rad),
        b: C * Math.sin(rad)
    };
}

// ============================================================================
// RGB ⇄ OKLCH HELPERS
// ============================================================================

function rgbToOklch({ r, g, b }) {
    const lab = lin_srgb_to_oklab(r / 255, g / 255, b / 255);
    return oklabToOklch(lab);
}

function oklchToRGB({ L, C, H }) {
    const lab = oklchToOklab({ L, C, H });
    const srgb = oklab_to_lin_srgb(lab.L, lab.a, lab.b);
    return {
        r: Math.min(255, Math.max(0, srgb.r)),
        g: Math.min(255, Math.max(0, srgb.g)),
        b: Math.min(255, Math.max(0, srgb.b))
    };
}

// ============================================================================
// HUE SPIN INTERPOLATION (OKLCH)
// ============================================================================

function mixHue(h1, h2, t) {
    let dh = h2 - h1;
    if (dh > 180) dh -= 360;
    if (dh < -180) dh += 360;
    return (h1 + dh * t + 360) % 360;
}

function mixOKLCH(a, b, t) {
    const L = a.L + (b.L - a.L) * t;
    const C = a.C + (b.C - a.C) * t;
    const H = mixHue(a.H, b.H, t);
    return { L, C, H };
}

// ============================================================================
// OKLCH HUE GRADIENT CLASS
// ============================================================================

export class OKLCHHueGradient {
    constructor(stops) {
        if (!Array.isArray(stops) || stops.length < 2)
            throw new Error("OKLCH hue gradient requires ≥ 2 stops.");

        this.stops = stops.map((c) =>
            typeof c === "string"
                ? rgbToOklch(parseHex(c))
                : rgbToOklch(c)
        );
    }

    at(t) {
        if (t <= 0) return this.stops[0];
        if (t >= 1) return this.stops[this.stops.length - 1];

        const n = this.stops.length - 1;
        const s = t * n;
        const i = Math.floor(s);
        const lt = s - i;

        const mixed = mixOKLCH(this.stops[i], this.stops[i + 1], lt);
        return oklchToRGB(mixed);
    }

    apply(str) {
        if (getColorLevel() === 0) return str;

        const chars = [...str];
        const L = chars.length;

        let out = "";
        for (let i = 0; i < L; i++) {
            const t = L <= 1 ? 0 : i / (L - 1);
            const { r, g, b } = this.at(t);
            out += rgb(r, g, b)(chars[i]);
        }
        return out;
    }
}

// ============================================================================
// FACTORIES
// ============================================================================

export function oklchHueGradient(stops) {
    return new OKLCHHueGradient(stops);
}

/**
 * Predefined perceptual hue rotations
 */
export const huePresets = {
    rainbow: () =>
        oklchHueGradient(["#ff0000", "#ff00ff", "#0000ff", "#00ffff", "#00ff00", "#ffff00", "#ff0000"]),

    heatmap: () =>
        oklchHueGradient(["#0000ff", "#00ffff", "#00ff00", "#ffff00", "#ff0000"]),

    aurora: () =>
        oklchHueGradient(["#002aff", "#00d1ff", "#47ff9a", "#dfff00"]),

    magma: () =>
        oklchHueGradient(["#000004", "#320a5c", "#781c6d", "#bc3754", "#f98c0a", "#fcffa4"]),

    rawnode_rainbow: () =>
        oklchHueGradient(["#1e3a8a", "#3b82f6", "#60a5fa", "#3b82f6", "#1e3a8a", "#ff007f"])
};
