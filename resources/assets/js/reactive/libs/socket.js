
'use strict';

// resources/assets/js/reactive/libs/socket.js
/**
 * Socket Library
 * --------------
 * Provides WebSocket client functionality with live features.
 */
import { createWSClient } from "./ws/client.js";
import { ALOPlugin } from "./ws/ALOPlugin.js";

const client = createWSClient({
    url: "ws://localhost:3000",
    live: true,
    qos: [ ALOPlugin() ]
});

// 🔥 NEW: Export the raw core so components can use .emit() / .on() directly
export const socket = client.core;

// Existing IO Facade (Keep this for channel-based stuff)
export const io = {
    join: (channel) => client.core.emit('channel:subscribe', { name: channel }),
    on: (event, cb) => client.core.on(event, cb),
    emit: (channel, event, data) => {
        client.core.emit('channel:emit', { name: channel, event, data });
    }
};
