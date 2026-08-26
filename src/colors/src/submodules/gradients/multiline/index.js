
'use strict';
import rawnode from "../../color-functions/index.js";


// FIX: Corrected the require path as you pointed out.// moved import for rawnode

/**
 * Applies a vertical gradient to multiple lines of text.
 *
 * @param {string|object|Array} startColor - The starting color.
 * @param {string|object|Array} endColor - The ending color.
 * @param {string[]|string} text - An array of strings or a single multi-line string.
 * @returns {string} The text with the gradient applied.
 */
function multiLineGradient(startColor, endColor, text) {
    // 1. Parse colors into a standard { r, g, b } format (values 0-1)
    const sColor = rawnode.parse(startColor || '#ff0000'); // Default to red
    const eColor = rawnode.parse(endColor || '#0000ff'); // Default to blue

    // 2. Ensure text is an array of lines
    const textLines = Array.isArray(text) ? text : String(text || '').split('\n');
    if (!textLines.length) return '';
    
    const lineCount = textLines.length;

    // 3. Handle the single-line bug to prevent division by zero
    if (lineCount === 1) {
        // Use rawnode.fg() to apply the parsed color object
        return rawnode.fg(sColor)(textLines[0]);
    }

    return textLines
        .map((line, i) => {
            // The ratio determines how far between the start and end color we are
            const ratio = i / (lineCount - 1);
            
            // Interpolate each color channel (now using 0-1 range from fns.js)
            const r = Math.round(sColor.r * 255 * (1 - ratio) + eColor.r * 255 * ratio);
            const g = Math.round(sColor.g * 255 * (1 - ratio) + eColor.g * 255 * ratio);
            const b = Math.round(sColor.b * 255 * (1 - ratio) + eColor.b * 255 * ratio);
            
            return `\x1b[38;2;${r};${g};${b}m${line}\x1b[0m`;
        })
        .join("\n");
}

export default { multiLineGradient };
