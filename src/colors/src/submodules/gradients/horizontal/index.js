
'use strict';
import { parseColor } from "../../utils/color-parser/index.js";

// src/submodules/gradients/horizontal/index.js
// moved import for { parseColor }

/**
 * Applies a horizontal color gradient to a string.
 * This is a **synchronous** and blocking function, best for shorter text.
 * @param {string} text - The text to colorize.
 * @param {object|string} start - The starting color (e.g., {R,G,B}, '#FF0000', 'rgb(255,0,0)').
 * @param {object|string} end - The ending color.
 * @returns {string} The gradient-colored text string.
 */
function horizontalGradient(text, start, end) {
    const textStr = String(text);
    if (textStr.length === 0) return "";

    // Use default colors if parsing fails
    const startColor = parseColor(start, { R: 0, G: 255, B: 0 });
    const endColor = parseColor(end, { R: 0, G: 255, B: 128 });

    const textLength = textStr.length;
    // Handle the single-character edge case to avoid division by zero
    const divisor = textLength > 1 ? textLength - 1 : 1;

    let result = '';
    for (let i = 0; i < textLength; i++) {
        const char = textStr[i];
        // For a single character, ratio will be 0, correctly applying the start color.
        const ratio = i / divisor;

        // Interpolate the color for the character
        const r = Math.round(startColor.R * (1 - ratio) + endColor.R * ratio);
        const g = Math.round(startColor.G * (1 - ratio) + endColor.G * ratio);
        const b = Math.round(startColor.B * (1 - ratio) + endColor.B * ratio);
        
        result += `\x1b[38;2;${r};${g};${b}m${char}\x1b[0m`;
    }

    return result;
}

/**
 * Applies a horizontal color gradient asynchronously.
 * This is **non-blocking** and best for very long strings.
 * @param {string} text - The text to colorize.
 * @param {object|string} start - The starting color.
 * @param {object|string} end - The ending color.
 * @returns {Promise<string>} A promise that resolves with the gradient-colored text string.
 */
function horizontalGradientAsync(text, start, end) {
    return new Promise((resolve, reject) => {
        process.nextTick(() => {
            try {
                const result = horizontalGradient(text, start, end);
                resolve(result);
            } catch (error)
{
                reject(error);
            }
        });
    });
}

export default {
    horizontalGradient,
    horizontalGradientAsync,
};
