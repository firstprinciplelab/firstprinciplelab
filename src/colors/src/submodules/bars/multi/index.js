
'use strict';
import rawnode from "../../color-functions/index.js";
import { horizontalGradient } from "../../gradients/horizontal/index.js";

// moved import for rawnode// moved import for { horizontalGradient }

// A "headless" version of our single progress bar that returns its string instead of printing
class HeadlessProgressBar {
    constructor(total, options) {
        this.total = total;
        this.current = 0;
        this.config = { width: 40, prefix: 'Progress', barCompleteChar: '█', barIncompleteChar: '░', barColors: ['#4361ee', '#3f9bb7ff'], ...options };
    }
    update(value) { this.current = Math.max(0, Math.min(this.total, value)); }
    renderToString() {
        const percent = Math.min(this.current / this.total, 1);
        const filledCount = Math.round(percent * this.config.width);
        const filledPart = horizontalGradient(this.config.barCompleteChar.repeat(filledCount), this.config.barColors[0], this.config.barColors[1] || this.config.barColors[0]);
        const incompletePart = rawnode.gray(this.config.barIncompleteChar.repeat(this.config.width - filledCount));
        const bar = `${filledPart}${incompletePart}`;
        const percentageText = rawnode.bold(`${Math.floor(percent * 100)}%`.padStart(4));
        return `\x1b[K${this.config.prefix} [${bar}] ${percentageText}`;
    }
}

class MultiProgressBar {
    constructor() {
        this.bars = new Map();
        this.animationIntervalId = null;
        this.lineOffset = 0;
    }

    _render() {
        let buffer = '';
        // Move cursor up to the start of the drawing area
        if (this.lineOffset > 0) {
            buffer += `\x1b[${this.lineOffset}A`;
        }
        
        this.bars.forEach(bar => {
            buffer += bar.renderToString() + '\n';
        });

        process.stdout.write(buffer);
        this.lineOffset = this.bars.size;
    }

    /**
     * Adds a new progress bar to the manager.
     * @param {string} name - A unique name/key for the bar.
     * @param {number} total - The total value for this bar.
     * @param {object} [options] - Styling options for this specific bar.
     */
    add(name, total, options = {}) {
        this.bars.set(name, new HeadlessProgressBar(total, options));
    }

    /**
     * Updates a specific progress bar.
     * @param {string} name - The name of the bar to update.
     * @param {number} value - The new value for the bar.
     */
    update(name, value) {
        const bar = this.bars.get(name);
        if (bar) {
            bar.update(value);
        }
    }

    start() {
        if (this.animationIntervalId) return;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        this.animationIntervalId = setInterval(() => this._render(), 100);
    }

    stop() {
        clearInterval(this.animationIntervalId);
        this._render(); // <<< --- THIS IS THE FIX ---
        process.stdout.write('\x1B[?25h'); // Show cursor
    }
}

const multiProgressBar = () => new MultiProgressBar();
export default { multiProgressBar, MultiProgressBar };
