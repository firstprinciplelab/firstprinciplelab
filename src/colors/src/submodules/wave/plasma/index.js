
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { parseColor } from "../../utils/color-parser/index.js";

// moved import for { parseColor }

/**
 * Creates a fluid "plasma" color effect that flows across text.
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.speed=80] - Animation speed in ms.
 * @param {number} [options.line=5] - The console line to draw on.
 * @param {string[]} [options.colors=['#ff00ff', '#00ffff', '#ffff00']] - Colors for the plasma blend.
 * @returns {object} A controller object with start(), stop(), and updateText() methods.
 */
function plasmaWave(initialText = "Plasma Wave", options = {}) {
    const { speed = 80, line = 5, colors = ['#ff00ff', '#00ffff', '#ffff00'] } = options;
    const parsedColors = colors.map(c => parseColor(c));

    let animationIntervalId = null;
    let step = 0;
    let currentText = initialText;

    const render = () => {
        let buffer = `\x1b[${line};0H\x1b[K`;
        let result = '';

        for (let i = 0; i < currentText.length; i++) {
            // Complex sine wave combination for a more organic blend
            const t1 = Math.sin((i / 8) + (step / 5));
            const t2 = Math.sin((i / 5) + (step / 3));
            const t3 = Math.sin((i / 12) + (step / 8));
            const blendFactor = (t1 + t2 + t3) / 3;

            // Map the blend factor to our color array
            const colorRatio = (blendFactor + 1) / 2; // Normalize to 0-1
            const colorStopIndex = colorRatio * (parsedColors.length - 1);
            const startIndex = Math.floor(colorStopIndex);
            const endIndex = Math.min(startIndex + 1, parsedColors.length - 1);
            const segmentRatio = colorStopIndex - startIndex;

            const startColor = parsedColors[startIndex];
            const endColor = parsedColors[endIndex];
            
            const r = Math.round(startColor.R * (1 - segmentRatio) + endColor.R * segmentRatio);
            const g = Math.round(startColor.G * (1 - segmentRatio) + endColor.G * segmentRatio);
            const b = Math.round(startColor.B * (1 - segmentRatio) + endColor.B * segmentRatio);
            
            result += `\x1b[38;2;${r};${g};${b}m${currentText[i]}`;
        }
        
        buffer += result + '\x1b[0m';
        process.stdout.write(buffer);
        step++;
    };

    // Controller methods (start, stop, etc.)
    const start = () => {
        if (animationIntervalId) return;
        process.stdout.write('\x1B[?25l');
        animationIntervalId = setInterval(render, speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        process.stdout.write(`\x1b[${line};0H\x1b[K\x1B[?25h`);
    };

    const updateText = (newText) => { currentText = newText; };
    
    
    const controller = { start, stop, updateText };
    registerLegacyController(controller);
    return controller;
}

export default { plasmaWave };
