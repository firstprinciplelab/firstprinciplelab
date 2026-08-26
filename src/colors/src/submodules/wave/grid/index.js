
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { multicolorGradient }

/**
 * Creates a grid of animating sine wave text in the terminal.
 *
 * @param {string[][]} initialGrid - A 2D array of strings to be animated.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @returns {object} A controller object with start(), stop(), and updateCell() methods.
 */
function gridWave(initialGrid = [], options = {}) {
    const { speed = 100 } = options;

    let animationIntervalId = null;
    let step = 0;
    let gridState = [];

    // Pre-calculates positions and properties for each cell
    const initializeGrid = (grid) => {
        let currentY = 1; // Start drawing on the first line
        let maxRowHeight = 0;

        gridState = grid.map((row, rowIndex) => {
            let currentX = 1;
            const rowHeight = 2 + rowIndex * 2; // Default amplitude increases with row
            if (rowHeight > maxRowHeight) maxRowHeight = rowHeight;

            const newRow = row.map((text, colIndex) => {
                const cell = {
                    text,
                    x: currentX,
                    y: currentY + maxRowHeight,
                    amplitude: 2 + rowIndex,
                    frequency: 0.2 + colIndex * 0.1,
                    colors: ['#8338ec', '#3a86ff', '#ff006e', '#fb5607', '#ffbe0b'].sort(() => 0.5 - Math.random()),
                };
                currentX += text.length + 4; // Add spacing between columns
                return cell;
            });

            currentY += maxRowHeight + 2; // Add spacing between rows
            return newRow;
        });
    };

    /**
     * Renders a single frame of the animation.
     * This function builds the entire screen output in a buffer before writing once to prevent flicker.
     */
    const render = () => {
        let buffer = '';

        gridState.forEach(row => {
            row.forEach(cell => {
                // Move cursor to the start position for this cell and clear any previous content
                buffer += `\x1b[${cell.y};${cell.x}H\x1b[K`;

                let waveText = '';
                for (let i = 0; i < cell.text.length; i++) {
                    const char = cell.text[i];
                    const yOffset = Math.sin(cell.frequency * (i + step));
                    const verticalPosition = Math.round(cell.amplitude * yOffset);

                    // Save cursor, move vertically, print char, restore cursor
                    waveText += `\x1b[s\x1b[${Math.abs(verticalPosition)}${verticalPosition > 0 ? 'A' : 'B'}${char}\x1b[u`;
                }
                
                // Apply a moving gradient to the wave
                const dynamicColors = [...cell.colors.slice(step % cell.colors.length), ...cell.colors.slice(0, step % cell.colors.length)];
                buffer += multicolorGradient(waveText, dynamicColors);
            });
        });

        process.stdout.write(buffer);
        step++;
    };

    const start = () => {
        if (animationIntervalId) return;
        console.clear();
        process.stdout.write('\x1B[?25l'); // Hide cursor
        initializeGrid(initialGrid);
        animationIntervalId = setInterval(render, speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        // Clear screen, move to home, and show cursor
        process.stdout.write('\x1B[2J\x1B[0;0H\x1B[?25h');
    };

    /**
     * Updates the text of a specific cell in the grid while the animation is running.
     * @param {number} rowIndex - The row index of the cell.
     * @param {number} colIndex - The column index of the cell.
     * @param {string} newText - The new text for the cell.
     */
    const updateCell = (rowIndex, colIndex, newText) => {
        if (gridState[rowIndex] && gridState[rowIndex][colIndex]) {
            gridState[rowIndex][colIndex].text = newText;
        }
    };

        const controller = { start, stop, updateCell };
    registerLegacyController(controller);
    return controller;
}

export default { gridWave };
