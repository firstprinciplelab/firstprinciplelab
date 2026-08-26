
'use strict';
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a static line chart as a string.
 * @param {number[]} data - An array of numerical data points.
 * @param {object} [options={}] - Configuration options for the chart.
 * @param {number} [options.width=50] - The width of the chart in characters.
 * @param {number} [options.height=10] - The height of the chart in characters.
 * @param {string|object} [options.color='cyan'] - The color of the chart line.
 * @param {string} [options.pointChar='•'] - The character used to mark data points.
 * @param {boolean} [options.showAxes=true] - Whether to draw the Y and X axes.
 * @returns {string} The complete line chart as a multi-line string.
 */
function lineChart(data = [], options = {}) {
    const {
        width = 50,
        height = 10,
        color = 'cyan',
        pointChar = '•',
        showAxes = true,
    } = options;

    if (!data.length) return '';

    const maxValue = Math.max(...data);
    const minValue = Math.min(...data);
    const range = maxValue - minValue || 1;

    // Create a 2D canvas for drawing
    const canvas = Array.from({ length: height + 1 }, () => Array(width).fill(' '));

    // Scale data points to fit the canvas dimensions
    const scaledPoints = data.map((value, index) => ({
        x: Math.round(index / (data.length - 1) * (width - 1)),
        y: Math.round(((value - minValue) / range) * height),
    }));

    // Draw lines between consecutive points
    for (let i = 0; i < scaledPoints.length - 1; i++) {
        const p1 = scaledPoints[i];
        const p2 = scaledPoints[i + 1];

        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));

        for (let step = 0; step <= steps; step++) {
            const t = steps === 0 ? 0.0 : step / steps;
            const x = Math.round(p1.x + dx * t);
            const y = Math.round(p1.y + dy * t);
            
            // Draw on canvas (y is inverted for terminal drawing)
            if (canvas[height - y] && canvas[height - y][x] === ' ') {
                canvas[height - y][x] = pointChar;
            }
        }
    }
    
    // Add axes and labels
    let output = [];
    const yAxisLabelPadding = String(maxValue).length + 2;

    canvas.forEach((row, i) => {
        let line = row.join('');
        if (showAxes) {
            let yLabel = '';
            if (i === 0) yLabel = String(maxValue);
            if (i === height) yLabel = String(minValue);
            
            const axisChar = rawnode.gray('│');
            line = rawnode.gray(yLabel.padStart(yAxisLabelPadding - 1) + ' ') + axisChar + rawnode[color](line);
        } else {
            line = rawnode[color](line);
        }
        output.push(line);
    });

    if (showAxes) {
        const xAxis = '─'.repeat(width);
        const corner = '└';
        output.push(rawnode.gray(' '.repeat(yAxisLabelPadding) + corner + xAxis));
    }

    return output.join('\n');
}

export default { lineChart };
