const memoryProgressBar = (used, total) => {
    const percentage = (used / total) * 100;
    const barLength = 20;
    const filledLength = Math.round((percentage / 100) * barLength);
    const bar = "█".repeat(filledLength) + "░".repeat(barLength - filledLength);

    const color =
        percentage < 50
            ? "\x1b[32m" // Green
            : percentage < 75
            ? "\x1b[33m" // Yellow
            : "\x1b[31m"; // Red

    return `${color}${bar} ${percentage.toFixed(1)}%\x1b[0m`;
};

module.exports = { memoryProgressBar };
