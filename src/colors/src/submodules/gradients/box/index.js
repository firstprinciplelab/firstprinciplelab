
'use strict';
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a box with a vertical background gradient and places text inside.
 *
 * @param {object} [options={}] - Configuration options.
 * @param {string|object} [options.startColor='red'] - The starting color of the gradient.
 * @param {string|object} [options.endColor='blue'] - The ending color of the gradient.
 * @param {number} [options.width=40] - The width of the box.
 * @param {number} [options.height=10] - The height of the box.
 * @param {string} [options.text='Gradient Box'] - The text to place inside the box.
 * @param {string|object} [options.textColor='white'] - The color of the text.
 * @param {string} [options.align='center'] - Horizontal alignment ('left', 'center', 'right').
 * @param {string} [options.verticalAlign='middle'] - Vertical alignment ('top', 'middle', 'bottom').
 * @returns {string} The complete gradient box as a multi-line string.
 */
function gradientBox(options = {}) {
    const {
        startColor = 'red',
        endColor = 'blue',
        width = 40,
        height = 10,
        text = "Gradient Box",
        textColor = 'white',
        align = 'center',
        verticalAlign = 'middle',
    } = options;

    // 1. Parse colors into a standard format
    const sColor = rawnode.parse(startColor);
    const eColor = rawnode.parse(endColor);

    // 2. Create the raw gradient background
    const lines = [];
    for (let i = 0; i < height; i++) {
        // Handle the single-line case to prevent division by zero
        const ratio = height > 1 ? i / (height - 1) : 1.0;
        
        // Interpolate color
        const mixedColor = rawnode.mix(sColor, eColor, ratio);
        const hex = rawnode.stringify(mixedColor, 'hex');
        
        lines.push(rawnode.bg(hex)(' '.repeat(width)));
    }
    
    // 3. Position and inject the text
    const textLines = String(text).split('\n');
    let startRow;

    // Calculate vertical position
    switch (verticalAlign) {
        case 'top':
            startRow = 0;
            break;
        case 'bottom':
            startRow = height - textLines.length;
            break;
        default: // 'middle'
            startRow = Math.floor((height - textLines.length) / 2);
    }
    
    textLines.forEach((line, index) => {
        const row = startRow + index;
        if (row >= 0 && row < height) {
            // Calculate horizontal position
            let startCol;
            const strippedLine = rawnode.strip(line); // Use visible length for alignment
            switch (align) {
                case 'left':
                    startCol = 0;
                    break;
                case 'right':
                    startCol = width - strippedLine.length;
                    break;
                default: // 'center'
                    startCol = Math.floor((width - strippedLine.length) / 2);
            }

            // Inject the styled text into the gradient line
            const backgroundLine = lines[row];
            const styledText = rawnode[textColor](line);
            lines[row] = backgroundLine.slice(0, startCol) + styledText + backgroundLine.slice(startCol + strippedLine.length);
        }
    });

    return lines.join('\n');
}

export default { gradientBox };
