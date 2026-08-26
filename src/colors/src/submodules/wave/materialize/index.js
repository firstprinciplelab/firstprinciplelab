
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a "materialize" effect where text assembles from random characters.
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.speed=30] - Speed of character reveals in ms.
 * @param {number} [options.line=5] - The console line to draw on.
 * @param {string} [options.color='cyan'] - The final color of the text.
 * @param {string} [options.dustColor='gray'] - The color of the "dust" characters.
 * @returns {object} A controller object with start() and stop() methods.
 */
function materializeWave(initialText = "Materialize!", options = {}) {
    const { speed = 30, line = 5, color = 'cyan', dustColor = 'gray' } = options;
    const DUST_CHARS = ['░', '▒', '▓', '.', '*', ':', '^'];

    let animationIntervalId = null;
    let currentText = initialText;
    let revealedIndices = new Set();
    let characterOrder = [];

    const initialize = (text) => {
        currentText = text;
        revealedIndices.clear();
        characterOrder = Array.from({ length: text.length }, (_, i) => i).sort(() => Math.random() - 0.5);
    };

    const render = () => {
        let buffer = `\x1b[${line};0H\x1b[K`;
        let result = '';

        for (let i = 0; i < currentText.length; i++) {
            if (revealedIndices.has(i)) {
                result += rawnode[color](currentText[i]);
            } else {
                const randomDust = DUST_CHARS[Math.floor(Math.random() * DUST_CHARS.length)];
                result += rawnode[dustColor](randomDust);
            }
        }
        
        buffer += result;
        process.stdout.write(buffer);

        // Reveal the next character
        if (characterOrder.length > 0) {
            revealedIndices.add(characterOrder.pop());
        } else {
            // Animation finished, stop the interval
            stop(false); // Stop without clearing the line
        }
    };

    const start = () => {
        if (animationIntervalId) return;
        initialize(currentText);
        process.stdout.write('\x1B[?25l');
        animationIntervalId = setInterval(render, speed);
    };

    const stop = (clearLine = true) => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        if (clearLine) {
            process.stdout.write(`\x1b[${line};0H\x1b[K`);
        }
        process.stdout.write('\x1B[?25h');
    };
    
        const controller = { start, stop };
    registerLegacyController(controller);
    return controller;
}

export default { materializeWave };
