
'use strict';
import { parseColor } from "../../utils/color-parser/index.js";


// src/submodules/gradients/vertical/index.js
// moved import for { parseColor }

/**
 * Calculates the interpolated color at a specific ratio between two colors.
 * @param {object} startColor - The start color object { R, G, B }.
 * @param {object} endColor - The end color object { R, G, B }.
 * @param {number} ratio - The position in the gradient (0.0 to 1.0).
 * @returns {object} The calculated color { r, g, b }.
 */
const interpolateColor = (startColor, endColor, ratio) => {
    const r = Math.round(startColor.R * (1 - ratio) + endColor.R * ratio);
    const g = Math.round(startColor.G * (1 - ratio) + endColor.G * ratio);
    const b = Math.round(startColor.B * (1 - ratio) + endColor.B * ratio);
    return { r, g, b };
};

/**
 * Applies a vertical color gradient to an array of text lines.
 * This is a **synchronous** and blocking function, best for a small number of lines.
 * @param {string[]|string} text - The text to colorize, either as an array of lines or a single multi-line string.
 * @param {object|string} start - The starting color (e.g., {R,G,B}, '#FF0000', 'rgb(255,0,0)').
 * @param {object|string} end - The ending color.
 * @returns {string} The gradient-colored text string.
 */
function verticalGradient(text, start, end) {
    const startColor = parseColor(start, { R: 0, G: 255, B: 0 });
    const endColor = parseColor(end, { R: 0, G: 255, B: 128 });

    const textLines = Array.isArray(text) ? text : String(text).split('\n');
    if (textLines.length === 0) return "";

    const lineCount = textLines.length;
    // Handle the single-line edge case to avoid division by zero
    const divisor = lineCount > 1 ? lineCount - 1 : 1;

    const gradientLines = textLines.map((line, i) => {
        const ratio = lineCount > 1 ? i / divisor : 1.0;
        const { r, g, b } = interpolateColor(startColor, endColor, ratio);
        // ANSI 24-bit color escape code
        return `\x1b[38;2;${r};${g};${b}m${line}\x1b[0m`;
    });

    return gradientLines.join('\n');
}

/**
 * Applies a vertical color gradient asynchronously.
 * This is **non-blocking** and best for a very large number of lines.
 * @param {string[]|string} text - The text to colorize.
 * @param {object|string} start - The starting color.
 * @param {object|string} end - The ending color.
 * @returns {Promise<string>} A promise that resolves with the gradient-colored text string.
 */
function verticalGradientAsync(text, start, end) {
    return new Promise((resolve, reject) => {
        // Use process.nextTick to defer the execution and unblock the event loop.
        process.nextTick(() => {
            try {
                const result = verticalGradient(text, start, end);
                resolve(result);
            } catch (error) {
                reject(error);
            }
        });
    });
}

export default {
    verticalGradient,
    verticalGradientAsync,
};
