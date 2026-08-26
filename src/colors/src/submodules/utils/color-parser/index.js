
'use strict';

/**
 * Parses a color input into an { R, G, B } object.
 * Supports hex strings, rgb strings, and objects.
 * @param {any} colorInput - The color to parse.
 * @param {object} defaultColor - The color to return on failure.
 * @returns {{R: number, G: number, B: number}}
 */
function parseColor(colorInput, defaultColor) {
    if (!colorInput) return defaultColor;

    // Already in the correct format
    if (typeof colorInput === "object" && "R" in colorInput && "G" in colorInput && "B" in colorInput) {
        return colorInput;
    }

    if (typeof colorInput === 'string') {
        // Handle hex: #f00, #ff0000
        const hexMatch = colorInput.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i) 
            || colorInput.match(/^#?([a-f\d])([a-f\d])([a-f\d])$/i);
        if (hexMatch) {
            const [, r, g, b] = hexMatch.map(c => c.length === 1 ? c + c : c);
            return {
                R: parseInt(r, 16),
                G: parseInt(g, 16),
                B: parseInt(b, 16),
            };
        }

        // Handle rgb: rgb(255, 0, 0)
        const rgbMatch = colorInput.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i);
        if (rgbMatch) {
            return {
                R: parseInt(rgbMatch[1], 10),
                G: parseInt(rgbMatch[2], 10),
                B: parseInt(rgbMatch[3], 10),
            };
        }
    }
    
    // If all parsing fails, return the default
    return defaultColor;
}

export default { parseColor };
