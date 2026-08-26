
'use strict';
import { progressBar } from "../progress/index.js";

// moved import for { progressBar } // Reuse our awesome progress bar!

function formatTime(ms) {
    const totalSeconds = Math.ceil(ms / 1000);
    const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const seconds = String(totalSeconds % 60).padStart(2, '0');
    return `${minutes}:${seconds}`;
}

/**
 * Creates a self-managing countdown timer bar.
 * @param {number} durationMs - The total duration of the timer in milliseconds.
 * @param {object} [options] - Styling options for the underlying progress bar.
 * @returns {object} A controller with a `stop` method.
 */
function timerBar(durationMs = 30000, options = {}) {
    const startTime = Date.now();
    const bar = progressBar(durationMs, {
        prefix: `Time Left: ${formatTime(durationMs)}`,
        barColors: ['#008000', '#ADFF2F'], // Green to GreenYellow
        ...options,
    });

    const timerInterval = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const remaining = durationMs - elapsed;

        if (remaining <= 0) {
            bar.complete('Time\'s up!');
            clearInterval(timerInterval);
            return;
        }

        bar.update(elapsed);
        bar.config.prefix = `Time Left: ${formatTime(remaining)}`;
    }, 100);

    const stop = () => {
        clearInterval(timerInterval);
        bar.stop();
    };

    return { stop };
}

export default { timerBar };
