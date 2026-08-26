
'use strict';

// resources/assets/js/reactive/libs/ws/client.js
/**
 * createWSClient
 * --------------
 * Creates a basic WebSocket client with event-based messaging.
 *
 * @param {Object} options - Configuration options.
 * @param {string} options.url - The WebSocket server URL.
 *
 * @returns {Object} The WebSocket client with `on`, `off`, and `emit` methods.
 */

import { RawSocketCore } from "./RawSocketCore.js";
import { encode } from "./encoder.js";
import { decode } from "./decoder.js";
import { QoSManager } from "./qos/QoSManager.js";
import { OfflinePlugin } from "./plugins/OfflinePlugin.js";
import { LiveBus } from "../live/LiveBus.js";
import { applyDomPatch } from "./applyDomPatch.js";



export function createWSClient({ url }) {
    let socket;
    let reconnectTimer;
    // Store listeners in a Map: 'event_name' => Set(callbacks)
    const listeners = new Map();

    function connect() {
        socket = new WebSocket(url);

        socket.onopen = () => {
            console.log('✅ WS Connected');
            // Optional: Signal connection
            dispatch('connection', { status: 'connected' });
        };

        socket.onmessage = (e) => {
            try {
                // Server sends: ["event_name", { data }]
                const packet = JSON.parse(e.data);

                // Handle Array Format (Standard RawPress Protocol)
                if (Array.isArray(packet)) {
                    const [event, data] = packet;
                    dispatch(event, data);
                }
                // Handle Object Format (Legacy/Fallback)
                else if (packet.event && packet.data) {
                    dispatch(packet.event, packet.data);
                }
            } catch (err) {
                console.error('WS Parse Error:', err);
            }
        };

        socket.onclose = () => {
            console.log('⚠️ WS Closed. Reconnecting...');
            clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(connect, 3000);
        };
    }

    function dispatch(event, data) {
        if (listeners.has(event)) {
            listeners.get(event).forEach(cb => cb(data));
        }
    }

    connect();

    const client = {
        // Subscribe
        on: (event, callback) => {
            if (!listeners.has(event)) listeners.set(event, new Set());
            listeners.get(event).add(callback);
        },

        // Unsubscribe (THE MISSING PIECE)
        off: (event, callback) => {
            if (listeners.has(event)) {
                listeners.get(event).delete(callback);
            }
        },

        // Send
        emit: (event, data) => {
            if (socket && socket.readyState === WebSocket.OPEN) {
                // We send { event, data } so the Server Router can dispatch it
                socket.send(JSON.stringify({ event, data }));
            } else {
                console.warn('WS Not Ready', event);
            }
        }
    };

    return { core: client };
}

export function createWSClientasdfdsaf({ url, live = false, qos = [] }) {
    let ws = null;
    let shouldReconnect = true;

    // 1. Initialize Managers
    const qosMgr = new QoSManager();
    const offlinePlugin = new OfflinePlugin(); // Handles buffering

    // Register Default + User Plugins
    qosMgr.use(offlinePlugin);
    qos.forEach(p => qosMgr.use(p));

    // 2. Initialize Core
    // We wrap the send logic so 'core' doesn't need to know about the WebSocket instance changing
    const core = new RawSocketCore(packet => {
        // Run QoS pipeline (e.g. ALO, Logging, OfflineQueue)
        if (qosMgr.send(packet) === false) return;

        // Final Send
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(encode(packet));
        }
    });

    // 3. Connection Logic (Robust)
    function connect() {
        ws = new WebSocket(url);
        offlinePlugin.setReady(false); // Stop sending, start buffering

        ws.onopen = () => {
            console.log("🟢 WS Connected");
            // Enable sending and flush the queue using the Core's logic
            // We pass a direct lambda to bypass QoS on flush (since it ran once already)
            // or re-run it. Better to re-run core.send to ensure order.
            offlinePlugin.setReady(true, (pkt) => {
                 if (ws.readyState === WebSocket.OPEN) ws.send(encode(pkt));
            });
        };

        ws.onmessage = e => {
            const packet = decode(e.data);
            if (!packet) return;

            // Handle ACKs (QoS)
            qosMgr.ack(packet);

            // Handle Logic
            core.receive(packet);

            // Livewire Hook
            LiveBus.emit("live:after-receive", packet);
        };

        ws.onclose = () => {
            console.warn("🔴 WS Disconnected");
            offlinePlugin.setReady(false);
            if (shouldReconnect) setTimeout(connect, 3000); // Backoff logic here
        };

        ws.onerror = (err) => console.error("WS Error", err);
    }

    // 4. Start
    connect();

    // 5. Livewire Integration
    if (live) {
        core.on("dom:patch", patch => {
            LiveBus.emit("live:patch", patch);
            applyDomPatch(patch);
        });
    }

    return {
        core,
        close: () => { shouldReconnect = false; ws.close(); }
    };
}
