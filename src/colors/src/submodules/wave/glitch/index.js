
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a "glitch" animation effect on text.
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.speed=90] - Animation speed in ms.
 * @param {number} [options.line=5] - The console line to draw on.
 * @param {number} [options.intensity=0.1] - Glitch intensity (0.0 to 1.0).
 * @returns {object} A controller object with start(), stop(), and updateText() methods.
 */
function glitchWave(initialText = "Glitched Text!", options = {}) {
    const { speed = 90, line = 5, intensity = 0.1 } = options;
    const GLITCH_CHARS = ['█', '▓', '▒', '░', '▄', '▀', '$', '%', '#', '&', '*'];

    let animationIntervalId = null;
    let currentText = initialText;

    const render = () => {
        let buffer = `\x1b[${line};0H\x1b[K`; // Position and clear line
        let glitchText = '';

        for (let i = 0; i < currentText.length; i++) {
            if (Math.random() < intensity) {
                // Character substitution
                const randomChar = GLITCH_CHARS[Math.floor(Math.random() * GLITCH_CHARS.length)];
                glitchText += rawnode.red(randomChar);
            } else {
                glitchText += currentText[i];
            }
        }

        // Apply a full-line random horizontal shift
        if (Math.random() < intensity * 0.5) {
            const shift = Math.floor(Math.random() * 5) - 2;
            buffer += `\x1b[${shift > 0 ? `${shift}C` : `${-shift}D`}`;
        }
        
        // Randomly insert a glitch block
        if (Math.random() < intensity) {
            const pos = Math.floor(Math.random() * glitchText.length);
            const block = rawnode.bgRed(' ');
            glitchText = glitchText.slice(0, pos) + block + glitchText.slice(pos);
        }

        buffer += rawnode.cyan(glitchText);
        process.stdout.write(buffer);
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

export default { glitchWave };
