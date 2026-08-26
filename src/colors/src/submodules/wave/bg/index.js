
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { parseColor } from "../../utils/color-parser/index.js";

// moved import for { parseColor }

/**
 * Creates a terminal animation with a waving, gradient background.
 *
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @param {number} [options.amplitude=1] - The height of the wave.
 * @param {number} [options.frequency=0.2] - The frequency of the wave.
 * @param {string|object} [options.textColor='white'] - The color of the text.
 * @param {string[]} [options.bgColors=['#555555', '#000000']] - Gradient colors for the background.
 * @param {number} [options.line=5] - The console line to draw the animation on.
 * @returns {object} A controller object with start(), stop(), and updateText() methods.
 */
function bgWave(initialText = "Background Wave!", options = {}) {
    const {
        speed = 100,
        amplitude = 1,
        frequency = 0.2,
        textColor = 'white',
        bgColors = ['#555555', '#111111'],
        line = 5,
    } = options;

    const parsedTextColor = parseColor(textColor);
    const parsedBgColors = bgColors.map(c => parseColor(c));

    let animationIntervalId = null;
    let step = 0;
    let currentText = initialText;

    const render = () => {
        let buffer = '';
        // Move cursor to the start of the line and clear it completely
        buffer += `\x1b[${line};0H\x1b[K`;

        let waveText = '';
        const fgColorCode = `\x1b[38;2;${parsedTextColor.R};${parsedTextColor.G};${parsedTextColor.B}m`;

        for (let i = 0; i < currentText.length; i++) {
            const char = currentText[i];
            const yOffset = Math.round(amplitude * Math.sin(frequency * (i + step)));

            // Calculate background color based on position and step for a moving gradient
            const totalRatio = ((i + step * 0.5) % currentText.length) / (currentText.length - 1);
            const colorStopIndex = totalRatio * (parsedBgColors.length - 1);
            const startIndex = Math.floor(colorStopIndex);
            const endIndex = Math.min(startIndex + 1, parsedBgColors.length - 1);
            const segmentRatio = colorStopIndex - startIndex;

            const startColor = parsedBgColors[startIndex];
            const endColor = parsedBgColors[endIndex];
            
            const r = Math.round(startColor.R * (1 - segmentRatio) + endColor.R * segmentRatio);
            const g = Math.round(startColor.G * (1 - segmentRatio) + endColor.G * segmentRatio);
            const b = Math.round(startColor.B * (1 - segmentRatio) + endColor.B * segmentRatio);
            const bgColorCode = `\x1b[48;2;${r};${g};${b}m`;

            // Combine background, foreground, and the character itself
            const coloredChar = `${bgColorCode}${fgColorCode}${char}\x1b[0m`;

            // Wrap the styled character in vertical movement codes
            waveText += `\x1b[s\x1b[${Math.abs(yOffset)}${yOffset > 0 ? 'A' : 'B'}${coloredChar}\x1b[u`;
        }
        
        buffer += waveText;
        
        process.stdout.write(buffer);
        step++;
    };

    const start = () => {
        if (animationIntervalId) return;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        animationIntervalId = setInterval(render, speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        process.stdout.write(`\x1b[${line};0H\x1b[K\x1B[?25h`); // Clear line and show cursor
    };

    const updateText = (newText) => {
        currentText = newText;
    };

        const controller = { start, stop, updateText };
    registerLegacyController(controller);
    return controller;
}

export default { bgWave };
