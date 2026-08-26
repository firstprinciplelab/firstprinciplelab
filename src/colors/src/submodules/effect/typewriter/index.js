
'use strict';
import rawnode from "../../color-functions/index.js";


// src/submodules/effect/typewriter/index.js
// moved import for rawnode

class Typewriter {
    /**
     * Creates a controllable typewriter effect.
     * @param {string} text - The text to be typed out.
     * @param {object} [options={}] - Configuration options.
     * @param {number} [options.speed=100] - The typing speed in milliseconds per character.
     * @param {string} [options.cursor='█'] - The character to use for the cursor.
     * @param {string|object} [options.color='white'] - The color of the typed text.
     */
    constructor(text = "Typewriter Effect", options = {}) {
        this.text = text;
        this.config = {
            speed: 100,
            cursor: '█',
            color: 'white',
            ...options,
        };
        this.index = 0;
        this.intervalId = null;
        this.isDone = false;
        this.resolve = null;
    }

    _render() {
        const typedPart = this.text.slice(0, this.index);
        const cursor = this.isDone ? '' : rawnode.inverse(this.config.cursor);
        
        // Use \r and \x1b[K to clear the line and rewrite, preventing artifacts
        process.stdout.write(`\r\x1b[K${rawnode[this.config.color](typedPart)}${cursor}`);
    }

    _tick() {
        if (this.index < this.text.length) {
            this.index++;
            this._render();
        } else {
            this.isDone = true;
            this._render(); // Final render without cursor
            this.stop();
            if (this.resolve) this.resolve();
        }
    }

    /**
     * Starts the typewriter animation.
     * @returns {Promise<void>} A promise that resolves when the typing is complete.
     */
    start() {
        return new Promise(resolve => {
            if (this.intervalId) return;
            this.resolve = resolve;
            process.stdout.write('\x1B[?25l'); // Hide terminal's native cursor
            this.intervalId = setInterval(() => this._tick(), this.config.speed);
        });
    }

    /**
     * Stops the typewriter animation.
     */
    stop() {
        if (!this.intervalId) return;
        clearInterval(this.intervalId);
        this.intervalId = null;
        process.stdout.write('\x1B[?25h\n'); // Show cursor and move to new line
    }
}

const typewriterEffect = (text, options) => new Typewriter(text, options);

export default { typewriterEffect, Typewriter };
