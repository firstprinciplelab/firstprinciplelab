const Transformer = require("../transform");

class ProgressBar extends Transformer {
    constructor(...args) {
        super({ objectMode: true, encoding: "utf-8", autoDestroy: true });
        // Assign additional options to the Transformer class
        args.forEach((option) => {
            if (Object.keys(option).length > 0) {
                Object.keys(option).forEach((key) => {
                    if (!this[key] && Object.prototype.toString.call(option) === "[object Object]") this[key] = option[key];
                });
            }
        });

        if (!this.total) this.total = 100; // Default total value
        if (!this.width) this.width = 30; // Default width
        if (!this.gradient || typeof this.gradient !== "object") {
            this.gradient = { start: { R: 0, G: 255, B: 0 }, end: { R: 255, G: 0, B: 0 } }; // Default gradient
        }
        if (!this.fillChar || typeof this.fillChar !== "string") this.fillChar = "█"; // Default fill character
        if (!this.emptyChar || typeof this.emptyChar !== "string") this.emptyChar = " "; // Default empty character
        if (!this.showPercentage) this.showPercentage = true; // Default to show percentage
        if (!this.indeterminate) this.indeterminate = false; // Default indeterminate to false
        if (!this.label || typeof this.label !== "string") this.label = ""; // Default label to an empty string
        if (!this.interval) this.interval = null; // Default interval to null
        if (!this.useColors) this.useColors = process.env.USE_COLORS !== "false"; // Default to using colors based on environment variable
        this.thisOnEvents();
        this.setMaxListeners(Infinity);
    }

    thisOnEvents() {
        this.on("data", (chunk) => {
            this.render(chunk);
        });
        this.on("end", () => {
            clearInterval(this.interval);
        });
        this.on("error", (err) => {
            console.error("Error in ProgressBar Transformer:", err);
        });
        this.on("finish", () => {
            // console.log("ProgressBar Transformer finished rendering");
        });
        this.on("readable", () => {
            // console.log("ProgressBar Transformer is readable");
        });
        this.on("unpipe", () => {
            // console.log("ProgressBar Transformer is unpiped");
        });
        this.on("pipe", () => {
            // console.log("ProgressBar Transformer is piped");
        });
        this.on("close", () => {
            // console.log("ProgressBar Transformer is piped");
        });
        this.on("drain", () => {
            // console.log("ProgressBar Transformer is piped");
        });
    }

    applyDefaults(R, G, B) {
        return {
            R: R !== undefined ? R : defaultRGBConfig.R,
            G: G !== undefined ? G : defaultRGBConfig.G,
            B: B !== undefined ? B : defaultRGBConfig.B,
        };
    }

    rgb(R, G, B) {
        return function (string) {
            const { R: r, G: g, B: b } = this.applyDefaults(R, G, B);
            return this.useColors ? `\x1b[38;2;${r};${g};${b}m${string}\x1b[0m` : string;
        };
    }

    horizontalGradient(startColor, endColor, text = "") {
        // console.log("Running horizontal gradient"); // Check function execution
        if (!text.length) return text;

        const { length } = text;
        const gradientText = Array.from(text).map((char, i) => {
            const ratio = i / (length - 1);
            const r = Math.round(startColor.R * (1 - ratio) + endColor.R * ratio);
            const g = Math.round(startColor.G * (1 - ratio) + endColor.G * ratio);
            const b = Math.round(startColor.B * (1 - ratio) + endColor.B * ratio);
            return `\x1b[38;2;${r};${g};${b}m${char}\x1b[0m`;
        });

        // console.log("Gradient Text Array (Horizontal):", gradientText); // Debug output
        return gradientText.join("");
    }

    render(progress) {
        const percent = Math.min(Math.max(progress / this.total, 0), 1);
        const filledWidth = Math.round(this.width * percent);
        const emptyWidth = this.width - filledWidth;

        // Gradient Fill
        const filledBar = this.gradient ? this.horizontalGradient(this.fillChar.repeat(filledWidth), this.gradient.start, this.gradient.end) : this.fillChar.repeat(filledWidth);

        const emptyBar = this.emptyChar.repeat(emptyWidth);

        // Progress Label and Percentage
        const percentText = this.showPercentage ? ` ${Math.round(percent * 100)}%` : "";
        const labelText = this.label ? ` ${this.label}` : "";

        process.stdout.write(`\r[${filledBar}${emptyBar}]${percentText}${labelText}`);
    }

    startIndeterminate(speed = 100) {
        if (this.indeterminate) {
            let pos = 0;
            this.interval = setInterval(() => {
                process.stdout.write("\r");
                const emptyLeft = this.emptyChar.repeat(pos);
                const movingChar = this.rgb(255, 255, 255)(this.fillChar);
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
        process.stdout.write("\n"); // move to the next line after finishing
        this.stopIndeterminate();
    }
}
module.exports = ProgressBar;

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
