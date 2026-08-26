
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { multicolorGradient }

/**
 * Creates a terminal animation that displays text in a circular/spiral pattern.
 *
 * @param {string} initialText - The text to be animated.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=80] - Animation speed in milliseconds.
 * @param {number} [options.radius=8] - The radius of the circle.
 * @param {number} [options.centerX=30] - The horizontal center of the circle on the screen.
 * @param {number} [options.centerY=10] - The vertical center of the circle on the screen.
 * @param {number} [options.rotationSpeed=0.05] - How fast the text rotates.
 * @returns {object} A controller object with start(), stop(), and updateText() methods.
 */
function circularWave(initialText = "Circular Wave!", options = {}) {
    const {
        speed = 80,
        radius = 8,
        centerX = 30,
        centerY = 10,
        rotationSpeed = 0.05,
    } = options;

    let animationIntervalId = null;
    let angle = 0;
    let currentText = initialText;
    let lastPositions = []; // To store {x, y} of each char for cleanup

    const render = () => {
        let buffer = '';
        const newPositions = [];

        // 1. Erase the characters from their previous positions
        lastPositions.forEach(pos => {
            buffer += `\x1b[${pos.y};${pos.x}H `; // Move to pos and write a space
        });

        // 2. Calculate new positions and build the draw commands
        const characters = currentText.split('');
        const characterSpacing = (2 * Math.PI) / characters.length;

        characters.forEach((char, i) => {
            const charAngle = angle + (i * characterSpacing);
            // We multiply the x-component by 2 because terminal characters are roughly twice as tall as they are wide.
            // This makes the circle look more circular and less like a tall oval.
            const x = Math.round(centerX + (radius * 2 * Math.cos(charAngle)));
            const y = Math.round(centerY + (radius * Math.sin(charAngle)));

            if (x > 0 && y > 0) { // Only draw if on screen
                // We'll color the characters individually later
                buffer += `\x1b[${y};${x}H${char}`;
                newPositions.push({ x, y, char });
            }
        });
        
        lastPositions = newPositions.map(({x, y}) => ({x, y})); // Store for next frame's cleanup

        // 3. Apply a moving gradient to the entire set of characters
        const textToColor = newPositions.map(p => p.char).join('');
        const colors = ['#e63946', '#f1faee', '#a8dadc', '#457b9d', '#1d3557'];
        const dynamicColors = [...colors.slice(Math.floor(angle*2) % colors.length), ...colors.slice(0, Math.floor(angle*2) % colors.length)];
        const coloredText = multicolorGradient(textToColor, dynamicColors).split('\x1b[0m');

        // 4. Rebuild the final buffer with colored characters
        let finalBuffer = buffer.split(' ').slice(0, lastPositions.length).join(' '); // Keep the cleanup part
        newPositions.forEach((pos, i) => {
            if (coloredText[i]) {
                finalBuffer += `\x1b[${pos.y};${pos.x}H${coloredText[i]}\x1b[0m`;
            }
        });

        process.stdout.write(finalBuffer);
        angle += rotationSpeed;
    };

    const start = () => {
        if (animationIntervalId) return;
        console.clear();
        process.stdout.write('\x1B[?25l'); // Hide cursor
        animationIntervalId = setInterval(render, speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        process.stdout.write('\x1B[2J\x1B[0;0H\x1B[?25h'); // Clear screen and show cursor
    };

    const updateText = (newText) => {
        // Erase the old text before updating
        let eraseBuffer = '';
        lastPositions.forEach(pos => {
            eraseBuffer += `\x1b[${pos.y};${pos.x}H `;
        });
        process.stdout.write(eraseBuffer);
        
        currentText = newText;
        lastPositions = []; // Reset positions to prevent artifacts
    };

        const controller = { start, stop, updateText };
    registerLegacyController(controller);
    return controller;
}

export default { circularWave };
