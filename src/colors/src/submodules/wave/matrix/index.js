
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { multicolorGradient }

/**
 * Creates a matrix of animating sine wave text lines in the terminal.
 *
 * @param {string[]} initialStrings - An array of strings to be animated.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @param {number} [options.startY=1] - The console line to start drawing the matrix on.
 * @returns {object} A controller object with start(), stop(), and updateLine() methods.
 */
function waveMatrix(initialStrings = [], options = {}) {
    const { speed = 100, startY = 1 } = options;

    let animationIntervalId = null;
    let step = 0;
    let matrixState = [];

    // Pre-calculates properties for each line
    const initializeMatrix = (strings) => {
        matrixState = strings.map((text, index) => ({
            text,
            amplitude: 2 + index, // Each wave has a different amplitude
            frequency: 0.2 + index * 0.1, // Each wave has a different frequency
            colors: ['#8338ec', '#3a86ff', '#ff006e', '#fb5607', '#ffbe0b'].sort(() => 0.5 - Math.random()),
        }));
    };

    /**
     * Renders a single frame of the animation.
     * This function builds the entire screen output in a buffer before writing once to prevent flicker.
     */
    const render = () => {
        let buffer = '';

        matrixState.forEach((line, index) => {
            // Move cursor to the absolute start of the line and clear it
            buffer += `\x1b[${startY + index};0H\x1b[K`;

            let waveText = '';
            for (let i = 0; i < line.text.length; i++) {
                const char = line.text[i];
                const yOffset = Math.round(line.amplitude * Math.sin(line.frequency * (i + step)));

                // Save cursor, move vertically, print char, restore cursor
                waveText += `\x1b[s\x1b[${Math.abs(yOffset)}${yOffset > 0 ? 'A' : 'B'}${char}\x1b[u`;
            }
            
            // Apply a moving gradient to the wave
            const dynamicColors = [...line.colors.slice(step % line.colors.length), ...line.colors.slice(0, step % line.colors.length)];
            buffer += multicolorGradient(waveText, dynamicColors);
        });

        process.stdout.write(buffer);
        step++;
    };

    const start = () => {
        if (animationIntervalId) return;
        initializeMatrix(initialStrings);
        console.clear();
        process.stdout.write('\x1B[?25l'); // Hide cursor
        animationIntervalId = setInterval(render, speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        // Clear screen, move to home, and show cursor
        process.stdout.write('\x1B[2J\x1B[0;0H\x1B[?25h');
    };

    /**
     * Updates the text of a specific line in the matrix while the animation is running.
     * @param {number} lineIndex - The index of the line to update.
     * @param {string} newText - The new text for the line.
     */
    const updateLine = (lineIndex, newText) => {
        if (matrixState[lineIndex]) {
            matrixState[lineIndex].text = newText;
        }
    };

        const controller = { start, stop, updateLine };
    registerLegacyController(controller);
    return controller;
}

export default { waveMatrix };
