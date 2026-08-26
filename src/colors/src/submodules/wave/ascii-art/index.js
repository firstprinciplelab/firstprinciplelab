
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { verticalGradient } from "../../gradients/vertical/index.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { verticalGradient }// moved import for { multicolorGradient }

/**
 * Animates multi-line ASCII art with a fluid wave effect.
 *
 * @param {string[]} initialArt - An array of strings representing the ASCII art.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @param {object} [options.amplitude={x:2, y:1}] - Wave amplitude for horizontal (x) and vertical (y) motion.
 * @param {object} [options.frequency={x:0.1, y:0.2}] - Wave frequency for x and y motion.
 * @param {number} [options.startX=10] - The top-left column to start drawing the art.
 * @param {number} [options.startY=5] - The top-left row to start drawing the art.
 * @param {object} [options.gradient] - Gradient options, e.g., { type: 'vertical', colors: ['#ff0000', '#0000ff'] }.
 * @returns {object} A controller object with start(), stop(), and updateArt() methods.
 */
function asciiArtWave(initialArt = [], options = {}) {
    const {
        speed = 100,
        amplitude = { x: 2, y: 1 },
        frequency = { x: 0.1, y: 0.2 },
        startX = 10,
        startY = 5,
        gradient,
    } = options;

    let animationIntervalId = null;
    let step = 0;
    let currentArt = [];
    let lastDrawArea = { x: 0, y: 0, width: 0, height: 0 };

    // Apply the chosen gradient to the art
    const colorizeArt = (art) => {
        if (!gradient || !gradient.colors) return art;
        if (gradient.type === 'vertical') {
            return verticalGradient(art, gradient.colors[0], gradient.colors[1]).split('\n');
        }
        if (gradient.type === 'multicolor') {
            return art.map(line => multicolorGradient(line, gradient.colors));
        }
        return art;
    };

    const render = () => {
        let buffer = '';
        
        // 1. Erase the area where the art was on the last frame
        for (let i = 0; i < lastDrawArea.height; i++) {
            buffer += `\x1b[${lastDrawArea.y + i};${lastDrawArea.x}H\x1b[K`; // Move to line and clear it
        }

        // 2. Calculate the new position and build the draw commands
        const baseOffsetX = Math.round(amplitude.x * Math.sin(frequency.x * step));
        const artWidth = Math.max(...currentArt.map(line => line.length));

        currentArt.forEach((line, i) => {
            const lineOffsetY = Math.round(amplitude.y * Math.sin(frequency.y * (i + step)));
            const x = startX + baseOffsetX;
            const y = startY + i + lineOffsetY;

            if (y > 0) { // Only draw lines that are on the screen
                buffer += `\x1b[${y};${x}H${line}`;
            }
        });

        // 3. Store the current drawing area for the next frame's cleanup
        const artHeight = currentArt.length;
        const currentTopY = startY + Math.round(amplitude.y * Math.sin(frequency.y * step));
        lastDrawArea = { x: startX - amplitude.x, y: currentTopY - amplitude.y, width: artWidth + amplitude.x * 2, height: artHeight + amplitude.y * 2 };
        
        process.stdout.write(buffer);
        step++;
    };

    const start = () => {
        if (animationIntervalId) return;
        currentArt = colorizeArt(initialArt);
        console.clear();
        process.stdout.write('\x1B[?25l'); // Hide cursor
        animationIntervalId = setInterval(render, speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        process.stdout.write('\x1B[2J\x1B[0;0H\x1B[?25h'); // Clear screen and show cursor
    };
    
    const updateArt = (newArt) => {
        currentArt = colorizeArt(newArt);
    };

        const controller = { start, stop, updateArt };
    registerLegacyController(controller);
    return controller;
}

export default { asciiArtWave };
