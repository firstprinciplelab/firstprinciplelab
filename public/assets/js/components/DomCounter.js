import { createPersistedStore } from '#raw-fetch.js';
import { $ } from '#domx.js';

// Global Singleton to prevent duplicates
let socket = null;

export function DomCounter(root) {
    const key = root.attr('data-key') || 'counter_generic';
    const store = createPersistedStore(key, 0);

    const $display = $('[data-display]', root);
    const $btnInc  = $('[data-inc]', root);
    const $btnDec  = $('[data-dec]', root);

    // --- 1. CONNECT (Native & Simple) ---
    if (!socket) {
        // Connect to the same port as live.js
        socket = new WebSocket("ws://localhost:3000");


        socket.onopen = () => {
            console.log("🟢 DomCounter Connected");
        };

        socket.onmessage = (e) => {
            try {
                const packet = JSON.parse(e.data);

                // --- 2. LISTEN (Array Protocol) ---
                // We expect: ["counter_sync", 5]
                // (Matches the broadcast logic in your server)
                if (Array.isArray(packet) && packet[0] === 'counter_sync') {
                    const incomingVal = packet[1];
                    //console.log("📥 Sync Received:", incomingVal);
                    updateStore(incomingVal);
                }

                // Fallback: Check for the Object Protocol (in case server uses the patch we added earlier)
                // { t: 'e', n: 'counter_sync', d: 5 }
                else if (packet.t === 'e' && packet.n === 'counter_sync') {
                    //console.log("📥 Sync Received (Obj):", packet.d);
                    updateStore(packet.d);
                }

            } catch (err) {
                // Ignore parsing errors
            }
        };
    }

    function updateStore(val) {
        if (val !== store.get()) {
            store.set(val);
        }
    }

    // --- 3. UI REACTIVITY ---
    store.subscribe((val) => {
        $display.text(val);
        $btnDec.prop('disabled', val <= 0);
        $display.animate([{ transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 200 });
    });

    // --- 4. EMIT (Array Protocol) ---
    // This is the Magic Fix. We send an Array so the server recognizes the event.
    const emit = (val) => {
        store.set(val);
        if (socket.readyState === WebSocket.OPEN) {
            // Sends: ["counter_sync", 5]
            socket.send(JSON.stringify(['counter_sync', val]));
        }
    };

    $btnInc.on('click', () => emit(store.get() + 1));
    $btnDec.on('click', () => emit(store.get() - 1));
}
