
'use strict';
import { registerLegacyController } from "../../terminal/legacy.js";
import rawnode from "../color-functions/index.js";

// moved import for rawnode // Use the core styling functions

class Spinner {
    /**
     * Creates a controllable, flicker-free terminal spinner.
     * @param {object} [options={}] - Configuration options.
     * @param {string[]} [options.frames] - An array of strings for the animation frames.
     * @param {number} [options.speed=80] - The animation speed in milliseconds.
     * @param {string} [options.text=''] - Text to display next to the spinner.
     * @param {string|object} [options.style='cyan'] - The style/color to apply to the spinner and text.
     * @param {number} [options.line=process.stdout.rows] - The console line to render on.
     */
    constructor(options = {}) {
        this.config = {
            frames: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'], // A smooth, modern default
            speed: 80,
            text: '',
            style: 'cyan',
            line: process.stdout.rows,
            ...options,
        };
        this.frameIndex = 0;
        this.intervalId = null;

        registerLegacyController(this, 'stop', [null, true]);
    }

    _render() {
        const frame = this.config.frames[this.frameIndex];
        const fullText = `${frame} ${this.config.text}`;
        
        const styledText = rawnode[this.config.style](fullText);

        // Position cursor, clear the line, and write the text
        const buffer = `\x1b[${this.config.line};0H\x1b[K${styledText}`;
        process.stdout.write(buffer);

        this.frameIndex = (this.frameIndex + 1) % this.config.frames.length;
    }

    /**
     * Starts the spinner animation.
     */
    start() {
        if (this.intervalId) return;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        this.intervalId = setInterval(() => this._render(), this.config.speed);
    }

    /**
     * Stops the spinner animation.
     * @param {string} [completionText] - Optional text to display upon stopping.
     * @param {boolean} [isExit=false] - A flag to indicate if the process is exiting.
     */
    stop(completionText = '', isExit = false) {
        if (!this.intervalId) return;
        clearInterval(this.intervalId);
        this.intervalId = null;
        
        const buffer = `\x1b[${this.config.line};0H\x1b[K${completionText}`;
        process.stdout.write(buffer);

        process.stdout.write('\x1B[?25h'); // Show cursor
        if (isExit && process.exitCode == null) process.exitCode = 130;
    }

    /**
     * Updates the text displayed next to the spinner.
     * @param {string} newText - The new text to display.
     */
    updateText(newText) {
        this.config.text = newText;
    }
}

const spinner = (options) => new Spinner(options);

export default { spinner, Spinner };
