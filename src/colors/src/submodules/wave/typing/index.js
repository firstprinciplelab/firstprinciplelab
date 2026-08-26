
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a "typing" animation effect.
 * @param {string[]} textSequence - An array of strings to type in sequence.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.line=5] - The console line to draw on.
 * @param {number} [options.typingSpeed=100] - Speed of typing characters in ms.
 * @param {number} [options.deletingSpeed=50] - Speed of deleting characters in ms.
 * @param {number} [options.pauseDuration=1000] - Pause between typing sentences in ms.
 * @returns {object} A controller object with start() and stop() methods.
 */
function typingWave(textSequence = [], options = {}) {
    const { line = 5, typingSpeed = 100, deletingSpeed = 50, pauseDuration = 1000 } = options;

    let timeoutId = null;
    let currentText = '';
    let sequenceIndex = 0;
    let isDeleting = false;

    const render = (text) => {
        const cursor = rawnode.inverse(' '); // Blinking cursor simulation
        process.stdout.write(`\x1b[${line};0H\x1b[K` + rawnode.green(text) + cursor);
    };

    const animate = () => {
        const targetText = textSequence[sequenceIndex];
        
        if (isDeleting) {
            currentText = currentText.slice(0, -1);
            render(currentText);
            if (currentText.length === 0) {
                isDeleting = false;
                sequenceIndex = (sequenceIndex + 1) % textSequence.length;
                timeoutId = setTimeout(animate, typingSpeed);
            } else {
                timeoutId = setTimeout(animate, deletingSpeed);
            }
        } else {
            currentText = targetText.slice(0, currentText.length + 1);
            render(currentText);
            if (currentText === targetText) {
                isDeleting = true;
                timeoutId = setTimeout(animate, pauseDuration);
            } else {
                timeoutId = setTimeout(animate, typingSpeed);
            }
        }
    };

    const start = () => {
        if (timeoutId) return;
        process.stdout.write('\x1B[?25l'); // Hide real cursor
        animate();
    };

    const stop = () => {
        clearTimeout(timeoutId);
        timeoutId = null;
        process.stdout.write(`\x1b[${line};0H\x1b[K\x1B[?25h`);
    };
    
    
    const controller = { start, stop };
    registerLegacyController(controller);
    return controller;
}

export default { typingWave };
