
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

class Blinker {
    /**
     * Creates a controllable, multi-style blinking text animation.
     * @param {string} initialText - The text to animate.
     * @param {object} [options={}] - Configuration options.
     * @param {Array<string|object>} [options.sequence] - An array of styles/colors to cycle through.
     * @param {number} [options.speed=500] - The blinking interval in milliseconds.
     * @param {number} [options.line=process.stdout.rows] - The console line to draw on. Defaults to the bottom line.
     */
    constructor(initialText = "Blinking Text!", options = {}) {
        this.text = initialText;
        this.config = {
            sequence: ['red', 'white'],
            speed: 500,
            line: process.stdout.rows,
            ...options,
        };
        this.currentIndex = 0;
        this.animationIntervalId = null;

        registerLegacyController(this, 'stop', [true]);
    }

    _render() {
        // Get the current style from the sequence
        const currentStyle = this.config.sequence[this.currentIndex];
        
        // Use the rawnode object's dynamic properties to apply the style
        // This works for 'red', '#FF5733', 'bold', 'underline', etc.
        const styledText = rawnode[currentStyle](this.text);

        // Position cursor, clear the line, and write the text
        const buffer = `\x1b[${this.config.line};0H\x1b[K${styledText}`;
        process.stdout.write(buffer);

        // Move to the next style in the sequence
        this.currentIndex = (this.currentIndex + 1) % this.config.sequence.length;
    }

    /**
     * Starts the blinking animation.
     */
    start() {
        if (this.animationIntervalId) return;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        this.animationIntervalId = setInterval(() => this._render(), this.config.speed);
    }

    /**
     * Stops the blinking animation and cleans up the console line.
     * @param {boolean} [isExit=false] - A flag to indicate if the process is exiting.
     */
    stop(isExit = false) {
        if (!this.animationIntervalId) return;
        clearInterval(this.animationIntervalId);
        this.animationIntervalId = null;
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

// Factory function for a simpler API
const blinker = (text, options) => new Blinker(text, options);

export default { blinker, Blinker };
