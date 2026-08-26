
'use strict';
import rawnode from "../../color-functions/index.js";
import { horizontalGradient } from "../../gradients/horizontal/index.js";

// moved import for rawnode// moved import for { horizontalGradient }

class ProgressBar {
    /**
     * Creates an elegant, configurable progress bar.
     * @param {number} total - The total value representing 100%.
     * @param {object} [options={}] - Configuration options.
     */
    constructor(total = 100, options = {}) {
        this.total = total;
        this.current = 0;
        this.config = {
            width: 40,
            prefix: 'Progress',
            barCompleteChar: '█',
            barIncompleteChar: '░',
            barColors: ['#4361ee', '#4cc9f0'], // Gradient from blue to cyan
            ...options,
        };
        this.render();
    }

    render() {
        const percent = Math.min(this.current / this.total, 1);
        const filledCount = Math.round(percent * this.config.width);
        
        const filledPart = horizontalGradient(
            this.config.barCompleteChar.repeat(filledCount),
            this.config.barColors[0],
            this.config.barColors[1] || this.config.barColors[0]
        );
        
        const incompletePart = rawnode.gray(
            this.config.barIncompleteChar.repeat(this.config.width - filledCount)
        );

        const bar = `${filledPart}${incompletePart}`;
        const percentageText = rawnode.bold(`${Math.floor(percent * 100)}%`);

        // Use \x1b[K to clear the rest of the line, preventing artifacts
        process.stdout.write(`\r\x1b[K${this.config.prefix} [${bar}] ${percentageText}`);
    }

    /**
     * Increments the progress bar's value.
     * @param {number} [amount=1] - The amount to increment by.
     */
    increment(amount = 1) {
        this.current = Math.min(this.total, this.current + amount);
        this.render();
    }
    
    /**
     * Sets the progress bar to a specific value.
     * @param {number} value - The value to set the progress to.
     */
    update(value) {
        this.current = Math.max(0, Math.min(this.total, value));
        this.render();
    }

    /**
     * Marks the progress as complete and moves to the next line.
     * @param {string} [message] - An optional message to display upon completion.
     */
    complete(message = '') {
        this.update(this.total);
        process.stdout.write(` ${message}\n`);
    }
}

// Factory function for a simpler API
const progressBar = (total, options) => new ProgressBar(total, options);

export default { progressBar, ProgressBar };
