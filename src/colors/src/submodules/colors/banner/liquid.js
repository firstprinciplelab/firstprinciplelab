
// src/submodules/colors/banner-liquid.js

import { rgb } from "../core.js";
import { visibleWidth } from "../width/index.js";

/**
 * Liquid fill effect:
 *
 * Colors shift across characters using sine waves,
 * creating a flowing / lava / neon animation effect.
 *
 * Works on:
 * - static banners
 * - multi-line banners
 * - animated banners (effectOptions includes frame)
 * - all fonts, all gradients
 *
 * Options:
 *   - speed:   motion multiplier
 *   - freqX:   horizontal frequency
 *   - freqY:   vertical frequency
 *   - amplitude: color variation amplitude (0..1)
 *   - baseGradient: the gradient object used to color characters
 */
export function applyLiquidFill(lines, opts = {}) {
    const {
        frame = 0,         // used during animated banners
        speed = 0.15,      // movement speed
        freqX = 0.20,      // horizontal sine frequency
        freqY = 0.35,      // vertical sine frequency
        amplitude = 0.35,  // color variation
        baseGradient = null,
    } = opts;

    if (!baseGradient || !baseGradient.apply) {
        throw new Error("applyLiquidFill requires a gradient in effectOptions.baseGradient");
    }

    const output = [];

    const rows = lines.length;

    for (let y = 0; y < rows; y++) {
        const row = lines[y];
        const chars = [...row];
        const cols = chars.length;

        let rendered = "";

        for (let x = 0; x < cols; x++) {
            const ch = chars[x];

            // Compute sine-wave based offset
            const wave =
                Math.sin((x * freqX) + (frame * speed)) +
                Math.sin((y * freqY) + (frame * speed * 0.6));

            // Normalize wave (-2..2) into (0..1)
            const t = ((wave / 2) + 0.5) * amplitude;

            // Shift gradient by offset 't'
            const shifted = baseGradient.at(t);
            const styled = rgb(shifted.r, shifted.g, shifted.b)(ch);
            rendered += styled;
        }

        output.push(rendered);
    }

    return output;
}

export default applyLiquidFill;
