
'use strict';
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

class HealthBar {
    constructor(total = 100, options = {}) {
        this.total = total;
        this.current = total;
        this.config = {
            width: 40,
            prefix: 'HP',
            barChar: '█',
            colors: ['#d00000', '#ffba08', '#3f88c5'], // Red -> Yellow -> Blue (can be customized)
            ...options,
        };
        this.render();
    }

    render() {
        const percent = Math.min(this.current / this.total, 1);
        const filledCount = Math.round(percent * this.config.width);
        
        // Use the color engine's scale function to find the color for the current percentage
        const colorStops = this.config.colors;
        const barColor = rawnode.scale(colorStops)(percent);
        const hexColor = rawnode.stringify(barColor, 'hex');

        const filledPart = rawnode[hexColor](this.config.barChar.repeat(filledCount));
        const incompletePart = rawnode.darkGray(this.config.barChar.repeat(this.config.width - filledCount));

        const bar = `${filledPart}${incompletePart}`;
        const valueText = rawnode.bold(`${this.current}/${this.total}`.padStart(7));

        process.stdout.write(`\r\x1b[K${this.config.prefix} [${bar}] ${valueText}`);
    }
    
    update(value) {
        this.current = Math.max(0, Math.min(this.total, value));
        this.render();
    }
    
    decrement(amount = 1) { this.update(this.current - amount); }
    increment(amount = 1) { this.update(this.current + amount); }

    stop() { process.stdout.write('\n'); }
}

const healthBar = (total, options) => new HealthBar(total, options);
export default { healthBar, HealthBar };
