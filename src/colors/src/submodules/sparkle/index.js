
'use strict';
import { registerLegacyController } from "../../terminal/legacy.js";
import rawnode from "../color-functions/index.js";

// moved import for rawnode

class Sparkler {
    /**
     * Creates a controllable, twinkling text animation.
     * @param {string} initialText - The text to animate.
     * @param {object} [options={}] - Configuration options.
     * @param {number} [options.speed=100] - The animation speed in milliseconds.
     * @param {string[]} [options.colors] - An array of colors for the sparkles.
     * @param {number} [options.density=0.15] - The percentage of characters that should sparkle per frame (0.0 to 1.0).
     * @param {string|object} [options.baseStyle='dim.gray'] - The style for non-sparkling characters.
     * @param {number} [options.line=process.stdout.rows] - The console line to render on.
     */
    constructor(initialText = "Sparkling Text!", options = {}) {
        this.text = initialText;
        this.config = {
            speed: 100,
            colors: ['#ffd700', '#ffc0cb', '#00ffff', '#ff7f50'], // Gold, Pink, Cyan, Coral
            density: 0.15,
            baseStyle: 'dim.gray',
            line: process.stdout.rows,
            ...options,
        };
        this.intervalId = null;

        // Pre-parse colors for performance. This avoids parsing the same strings on every frame.
        this.parsedColors = this.config.colors.map(c => rawnode.parse(c));
        
        registerLegacyController(this, 'stop', [true]);
    }

    _render() {
        let sparklingText = '';

        for (const char of this.text) {
            if (char === ' ') {
                sparklingText += ' '; // Preserve spaces
                continue;
            }
            // Decide if this character should sparkle on this frame
            if (Math.random() < this.config.density) {
                // Pick a random sparkle color
                const randomColor = this.parsedColors[Math.floor(Math.random() * this.parsedColors.length)];
                sparklingText += rawnode.fg(randomColor).bold(char);
            } else {
                // Apply the base style to non-sparkling characters
                sparklingText += rawnode[this.config.baseStyle](char);
            }
        }

        // Position cursor, clear the line, and write the text
        const buffer = `\x1b[${this.config.line};0H\x1b[K${sparklingText}`;
        process.stdout.write(buffer);
    }

    /**
     * Starts the sparkle animation.
     */
    start() {
        if (this.intervalId) return;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        this.intervalId = setInterval(() => this._render(), this.config.speed);
    }

    /**
     * Stops the animation and cleans up the console line.
     * @param {boolean} [isExit=false] - A flag to indicate if the process is exiting.
     */
    stop(isExit = false) {
        if (!this.intervalId) return;
        clearInterval(this.intervalId);
        this.intervalId = null;
        process.stdout.write(`\x1b[${this.config.line};0H\x1b[K`); // Clear the line
        process.stdout.write('\x1B[?25h'); // Show cursor
        if (isExit && process.exitCode == null) process.exitCode = 130;
    }

    /**
     * Updates the text being animated.
     * @param {string} newText - The new text to display.
     */
    updateText(newText) {
        this.text = newText;
    }
}

const sparkle = (text, options) => new Sparkler(text, options);

export default { sparkle, Sparkler };
