
'use strict';
import { registerLegacyController } from "../../../terminal/legacy.js";
import { multicolorGradient } from "../../gradients/multicolor/index.js";

// moved import for { multicolorGradient }

/**
 * Creates a "dynamic" wave animation where amplitude and frequency evolve over time.
 *
 * @param {string} initialText - The text to animate.
 * @param {object} [options={}] - Configuration options for the animation.
 * @param {number} [options.speed=100] - Animation speed in milliseconds.
 * @param {number} [options.line=5] - The console line to draw the animation on.
 * @param {number} [options.baseAmplitude=2] - The baseline amplitude of the wave.
 * @param {number} [options.baseFrequency=0.2] - The baseline frequency of the wave.
 * @param {number} [options.amplitudeModulation=1] - How much the amplitude changes over time.
 * @param {number} [options.frequencyModulation=0.05] - How much the frequency changes over time.
 * @param {number} [options.amplitudePeriod=50] - How long one amplitude oscillation takes (larger is slower).
 * @param {number} [options.frequencyPeriod=70] - How long one frequency oscillation takes.
 * @param {string[]} [options.colors] - An array of colors for the moving gradient.
 * @returns {object} A controller object with start(), stop(), updateText(), and updateOptions() methods.
 */
function dynamicWave(initialText = "Dynamic Wave!", options = {}) {
    let config = {
        speed: 100,
        line: 5,
        baseAmplitude: 2,
        baseFrequency: 0.2,
        amplitudeModulation: 1,
        frequencyModulation: 0.05,
        amplitudePeriod: 50,
        frequencyPeriod: 70,
        colors: ['#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5'],
        ...options,
    };

    let animationIntervalId = null;
    let step = 0;
    let currentText = initialText;

    const render = () => {
        let buffer = '';
        // Move cursor to the start of the line and clear it completely
        buffer += `\x1b[${config.line};0H\x1b[K`;

        // Calculate the current wave parameters for this frame
        const currentAmplitude = config.baseAmplitude + config.amplitudeModulation * Math.sin(step / config.amplitudePeriod);
        const currentFrequency = config.baseFrequency + config.frequencyModulation * Math.cos(step / config.frequencyPeriod);

        // Generate the text characters with vertical sine wave movement
        let waveChars = '';
        for (let i = 0; i < currentText.length; i++) {
            const char = currentText[i];
            const yOffset = Math.round(currentAmplitude * Math.sin(currentFrequency * (i + step)));
            waveChars += `\x1b[s\x1b[${Math.abs(yOffset)}${yOffset > 0 ? 'A' : 'B'}${char}\x1b[u`;
        }

        // Apply a moving multicolor gradient to the wavy string
        const dynamicColors = [...config.colors.slice(step % config.colors.length), ...config.colors.slice(0, step % config.colors.length)];
        buffer += multicolorGradient(waveChars, dynamicColors);
        
        process.stdout.write(buffer);
        step++;
    };

    const start = () => {
        if (animationIntervalId) return;
        process.stdout.write('\x1B[?25l'); // Hide cursor
        // FIX IS HERE: Use config.speed instead of speed
        animationIntervalId = setInterval(render, config.speed);
    };

    const stop = () => {
        clearInterval(animationIntervalId);
        animationIntervalId = null;
        process.stdout.write(`\x1b[${config.line};0H\x1b[K\x1B[?25h`); // Clear line and show cursor
    };

    const updateText = (newText) => {
        currentText = newText;
    };
    
    /**
     * Updates the animation's parameters while it is running.
     * @param {object} newOptions - The new options to apply.
     */
    const updateOptions = (newOptions) => {
        config = { ...config, ...newOptions };
    };

        const controller = { start, stop, updateText, updateOptions };
    registerLegacyController(controller);
    return controller;
}

export default { dynamicWave };
