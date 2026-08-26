const { getMetrics } = require("./metrics");

const displayMetricsDashboard = () => {
    setInterval(() => {
        console.clear();
        const metrics = getMetrics();

        console.log(`\x1b[36mServer Metrics Dashboard\x1b[0m`);
        console.log(`\x1b[32mCPU Load:\x1b[0m`);
        console.log(`    \x1b[33m${metrics.cpu.load.toFixed(2)}\x1b[0m (cores: ${metrics.cpu.cores})`);

        console.log(`\x1b[32mMemory Usage:\x1b[0m`);
        console.log(
            `    ${(metrics.memory.used / 1024 / 1024).toFixed(2)} MB used / ${(metrics.memory.total / 1024 / 1024).toFixed(2)} MB total`
        );

        console.log(`\x1b[32mUptime:\x1b[0m`);
        console.log(`    \x1b[34m${Math.floor(metrics.uptime / 60)} minutes\x1b[0m`);
    }, 1000);
};

module.exports = { displayMetricsDashboard };
