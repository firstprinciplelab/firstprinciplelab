
// src/submodules/colors/oklab.js

import { parseHex } from "../core.js";
import { getColorLevel } from "../core.js";
import { rgb } from "../core.js";

// ============================================================================
// RGB <-> OKLAB CONVERSION (Zero Dependency)
// ============================================================================

export function lin_srgb_to_oklab(r, g, b) {
    // Convert to linear sRGB
    r = r <= 0.04045 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
    g = g <= 0.04045 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
    b = b <= 0.04045 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);

    // LMS transform
    const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

    // Cube roots
    const l_ = Math.cbrt(l);
    const m_ = Math.cbrt(m);
    const s_ = Math.cbrt(s);

    // OKLab
    return {
        L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
    };
}

export function oklab_to_lin_srgb(L, a, b) {
    // Reverse OKLab to LMS cube roots
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    // Linear sRGB
    const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bl = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    // Clamp & encode as sRGB
    return {
        r: Math.round(255 * (r <= 0.0031308 ? r * 12.92 : 1.055 * Math.pow(r, 1 / 2.4) - 0.055)),
        g: Math.round(255 * (g <= 0.0031308 ? g * 12.92 : 1.055 * Math.pow(g, 1 / 2.4) - 0.055)),
        b: Math.round(255 * (bl <= 0.0031308 ? bl * 12.92 : 1.055 * Math.pow(bl, 1 / 2.4) - 0.055)),
    };
}

// ============================================================================
// MIX IN OKLAB
// ============================================================================

function normalizeColor(c) {
    if (typeof c === "string") {
        if (c.startsWith("#")) return parseHex(c);
        throw new Error(`Unsupported color format: ${c}`);
    }
    if (Array.isArray(c)) {
        return { r: c[0], g: c[1], b: c[2] };
    }
    return c;
}

function mixOKLAB(a, b, t) {
    const lab1 = lin_srgb_to_oklab(a.r / 255, a.g / 255, a.b / 255);
    const lab2 = lin_srgb_to_oklab(b.r / 255, b.g / 255, b.b / 255);

    const L = lab1.L + (lab2.L - lab1.L) * t;
    const Aa = lab1.a + (lab2.a - lab1.a) * t;
    const Bb = lab1.b + (lab2.b - lab1.b) * t;

    return oklab_to_lin_srgb(L, Aa, Bb);
}

// ============================================================================
// OKLAB GRADIENT ENGINE
// ============================================================================

export class OKLABGradient {
    constructor(stops = []) {
        if (!Array.isArray(stops) || stops.length < 2)
            throw new Error("OKLAB gradient requires at least two stops.");
        this.stops = stops.map(normalizeColor);
    }

    at(t) {
        if (t <= 0) return this.stops[0];
        if (t >= 1) return this.stops[this.stops.length - 1];

        const n = this.stops.length - 1;
        const scaled = t * n;
        const idx = Math.floor(scaled);
        const localT = scaled - idx;

        return mixOKLAB(this.stops[idx], this.stops[idx + 1], localT);
    }

    apply(str) {
        if (getColorLevel() === 0) return str;

        const chars = [...str];
        const length = chars.length;
        if (length === 0) return str;

        let out = "";

        for (let i = 0; i < length; i++) {
            const t = length > 1 ? i / (length - 1) : 0;
            const { r, g, b } = this.at(t);
            out += rgb(r, g, b)(chars[i]);
        }

        return out;
    }
}

// ============================================================================
// FACTORY
// ============================================================================

export function oklabGradient(stops) {
    return new OKLABGradient(stops);
}
