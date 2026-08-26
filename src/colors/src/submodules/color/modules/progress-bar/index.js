
import { createRequire as __createRequire } from 'node:module';
const require = __createRequire(import.meta.url);

import tmp_couleurs from "../../index.js";

const couleurs = tmp_couleurs(); // assuming you've set up `couleurs` with gradient support

class ProgressBar extends require('stream').Transform {
    constructor(options = {}) {
        super({ objectMode: true, encoding: "utf-8", autoDestroy: true });
        this.total = options.total || 100;
        this.width = options.width || 30;
        this.gradient = options.gradient || { start: { R: 0, G: 255, B: 0 }, end: { R: 255, G: 0, B: 0 } };
        this.fillChar = options.fillChar || '█';
        this.emptyChar = options.emptyChar || ' ';
        this.showPercentage = options.showPercentage !== undefined ? options.showPercentage : true;
        this.indeterminate = options.indeterminate || false;
        this.label = options.label || '';
        this.interval = null;
        this.setMaxListeners(Infinity);
    }

    render(progress) {
        const percent = Math.min(Math.max(progress / this.total, 0), 1);
        const filledWidth = Math.round(this.width * percent);
        const emptyWidth = this.width - filledWidth;

        // Gradient Fill
        const filledBar = this.gradient
            ? couleurs.horizontalGradient(this.fillChar.repeat(filledWidth), this.gradient.start, this.gradient.end)
            : this.fillChar.repeat(filledWidth);

        const emptyBar = this.emptyChar.repeat(emptyWidth);

        // Progress Label and Percentage
        const percentText = this.showPercentage ? ` ${Math.round(percent * 100)}%` : '';
        const labelText = this.label ? ` ${this.label}` : '';
        
        process.stdout.write(`\r[${filledBar}${emptyBar}]${percentText}${labelText}`);
    }

    startIndeterminate(speed = 100) {
        if (this.indeterminate) {
            let pos = 0;
            this.interval = setInterval(() => {
                process.stdout.write('\r');
                const emptyLeft = this.emptyChar.repeat(pos);
                const movingChar = couleurs.rgb(255, 255, 255)(this.fillChar);
                const emptyRight = this.emptyChar.repeat(this.width - pos - 1);
                process.stdout.write(`[${emptyLeft}${movingChar}${emptyRight}]`);
                pos = (pos + 1) % this.width;
            }, speed);
        }
    }

    stopIndeterminate() {
        if (this.indeterminate && this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
    }

    finish() {
        this.render(this.total); // render the full bar
        process.stdout.write('\n'); // move to the next line after finishing
        this.stopIndeterminate();
    }
}

export default ProgressBar;

// Example usage:

// // Regular Progress Bar with Gradient Fill and Label
// const progressBar = new ProgressBar({
//     total: 100,
//     width: 50,
//     gradient: { start: { R: 0, G: 128, B: 255 }, end: { R: 255, G: 128, B: 0 } },
//     fillChar: '=',
//     showPercentage: true,
//     label: 'Loading',
// });

// // Simulate progress
// let currentProgress = 0;
// const interval = setInterval(() => {
//     currentProgress += 5;
//     progressBar.render(currentProgress);
//     if (currentProgress >= progressBar.total) {
//         clearInterval(interval);
//         progressBar.finish();
//     }
// }, 200);

// // Indeterminate Progress Bar Example
// const indeterminateBar = new ProgressBar({
//     width: 30,
//     fillChar: '░',
//     emptyChar: ' ',
//     indeterminate: true,
// });
// indeterminateBar.startIndeterminate(100); // Start moving bar

// // Stop the indeterminate bar after 5 seconds
// setTimeout(() => {
//     indeterminateBar.stopIndeterminate();
//     console.log('\nProcess Completed.');
// }, 5000);
