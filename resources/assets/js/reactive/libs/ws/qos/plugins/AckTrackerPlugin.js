

'use strict';

// resources/assets/js/reactive/libs/ws/qos/plugins/AckTrackerPlugin.js
// Ack tracker plugin for RawNode WebSocket QoS system.
/**
 * AckTrackerPlugin
 * ----------------
 * Tracks sent packets that require acknowledgments and retries them if not acknowledged within a timeout.
 *
 * Options:
 *   - timeoutMs: Number of milliseconds to wait for an ack before retrying (default: 1500ms)
 *
 * Usage:
 *   const ackTracker = AckTrackerPlugin({ timeoutMs: 2000 });
 *   wsClient.usePlugin(ackTracker);
 */

// qos/plugins/AckTrackerPlugin.js
export function AckTrackerPlugin({ timeoutMs = 1500 } = {}) {
    const pending = new Map();

    return {
        onSend(packet) {
            if (packet.ack && packet.id) {
                pending.set(packet.id, {
                    ts: Date.now(),
                    packet
                });
            }
        },

        onAck(packet) {
            if (packet.ackId) {
                pending.delete(packet.ackId);
            }
        },

        onTimeout(_, ctx) {
            const now = Date.now();
            for (const [id, rec] of pending) {
                if (now - rec.ts > timeoutMs) {
                    ctx.retry?.(rec.packet);
                }
            }
        }
    };
}
