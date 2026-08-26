const os = require("os");
const process = require("process");

const getMetrics = () => {
    const memoryUsage = process.memoryUsage();
    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();
    const cpuLoad = os.loadavg()[0]; // 1-minute CPU load average
    const uptime = os.uptime();

    return {
        memory: {
            used: memoryUsage.heapUsed,
            total: totalMemory,
            free: freeMemory,
        },
        cpu: {
            load: cpuLoad,
            cores: os.cpus().length,
        },
        uptime,
    };
};

module.exports = { getMetrics };
