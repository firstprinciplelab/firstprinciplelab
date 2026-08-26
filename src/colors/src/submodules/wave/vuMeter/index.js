
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { multicolorGradient }// moved import for rawnode

/**
 * Creates a VU Meter / Progress Bar from a string of text.
 * @param {string} text - The text to use as the meter.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.line=5] - The console line to draw on.
 * @param {string[]} [options.colors=['#00FF00', '#FFFF00', '#FF0000']] - Gradient for the filled portion.
 * @param {string} [options.emptyColor='gray'] - Color for the unfilled portion.
 * @returns {object} A controller object with update() and stop() methods.
 */
function vuMeterWave(text = "", options = {}) {
    const { line = 5, colors = ['#00FF00', '#FFFF00', '#FF0000'], emptyColor = 'gray' } = options;

    let isStopped = false;

    /**
     * Renders the meter with a new value.
     * @param {number} value - The current value (0 to 100).
     */
    const update = (value) => {
        if (isStopped) return;
        const fillValue = Math.max(0, Math.min(100, value)); // Clamp value
        const fillCount = Math.round((text.length * fillValue) / 100);

        const filledPart = text.slice(0, fillCount);
        const emptyPart = text.slice(fillCount);

        const coloredFilledPart = multicolorGradient(filledPart, colors);
        const coloredEmptyPart = rawnode[emptyColor](emptyPart);

        process.stdout.write(`\x1b[${line};0H\x1b[K${coloredFilledPart}${coloredEmptyPart}`);
    };

    const stop = () => {
        isStopped = true;
        process.stdout.write(`\x1b[${line};0H\x1b[K\x1B[?25h`); // Clear line and show cursor
    };

    // Initial setup
    process.stdout.write('\x1B[?25l'); // Hide cursor
        
    const controller = { update, stop };
    registerLegacyController(controller);
    return controller;
}

export default { vuMeterWave };
