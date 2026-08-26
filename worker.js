// worker.js
import { Application } from './src/foundation/Application.js';
import path from 'path';
import { fileURLToPath } from 'url';

// 1. Setup Environment
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('--------------------------------------------------');
console.log('👷 Starting Event Worker Node...');
console.log('--------------------------------------------------');

// 2. Boot Application
const app = new Application(__dirname);

// 3. Force Redis Bridge to be enabled for this process
process.env.EVENTS_REDIS = 'true';
process.env.APP_ENV = 'production'; // or 'development'

(async () => {
    try {
        await app.boot();
        
        console.log('✅ Worker Booted & Listening for Events...');
        console.log('   (Press Ctrl+C to stop)');
        
        // Keep process alive is handled by the Redis connection
    } catch (err) {
        console.error('Worker Crash:', err);
    }
})();