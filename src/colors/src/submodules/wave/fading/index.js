
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { parseColor } from "../../utils/color-parser/index.js";

// moved import for { parseColor }

/**
 * Creates a terminal animation that displays text in a sine wave with a fading effect.
 *
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @param {number} [options.amplitude=1] - The height of the wave.
 * @param {number} [options.frequency=0.2] - The frequency of the wave.
 * @param {string|object} [options.color='white'] - The peak color of the wave.
 * @param {string|object} [options.fadeColor='black'] - The color the wave fades to.
 * @param {number} [options.line=5] - The console line to draw the animation on.
 * @returns {object} A controller object with start(), stop(), and updateText() methods.
 */
function fadingWave(initialText = "Fading Wave!", options = {}) {
    const {
        speed = 100,
        amplitude = 1,
        frequency = 0.2,
        color = 'white',
        fadeColor = 'black',
        line = 5,
    } = options;

    const startColor = parseColor(color);
    const endColor = parseColor(fadeColor);

    let animationIntervalId = null;
    let step = 0;
    let currentText = initialText;
    let lastLength = 0;

    const render = () => {
        let buffer = '';
        // Move cursor to the start of the line and clear it completely.
        // This is a simple and effective cleanup for single-line animations.
        buffer += `\x1b[${line};0H\x1b[K`;

        let waveText = '';
        for (let i = 0; i < currentText.length; i++) {
            const char = currentText[i];
            const sineValue = Math.sin(frequency * (i + step));
            
            // Calculate vertical position
            const yOffset = Math.round(amplitude * sineValue);
            
            // Calculate opacity/fade. We use (sineValue + 1) / 2 to get a 0.0 to 1.0 range.
            const fadeRatio = (sineValue + 1) / 2;

            // Interpolate color between the main color and the fade color
            const r = Math.round(endColor.R * (1 - fadeRatio) + startColor.R * fadeRatio);
            const g = Math.round(endColor.G * (1 - fadeRatio) + startColor.G * fadeRatio);
            const b = Math.round(endColor.B * (1 - fadeRatio) + startColor.B * fadeRatio);

            const colorCode = `\x1b[38;2;${r};${g};${b}m`;

            // Build the string with cursor movements for each character
            // Save cursor, move vertically, apply color, print char, restore cursor, reset color
            waveText += `\x1b[s\x1b[${Math.abs(yOffset)}${yOffset > 0 ? 'A' : 'B'}${colorCode}${char}\x1b[u\x1b[0m`;
        }
        
        buffer += waveText;
        lastLength = currentText.length;
        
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
        // Clear the animation line and show the cursor
        process.stdout.write(`\x1b[${line};0H\x1b[K\x1B[?25h`);
    };

    const updateText = (newText) => {
        currentText = newText;
    };

        const controller = { start, stop, updateText };
    registerLegacyController(controller);
    return controller;
}

export default { fadingWave };
