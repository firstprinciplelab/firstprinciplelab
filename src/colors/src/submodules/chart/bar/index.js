
'use strict';
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a vertical bar chart as a string.
 * @param {number[]} data - An array of numerical data points.
 * @param {object} [options={}] - Configuration options for the chart.
 * @param {number} [options.height=10] - The maximum height of the chart in characters.
 * @param {string[]} [options.labels=[]] - An array of labels for each bar.
 * @param {string|object} [options.color='cyan'] - The color of the bars.
 * @param {string|object} [options.labelColor='white'] - The color of the labels.
 * @returns {string} The complete bar chart as a multi-line string.
 */
function barChart(data = [], options = {}) {
    const {
        height = 10,
        labels = [],
        color = 'cyan',
        labelColor = 'white',
    } = options;

    if (!data.length) return '';

    const maxValue = Math.max(...data, 0);
    const barWidth = 3; // Width of each individual bar
    let output = [];

    // Build the chart from top to bottom
    for (let h = height; h > 0; h--) {
        let line = '';
        for (const value of data) {
            const barHeight = Math.round((value / maxValue) * height);
            if (barHeight >= h) {
                line += rawnode[color](' '.repeat(barWidth)) + ' '; // Draw part of the bar
            } else {
                line += ' '.repeat(barWidth + 1); // Draw empty space
            }
        }
        output.push(line);
    }

    // Add the horizontal axis
    const axisLength = data.length * (barWidth + 1);
    output.push(rawnode.gray('─'.repeat(axisLength)));

    // Add labels
    let labelLine = '';
    for (let i = 0; i < data.length; i++) {
        const label = labels[i] || String(i);
        // Center the label under the bar area
        const padding = Math.max(0, barWidth - label.length);
        const leftPad = Math.floor(padding / 2);
        const rightPad = Math.ceil(padding / 2);
        labelLine += ' '.repeat(leftPad) + rawnode[labelColor](label) + ' '.repeat(rightPad) + ' ';
    }
    output.push(labelLine);

    return output.join('\n');
}

export default { barChart };
