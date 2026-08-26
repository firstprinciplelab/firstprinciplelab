
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { multicolorGradient }

/**
 * Creates a terminal animation of waving text with a moving multicolor gradient.
 *
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @param {number} [options.amplitude=1] - The height of the wave.
 * @param {number} [options.frequency=0.2] - The frequency of the wave.
 * @param {string[]} [options.colors=['#ff0000', '#00ff00', '#0000ff']] - An array of colors for the gradient.
 * @param {number} [options.line=5] - The console line to draw the animation on.
 * @returns {object} A controller object with start(), stop(), and updateText() methods.
 */
function colorWave(initialText = "Colorful Wave!", options = {}) {
    const {
        speed = 100,
        amplitude = 1,
        frequency = 0.2,
        colors = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#073b4c'],
        line = 5,
    } = options;

    let animationIntervalId = null;
    let step = 0;
    let currentText = initialText;

    const render = () => {
        let buffer = '';
        // Move cursor to the start of the line and clear it completely
        buffer += `\x1b[${line};0H\x1b[K`;

        // 1. Generate the text characters with vertical sine wave movement
        let waveChars = '';
        for (let i = 0; i < currentText.length; i++) {
            const char = currentText[i];
            const yOffset = Math.round(amplitude * Math.sin(frequency * (i + step)));

            // Save cursor, move vertically, print plain char, restore cursor
            waveChars += `\x1b[s\x1b[${Math.abs(yOffset)}${yOffset > 0 ? 'A' : 'B'}${char}\x1b[u`;
        }

        // 2. Apply a moving multicolor gradient to the ENTIRE wavy string
        // We shift the color array based on the step to make the gradient "move"
        const dynamicColors = [...colors.slice(step % colors.length), ...colors.slice(0, step % colors.length)];
        buffer += multicolorGradient(waveChars, dynamicColors);
        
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

export default { colorWave };
