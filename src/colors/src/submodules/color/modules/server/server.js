'use strict';

import http from 'node:http';

export function createServer(options = {}) {
    const state = {
        requestCount: 0,
        listening: false,
        closed: false,
    };

    const handler = typeof options.handler === 'function'
        ? options.handler
        : (_req, res) => {
            res.statusCode = 200;
            res.setHeader('content-type', 'text/plain; charset=utf-8');
            res.end('Hello World');
        };

    const server = http.createServer((req, res) => {
        state.requestCount++;
        try {
            const result = handler(req, res, state);
            if (result && typeof result.then === 'function') {
                result.catch((error) => {
                    if (!res.headersSent) res.statusCode = 500;
                    if (!res.writableEnded) res.end('Internal Server Error');
                    server.emit('handlerError', error);
                });
            }
        } catch (error) {
            if (!res.headersSent) res.statusCode = 500;
            if (!res.writableEnded) res.end('Internal Server Error');
            server.emit('handlerError', error);
        }
    });

    server.on('listening', () => { state.listening = true; });
    server.on('close', () => { state.listening = false; state.closed = true; });

    return {
        server,
        state,
        get requestCount() { return state.requestCount; },
        get listening() { return state.listening; },
        async start(startOptions = {}) {
            if (server.listening) return server.address();
            const host = startOptions.host ?? options.host ?? '127.0.0.1';
            const port = Number(startOptions.port ?? options.port ?? 3000);
            await new Promise((resolve, reject) => {
                const onError = (error) => { cleanup(); reject(error); };
                const onListening = () => { cleanup(); resolve(); };
                const cleanup = () => {
                    server.removeListener('error', onError);
                    server.removeListener('listening', onListening);
                };
                server.once('error', onError);
                server.once('listening', onListening);
                server.listen(port, host);
            });
            return server.address();
        },
        async stop() {
            if (!server.listening) return;
            await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        },
        async dispose() { await this.stop(); },
    };
}

const compatibilityState = { requestCount: 0 };
export default compatibilityState;
