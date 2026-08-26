import { SessionServiceProvider } from '../src/foundation/providers/SessionServiceProvider.js'

export default {
    name: 'Rawnode App',
    env: process.env.NODE_ENV || 'development',
    debug: process.env.DEBUG === 'true',
    port: 3000,
    url: 'http://localhost',
    providers: [
        // ...
        SessionServiceProvider, // 👈 MUST BE HERE
    ]
};