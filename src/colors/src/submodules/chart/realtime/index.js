
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";
import { lineChart } from "../static/index.js";

// moved import for rawnode
// Assuming you have a static lineChart module that returns a chart string// moved import for { lineChart } 

/**
 * Creates a real-time, scrolling line chart in the terminal.
 * @param {object} [options={}] - Configuration options for the chart.
 * @param {number} [options.width=50] - The width of the chart in characters.
 * @param {number} [options.height=10] - The height of the chart in characters.
 * @param {number} [options.window=25] - The number of recent data points to display.
 * @param {string} [options.color='cyan'] - The color of the chart line.
 * @param {number[]} [options.initialData=[]] - Optional starting data for the chart.
 * @returns {object} A controller object with start(), stop(), and addDataPoint() methods.
 */
function realTimeChart(options = {}) {
    const config = {
        width: 50,
        height: 10,
        window: 25,
        color: 'cyan',
        initialData: [],
        ...options,
    };

    let data = [...config.initialData];
    let isRunning = false;
    let lastChartHeight = 0;

    const _render = () => {
        if (!isRunning) return;

        // Get the chart string from the static chart renderer
        const chartString = lineChart(data, config);
        const chartLines = chartString.split('\n');

        // Move cursor to the top-left of the chart area
        process.stdout.write('\x1b[s'); // Save cursor position
        
        // Clear the previous chart area
        for (let i = 0; i < lastChartHeight; i++) {
            process.stdout.write(`\x1b[${i}B\x1b[K`);
        }
        lastChartHeight = chartLines.length;
        process.stdout.write('\x1b[u'); // Restore cursor position

        // Draw the new chart
        process.stdout.write(chartLines.join('\n'));
    };

    const start = () => {
        if (isRunning) return;
        isRunning = true;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        _render(); // Initial render
    };

    const stop = () => {
        isRunning = false;
        process.stdout.write('\x1B[?25h\n'); // Show cursor and add a new line
    };

    /**
     * Adds a new data point to the chart, causing it to update.
     * @param {number} value - The new data point to add.
     */
    const addDataPoint = (value) => {
        if (!isRunning) return;
        data.push(value);
        // Keep the data array within the specified window size
        while (data.length > config.window) {
            data.shift();
        }
        _render();
    };

        const controller = { start, stop, addDataPoint };
    registerLegacyController(controller);
    return controller;
}

export default { realTimeChart,rawnode };
