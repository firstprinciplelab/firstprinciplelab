
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { multicolorGradient }

/**
 * Creates a terminal animation that displays text in a sine wave pattern.
 *
 * @param {object} [options={}] - Configuration for the wave animation.
 * @param {number} [options.speed=100] - The animation interval in milliseconds.
 * @param {number} [options.amplitude=1] - The height of the wave.
 * @param {number} [options.frequency=0.2] - The frequency of the wave.
 * @param {string[]} [options.colors=['#ff0000', '#00ff00', '#0000ff']] - Colors for the gradient.
 * @param {number} [options.line=5] - The console line to draw the animation on.
 * @returns {object} An object with start(), stop(), and updateText() methods.
 */
function trendWave(options = {}) {
    const {
        speed = 100,
        amplitude = 1,
        frequency = 0.2,
        colors = ['#f72585', '#7209b7', '#3a0ca3', '#4361ee', '#4cc9f0'], // A vibrant default palette
        line = 5,
    } = options;

    let animationIntervalId = null;
    let currentText = '';
    let step = 0;

    const render = () => {
        if (!currentText) return;

        // Clear the specific line and move the cursor to the start of it
        process.stdout.write(`\x1b[${line};0H\x1b[K`);

        const colorCount = colors.length;
        // Shift the color array based on the step to make the gradient "move"
        const dynamicColors = [...colors.slice(step % colorCount), ...colors.slice(0, step % colorCount)];

        let waveText = '';
        for (let i = 0; i < currentText.length; i++) {
            const char = currentText[i];
            const yOffset = Math.sin(frequency * (i + step));
            const verticalPosition = Math.round(amplitude * yOffset);

            // Move cursor to vertical position, print char, then reset
            // We build the string first for a single write, which reduces flickering.
            // \x1b[s (save), \x1b[...A/B (move), char, \x1b[u (restore)
            waveText += `\x1b[s\x1b[${Math.abs(verticalPosition)}${verticalPosition > 0 ? 'A' : 'B'}${char}\x1b[u`;
        }

        // Apply a moving multicolor gradient to the entire wave string
        const coloredWave = multicolorGradient(waveText, dynamicColors);

        process.stdout.write(coloredWave);
        step++;
    };

    /**
     * Starts the wave animation with the given text.
     * @param {string} initialText - The text to animate.
     */
    const start = (initialText) => {
        if (animationIntervalId) {
            stop(); // Stop any existing animation
        }
        process.stdout.write('\x1B[?25l'); // Hide cursor
        currentText = String(initialText);
        animationIntervalId = setInterval(render, speed);
    };

    /**
     * Stops the wave animation and cleans up the console.
     */
    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        // Move to the line, clear it, and show the cursor again
        process.stdout.write(`\x1b[${line};0H\x1b[K\x1B[?25h`);
    };

    /**
     * Updates the text being animated without restarting the animation.
     * @param {string} newText - The new text to display.
     */
    const updateText = (newText) => {
        currentText = String(newText);
    };

    // Add a cleanup hook for graceful exit (e.g., Ctrl+C)
        const controller = { start, stop, updateText };
    registerLegacyController(controller);
    return controller;
}

/**
 * A mock function to simulate fetching trends without needing an API key.
 * @returns {Promise<string>} A promise that resolves with a sample trend string.
 */
function fetchMockTrends() {
    const mockData = [
        "Node.js Terminal Art",
        "JavaScript Animations",
        "ANSI Escape Codes Rock",
        "Building Cool CLI Tools",
        "SINE WAVES IN THE CONSOLE",
    ];
    return Promise.resolve(mockData[Math.floor(Math.random() * mockData.length)]);
}

export default {
    trendWave,
    fetchMockTrends,
};
