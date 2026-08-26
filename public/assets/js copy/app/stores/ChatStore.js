import { createCache } from "#create-cache";
import { io } from "#socket";
import { authState } from "../models/Auth.js"; // To get current username

// 1. Create Reactive Store
const chatCache = createCache({
    persist: false, 
    persistKey: 'chat_v1',
    ttl: 0
});

// Init Default State
chatCache.set('messages', []);

// 2. Connect to Real-Time Layer
// Join the 'general' channel immediately when the app loads
io.join('general');

// Listen for incoming messages
io.on('chat:message', (msg) => {
    console.log("📩 New Message:", msg);
    const current = chatCache.get('messages') || [];
    chatCache.set('messages', [...current, msg]);
});

// 3. Export Public Interface
export const chatStore = {
    // Signals (Getters)
    messages: chatCache.select('messages'),

    // Actions
    sendMessage(text) {
        if (!text.trim()) return;

        const user = authState.user() || { name: 'Guest' };
        
        const payload = {
            id: Date.now(),
            user: user.name,
            text: text,
            time: new Date().toLocaleTimeString()
        };

        // A. Optimistic Update (Show it immediately in UI)
        const current = chatCache.get('messages') || [];
        chatCache.set('messages', [...current, payload]);

        // B. Send to Server via WebSocket
        // Channel: 'general', Event: 'chat:message', Data: payload
        io.emit('general', 'chat:message', payload);
    }
};