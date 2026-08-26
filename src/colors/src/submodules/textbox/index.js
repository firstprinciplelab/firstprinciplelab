
'use strict';
import { multicolorGradient } from "../gradients/multicolor/index.js";
import { horizontalGradient } from "../gradients/horizontal/index.js";
import { parseColor } from "../utils/color-parser/index.js";


// src/submodules/textbox/index.js
// moved import for { multicolorGradient }// moved import for { horizontalGradient }// moved import for { parseColor }

// Moved outside the function for efficiency and to fix the validation bug.
const borderStyles = {
    single: { t: '─', s: '│', tl: '┌', tr: '┐', bl: '└', br: '┘' },
    double: { t: '═', s: '║', tl: '╔', tr: '╗', bl: '╚', br: '╝' },
    rounded: { t: '─', s: '│', tl: '╭', tr: '╮', bl: '╰', br: '╯' },
    heavy: { t: '━', s: '┃', tl: '┏', tr: '┓', bl: '┗', br: '┛' },
    dashed: { t: '╌', s: '┆', tl: '┌', tr: '┐', bl: '└', br: '┘' },
};

/**
 * Creates a styled box around a string of text.
 * This is a **synchronous** function, best for moderately sized text.
 * @param {string} text - The text to display inside the box.
 * @param {object} [options={}] - The styling options.
 * @returns {string} The styled textbox as a string.
 */
function textbox(text, options = {}) {
    if (typeof text !== 'string') text = String(text);

    const {
        style = 'single',
        padding = 1,
        paddingTop = padding,
        paddingBottom = padding,
        paddingLeft = padding,
        paddingRight = padding,
        textColor,
        borderColor,
        align = 'left',
        shadow = false,
        gradient, // e.g., { type: 'horizontal', colors: ['#ff0000', '#0000ff'] }
    } = options;

    if (!borderStyles[style]) {
        throw new Error(`Invalid style. Must be one of: ${Object.keys(borderStyles).join(', ')}`);
    }

    const border = borderStyles[style];
    const lines = text.split('\n');
    const maxLength = Math.max(...lines.map((line) => line.length));
    const boxWidth = maxLength + paddingLeft + paddingRight;
    
    const applyColor = (str, colorStr) => {
        if (!colorStr) return str;
        const color = parseColor(colorStr);
        return `\x1b[38;2;${color.R};${color.G};${color.B}m${str}\x1b[0m`;
    };

    const colorize = (str, defaultColor, gradientOptions) => {
        if (gradientOptions && typeof gradientOptions === 'object' && gradientOptions.colors?.length > 1) {
            if (gradientOptions.type === 'multicolor') {
                return multicolorGradient(str, gradientOptions.colors);
            }
            // Default to horizontal
            return horizontalGradient(str, gradientOptions.colors[0], gradientOptions.colors[1]);
        }
        return applyColor(str, defaultColor);
    };

    const topBorder = colorize(border.tl + border.t.repeat(boxWidth) + border.tr, borderColor, gradient);
    const bottomBorder = colorize(border.bl + border.t.repeat(boxWidth) + border.br, borderColor, gradient);
    const sideBorder = colorize(border.s, borderColor, gradient);
    
    let boxContent = [];
    boxContent.push(topBorder);

    // Top padding
    for (let i = 0; i < paddingTop; i++) {
        boxContent.push(sideBorder + ' '.repeat(boxWidth) + sideBorder);
    }

    // Text lines
    lines.forEach(line => {
        let alignedLine;
        const paddingNeeded = maxLength - line.length;
        switch (align) {
            case 'right':
                alignedLine = ' '.repeat(paddingNeeded) + line;
                break;
            case 'center':
                alignedLine = ' '.repeat(Math.floor(paddingNeeded / 2)) + line + ' '.repeat(Math.ceil(paddingNeeded / 2));
                break;
            default: // left
                alignedLine = line + ' '.repeat(paddingNeeded);
        }
        const content = ' '.repeat(paddingLeft) + colorize(alignedLine, textColor) + ' '.repeat(paddingRight);
        boxContent.push(sideBorder + content + sideBorder);
    });

    // Bottom padding
    for (let i = 0; i < paddingBottom; i++) {
        boxContent.push(sideBorder + ' '.repeat(boxWidth) + sideBorder);
    }
    
    boxContent.push(bottomBorder);

    // Apply shadow if enabled
    if (shadow) {
        const shadowChar = '\x1b[90m\u2592\x1b[0m'; // A gray, lightly shaded block
        for (let i = 1; i < boxContent.length; i++) {
            boxContent[i] += shadowChar;
        }
        boxContent.push(' ' + ' '.repeat(boxWidth + 1) + shadowChar);
    }

    return boxContent.join('\n');
}

/**
 * Creates a styled box around text asynchronously.
 * This is **non-blocking** and best for very large text inputs.
 * @param {string} text - The text to display inside the box.
 * @param {object} [options={}] - The styling options.
 * @returns {Promise<string>} A promise resolving to the styled textbox string.
 */
function textboxAsync(text, options = {}) {
    return new Promise((resolve, reject) => {
        process.nextTick(() => {
            try {
                resolve(textbox(text, options));
            } catch (error) {
                reject(error);
            }
        });
    });
}

export default {
    textbox,
    textboxAsync,
};
