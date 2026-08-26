// src/submodules/tcp/skins/socket/RoomManager.js
export default class RoomManager {
    constructor() {
        // Map<RoomName, Set<Socket>>
        this.rooms = new Map();
        // WeakMap<Socket, Set<RoomName>> (Auto-cleans when socket dies)
        this.socketRooms = new WeakMap();
    }

    join(socket, room) {
        // 1. Add Socket to Room Set
        if (!this.rooms.has(room)) {
            this.rooms.set(room, new Set());
        }
        this.rooms.get(room).add(socket);

        // 2. Track which rooms this socket is in (for quick disconnect)
        if (!this.socketRooms.has(socket)) {
            this.socketRooms.set(socket, new Set());
        }
        this.socketRooms.get(socket).add(room);
    }

    leave(socket, room) {
        // Remove from Room Map
        if (this.rooms.has(room)) {
            const roomSet = this.rooms.get(room);
            roomSet.delete(socket);
            if (roomSet.size === 0) {
                this.rooms.delete(room); // Cleanup empty rooms
            }
        }

        // Remove from Socket Tracker
        if (this.socketRooms.has(socket)) {
            this.socketRooms.get(socket).delete(room);
        }
    }

    leaveAll(socket) {
        if (this.socketRooms.has(socket)) {
            const rooms = this.socketRooms.get(socket);
            for (const room of rooms) {
                this.leave(socket, room);
            }
        }
    }

    /**
     * @param {string} room
     * @returns {Array<Socket>}
     */
    getSockets(room) {
        if (!this.rooms.has(room)) return [];
        return Array.from(this.rooms.get(room));
    }
}
