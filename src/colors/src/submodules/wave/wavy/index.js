
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

class Wavy {
    /**
     * Creates a controllable, flicker-free sine wave text animation.
     * @param {string} initialText - The text to animate.
     * @param {object} [options={}] - Configuration options.
     * @param {number} [options.speed=100] - The animation speed in milliseconds.
     * @param {number} [options.amplitude=1] - The height of the wave.
     * @param {number} [options.frequency=0.2] - The frequency/width of the wave.
     * @param {string|object} [options.style='cyan'] - The style/color to apply to the text.
     * @param {number} [options.line=process.stdout.rows] - The console line to render on.
     */
    constructor(initialText = "Wavy Text!", options = {}) {
        this.text = initialText;
        this.config = {
            speed: 100,
            amplitude: 1,
            frequency: 0.2,
            style: 'cyan',
            line: process.stdout.rows,
            ...options,
        };
        this.step = 0;
        this.intervalId = null;

        registerLegacyController(this, 'stop', [null, true]);
    }

    _render() {
        let waveText = '';
        // This more robust method ensures horizontal position is perfectly maintained
        for (let i = 0; i < this.text.length; i++) {
            const char = this.text[i];
            const offset = Math.round(this.config.amplitude * Math.sin(this.config.frequency * (i + this.step)));
            
            // Save cursor, move vertically, print character, then restore cursor position
            waveText += `\x1b[s\x1b[${Math.abs(offset)}${offset > 0 ? 'A' : 'B'}${char}\x1b[u`;
        }
        
        const styledText = rawnode[this.config.style](waveText);

        // Position cursor at the start of the line, clear it, and write the new frame
        const buffer = `\x1b[${this.config.line};0H\x1b[K${styledText}`;
        process.stdout.write(buffer);

        this.step++;
    }

    /**
     * Starts the wavy animation.
     */
    start() {
        if (this.intervalId) return;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        this.intervalId = setInterval(() => this._render(), this.config.speed);
    }

    /**
     * Stops the animation and cleans up the console line.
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
     * Updates the text being animated.
     * @param {string} newText - The new text to display.
     */
    updateText(newText) {
        this.text = newText;
    }
}

// Factory function for a simpler API
const wavy = (text, options) => new Wavy(text, options);

export default { wavy, Wavy };
