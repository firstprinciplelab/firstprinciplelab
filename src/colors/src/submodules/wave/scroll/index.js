
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import rawnode from "../../color-functions/index.js";

// moved import for rawnode

/**
 * Creates a 3D scrolling text effect, simulating a cinematic crawl.
 * @param {string[]} textLines - An array of strings for the lines of text to scroll.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.speed=100] - Animation speed in ms (lower is faster).
 * @param {number} [options.lineSpacing=2] - The vertical gap between lines of text.
 * @param {string} [options.color='#FFFF00'] - The color of the text at the bottom.
 * @param {string} [options.fadeColor='#444444'] - The color the text fades to at the top.
 * @returns {object} A controller object with start() and stop() methods.
 */
function scrollWave(textLines = [], options = {}) {
    const { speed = 100, lineSpacing = 2, color = '#FFFF00', fadeColor = '#444444' } = options;

    let animationIntervalId = null;
    let lines = [];

    const initialize = () => {
        const height = process.stdout.rows || 24;
        // Set up initial positions for each line, starting just off-screen at the bottom
        lines = textLines.map((text, i) => ({
            text,
            y: height + i * lineSpacing, // Stagger the start position of each line
        }));
    };

    const render = () => {
        const height = process.stdout.rows || 24;
        const width = process.stdout.columns || 80;
        let buffer = '\x1B[2J'; // Clear the entire screen

        lines.forEach(line => {
            // Move the line's vertical position up on each frame
            line.y -= 0.5;

            // Only process lines that are visible on the screen
            if (line.y < height && line.y > 0) {
                // Calculate a perspective ratio (0.0 at the top, 1.0 at the bottom)
                const perspectiveRatio = line.y / height;

                // Make letter spacing wider at the bottom and narrower at the top
                const letterSpacing = Math.max(0, Math.floor(perspectiveRatio * 3));
                const stretchedText = line.text.split('').join(' '.repeat(letterSpacing));
                
                // Center the stretched text horizontally
                const screenX = Math.floor(width / 2 - stretchedText.length / 2);
                const screenY = Math.round(line.y);
                
                // Fade the color based on its vertical position (ratio)
                // The fadeRatio is inverted from the perspectiveRatio
                const fadeRatio = 1 - perspectiveRatio;
                const fadedColor = rawnode.mix(color, fadeColor, fadeRatio);

                buffer += `\x1b[${screenY};${screenX}H`; // Absolute position
                buffer += rawnode[rawnode.stringify(fadedColor, 'hex')](stretchedText);
            }
        });

        process.stdout.write(buffer);
    };

    const start = () => {
        if (animationIntervalId) return;
        initialize();
        process.stdout.write('\x1B[?25l'); // Hide cursor
        animationIntervalId = setInterval(render, speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        process.stdout.write('\x1B[2J\x1B[0;0H\x1B[?25h'); // Clear screen and show cursor
    };
    
        const controller = { start, stop };
    registerLegacyController(controller);
    return controller;
}

export default { scrollWave };
