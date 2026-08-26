'use strict';

/**
 * LiveMessageHandler
 * Orchestrates the lifecycle of a Live component during a WebSocket frame.
 */
export class LiveMessageHandler {
    // Inject the Application instance and the WebSocket server [cite: 1500, 1512]
    static dependencies = ['app', 'ws'];

    constructor(app, ws) {
        this.app = app;
        this.ws = ws;
    }

    /**
     * Handle incoming WebSocket messages from the live.js bridge.
     * * @param {Object} client - The raw WebSocket client instance [cite: 2223]
     * @param {string} message - The JSON stringified payload from the client
     */
    async handle(client, message) {
        let payload;
        try {
            payload = JSON.parse(message);
        } catch (e) {
            return; // Ignore malformed JSON
        }

        const { type, componentId, name, action, params, state } = payload;

        // Execute within an isolated request scope [cite: 1302, 1369]
        // This ensures DI services like 'request' or 'response' are unique to this message[cite: 1505].
        return this.app.container.runInRequestScope(async () => {
            try {
                // 1. Resolve the component from the container [cite: 1396, 1518]
                // Since LiveServiceProvider uses autoDiscovery, the class name (e.g., 'Counter')
                // is registered as the service key.
                const component = this.app.resolve(name);

                if (!component) {
                    throw new Error(`Component [${name}] could not be resolved.`);
                }

                // 2. Hydrate the component state
                // In stateless mode, we use the state object sent by the client.
                await component.mount(componentId, state || {});

                // 3. Process the action if applicable
                if (type === 'action' && action && typeof component[action] === 'function') {
                    // Spread parameters into the component method
                    await component[action](...(params || []));
                }

                // 4. Render the .rnv fragment via ViewServiceProvider [cite: 408, 1867]
                // The convention looks for resources/views/live/{name}.rnv
                const html = await component.render(`live/${name}`);

                // 5. Send the HTML patch back to the client bridge
                this.ws.send(client, JSON.stringify({
                    type: 'patch',
                    componentId,
                    html,
                    state: component.state // Send updated state back to client
                }));

            } catch (err) {
                // Surface errors to the console [cite: 2000]
                console.error(`[LiveMessageHandler] Error processing ${name}:`, err);
                
                // Optional: Send error notification to the client
                this.ws.send(client, JSON.stringify({
                    type: 'error',
                    componentId,
                    message: err.message
                }));
            }
        });
    }
}