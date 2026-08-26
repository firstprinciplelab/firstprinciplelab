
'use strict';
import { parseColor } from "../../utils/color-parser/index.js";

// moved import for { parseColor }

/**
 * Applies a multi-color horizontal gradient to a string.
 * This is a **synchronous** and blocking function, best for shorter text.
 * @param {string} text - The text to colorize.
 * @param {Array<object|string>} colors - An array of colors (e.g., {R,G,B}, '#FF0000', 'rgb(255,0,0)').
 * @returns {string} The gradient-colored text string.
 */
function multicolorGradient(text, colors) {
    const textStr = String(text);
    if (textStr.length === 0 || !Array.isArray(colors) || colors.length < 2) {
        return textStr;
    }

    const parsedColors = colors.map((c) => parseColor(c));
    const numColors = parsedColors.length;
    const textLength = textStr.length;
    
    // The last character is at index length - 1, so we divide by that for a 0.0 to 1.0 range.
    const divisor = textLength > 1 ? textLength - 1 : 1;

    let result = '';
    for (let i = 0; i < textLength; i++) {
        const char = textStr[i];
        // Calculate the overall position in the total gradient (0.0 to 1.0)
        const totalRatio = i / divisor;

        // Determine which two colors we are currently between
        const colorStopIndex = totalRatio * (numColors - 1);
        const startIndex = Math.floor(colorStopIndex);
        const endIndex = Math.min(startIndex + 1, numColors - 1);

        // Calculate the position *within* the current color segment
        const segmentRatio = colorStopIndex - startIndex;

        const startColor = parsedColors[startIndex];
        const endColor = parsedColors[endIndex];

        // Interpolate the color for the character
        const r = Math.round(startColor.R * (1 - segmentRatio) + endColor.R * segmentRatio);
        const g = Math.round(startColor.G * (1 - segmentRatio) + endColor.G * segmentRatio);
        const b = Math.round(startColor.B * (1 - segmentRatio) + endColor.B * segmentRatio);

        result += `\x1b[38;2;${r};${g};${b}m${char}\x1b[0m`;
    }

    return result;
}

/**
 * Applies a multi-color horizontal gradient asynchronously.
 * This is **non-blocking** and best for very long strings.
 * @param {string} text - The text to colorize.
 * @param {Array<object|string>} colors - An array of colors.
 * @returns {Promise<string>} A promise that resolves with the gradient-colored text string.
 */
function multicolorGradientAsync(text, colors) {
    return new Promise((resolve, reject) => {
        process.nextTick(() => {
            try {
                const result = multicolorGradient(text, colors);
                resolve(result);
            } catch (error) {
                reject(error);
            }
        });
    });
}

export default {
    multicolorGradient,
    multicolorGradientAsync,
};
