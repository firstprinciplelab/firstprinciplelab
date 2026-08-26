// src/core/Cluster.js
import cluster from 'node:cluster';
import os from 'node:os';

export function startCluster(entryPointCallback) {
    if (cluster.isPrimary) {
        const numCPUs = os.cpus().length;
        console.log(`[Master] Forking ${numCPUs} workers...`);

        for (let i = 0; i < numCPUs; i++) {
            const worker = cluster.fork();

            // RELAY LOGIC: Receive from Worker A, send to B, C, D
            worker.on('message', (msg) => {
                if (msg.cmd === 'BROADCAST') {
                    for (const id in cluster.workers) {
                        const w = cluster.workers[id];
                        // Don't echo back to sender (optional, depends on logic)
                        if (w.id !== worker.id) {
                            w.send(msg);
                        }
                    }
                }
            });
        }
    } else {
        // I am a Worker
        entryPointCallback();

        // Listen for messages from Master (relayed from other workers)
        process.on('message', (msg) => {
            if (msg.cmd === 'BROADCAST' && global.io) {
                // Inject into local IO instance
                // We bypass the 'emit' trigger to avoid infinite loops
                global.io.localTo(msg.room, msg.event, msg.data);
            }
        });
    }
}
