// app/Http/Live/BackgroundHeartbeat.js
export class BackgroundHeartbeat {
    static dependencies = ['events', 'ws', 'live.state']; // [cite: 1425, 2318]

    constructor(events, ws, stateStore) {
        this.events = events;
        this.ws = ws;
        this.stateStore = stateStore;
        this.activeConnections = new Map(); // clientId -> { componentIds }
    }

    /**
     * Start listening for global system events.
     */
    init() {
        // Listen for any notification or system update [cite: 1209, 2348]
        this.events.on('system:update:*', async (eventName, payload) => {
            await this.broadcastToInterestedClients(payload);
        });
    }

    async broadcastToInterestedClients(payload) {
        for (const [client, meta] of this.activeConnections.entries()) {
            // Check if this specific user/client is affected by the payload
            if (payload.userId && meta.userId !== payload.userId) continue;

            // Push a 'refresh' command via WebSocketServer [cite: 2234]
            this.ws.send(client, JSON.stringify({
                type: 'heartbeat_refresh',
                event: payload.event,
                data: payload.data
            }));
        }
    }
}