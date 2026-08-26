
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";
import { parseColor } from "../../utils/color-parser/index.js";

// moved import for { multicolorGradient }// moved import for { parseColor }

/**
 * Creates a "combined" wave animation with independent foreground and background gradients.
 *
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @param {number} [options.amplitude=1] - The height of the wave.
 * @param {number} [options.frequency=0.2] - The frequency of the wave.
 * @param {string[]} [options.textColors=['#ff0000', '#00ff00', '#0000ff']] - Gradient colors for the text.
 * @param {string[]} [options.bgColors=['#444444', '#111111']] - Gradient colors for the background.
 * @param {number} [options.line=5] - The console line to draw the animation on.
 * @returns {object} A controller object with start(), stop(), and updateText() methods.
 */
function combinedWave(initialText = "Combined Wave!", options = {}) {
    const {
        speed = 100,
        amplitude = 1,
        frequency = 0.2,
        textColors = ['#e63946', '#f1faee', '#a8dadc', '#457b9d', '#1d3557'],
        bgColors = ['#222222', '#000000'],
        line = 5,
    } = options;

    let animationIntervalId = null;
    let step = 0;
    let currentText = initialText;

    // Pre-parse background colors into an array of {R, G, B} objects for manual interpolation
    const parsedBgColors = bgColors.map(c => parseColor(c));

    const render = () => {
        let buffer = '';
        // Move cursor to the start of the line and clear it completely
        buffer += `\x1b[${line};0H\x1b[K`;

        // 1. Generate the wavy text characters with vertical movement
        let wavyChars = '';
        for (let i = 0; i < currentText.length; i++) {
            const char = currentText[i];
            const yOffset = Math.round(amplitude * Math.sin(frequency * (i + step)));
            wavyChars += `\x1b[s\x1b[${Math.abs(yOffset)}${yOffset > 0 ? 'A' : 'B'}${char}\x1b[u`;
        }

        // 2. Apply a moving multicolor gradient to the TEXT
        const dynamicTextColors = [...textColors.slice(step % textColors.length), ...textColors.slice(0, step % textColors.length)];
        const coloredWavyText = multicolorGradient(wavyChars, dynamicTextColors);

        // 3. Manually apply a moving background gradient
        // We do this manually to combine it with the complex foreground codes
        let finalOutput = '';
        const coloredChars = coloredWavyText.split(/(?=\x1b)/); // Split before each ANSI code
        
        for (let i = 0; i < coloredChars.length; i++) {
            // This logic is a bit naive but works for this structure.
            // A true parser would be needed for arbitrary ANSI combinations.
            const char = coloredChars[i];
            
            // Calculate background color based on position and step
            const totalRatio = ((i + step * 0.5) % coloredChars.length) / (coloredChars.length - 1);
            const colorStopIndex = totalRatio * (parsedBgColors.length - 1);
            const startIndex = Math.floor(colorStopIndex);
            const endIndex = Math.min(startIndex + 1, parsedBgColors.length - 1);
            const segmentRatio = colorStopIndex - startIndex;

            const startColor = parsedBgColors[startIndex];
            const endColor = parsedBgColors[endIndex];
            
            const r = Math.round(startColor.R * (1 - segmentRatio) + endColor.R * segmentRatio);
            const g = Math.round(startColor.G * (1 - segmentRatio) + endColor.G * segmentRatio);
            const b = Math.round(startColor.B * (1 - segmentRatio) + endColor.B * segmentRatio);

            finalOutput += `\x1b[48;2;${r};${g};${b}m${char}`;
        }
        
        buffer += finalOutput;
        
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

export default { combinedWave };
