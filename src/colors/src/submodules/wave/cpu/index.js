
'use strict';
import os from "os";
import { trendWave } from "../trend/index.js";
import { horizontalGradient } from "../../gradients/horizontal/index.js";



// src/submodules/wave/cpu/index.js
// moved import for os// moved import for { trendWave } // Reusing our powerful animator// moved import for { horizontalGradient }

/**
 * Creates an object to monitor CPU usage over intervals.
 * @returns {object} An object with a `getUsage` method.
 */
function createCpuMonitor() {
    let lastCpus = os.cpus();

    /**
     * Calculates CPU usage since the last time this function was called.
     * @returns {number} The current CPU usage percentage.
     */
    const getUsage = () => {
        const currentCpus = os.cpus();
        let totalIdle = 0;
        let totalTick = 0;
        let lastTotalIdle = 0;
        let lastTotalTick = 0;

        currentCpus.forEach((cpu, i) => {
            for (const type in cpu.times) {
                totalTick += cpu.times[type];
            }
            for (const type in lastCpus[i].times) {
                lastTotalTick += lastCpus[i].times[type];
            }
            totalIdle += cpu.times.idle;
            lastTotalIdle += lastCpus[i].times.idle;
        });
        
        const idleDifference = totalIdle - lastTotalIdle;
        const totalDifference = totalTick - lastTotalTick;
        
        // Update the baseline for the next calculation
        lastCpus = currentCpus;

        if (totalDifference === 0) return 0; // Avoid division by zero
        
        const usage = 1 - idleDifference / totalDifference;
        return Math.max(0, Math.round(usage * 100)); // Ensure it's between 0-100
    };

    return { getUsage };
}


/**
 * Starts a terminal animation displaying real-time CPU usage in a sine wave.
 * @param {object} [options={}] - Configuration options.
 * @param {number} [options.sampleInterval=1000] - How often to measure CPU usage (in ms).
 * @param {number} [options.speed=100] - The animation speed (in ms).
 * @param {number} [options.amplitude=1] - The height of the wave.
 * @param {number} [options.line=5] - The console line to draw on.
 * @returns {object} An object with a `stop` method.
 */
function cpuWave(options = {}) {
    const {
        sampleInterval = 1000,
        speed = 100,
        amplitude = 1,
        line = 5,
    } = options;

    const monitor = createCpuMonitor();
    const wave = trendWave({ speed, amplitude, line });
    
    // This interval is for DATA SAMPLING (slower)
    const dataIntervalId = setInterval(() => {
        const usage = monitor.getUsage();
        const text = `CPU Usage: ${String(usage).padStart(2, ' ')}%`;
        
        // Dynamically change color based on usage
        let startColor = '#00FF00'; // Green
        if (usage > 50) startColor = '#FFFF00'; // Yellow
        if (usage > 80) startColor = '#FF0000'; // Red
        
        const coloredText = horizontalGradient(text, startColor, '#00BFFF'); // Gradient to Deep Sky Blue
        
        wave.updateText(coloredText);
    }, sampleInterval);

    // Start the animation with an initial message
    wave.start("CPU Usage: calculating...");
    
    /**
     * Stops the CPU wave animation and the data sampling.
     */
    const stop = () => {
        clearInterval(dataIntervalId);
        wave.stop();
    };

    return { stop };
}

export default { cpuWave };
