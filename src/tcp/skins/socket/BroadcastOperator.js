'use strict';

export class BroadcastOperator {
  constructor(io, options = {}) { this.io = io; this.rooms = new Set(options.rooms || []); this.exceptRooms = new Set(options.exceptRooms || []); this.exceptSockets = new Set(options.exceptSockets || []); }
  to(room) { const clone = this._clone(); for (const item of asArray(room)) clone.rooms.add(String(item)); return clone; }
  in(room) { return this.to(room); }
  except(room) { const clone = this._clone(); for (const item of asArray(room)) clone.exceptRooms.add(String(item)); return clone; }
  exceptSocket(socket) { const clone = this._clone(); if (socket) clone.exceptSockets.add(socket); return clone; }
  emit(event, data) { return this.io._broadcastWithOperator(this, event, data); }
  _clone() { return new BroadcastOperator(this.io, { rooms: this.rooms, exceptRooms: this.exceptRooms, exceptSockets: this.exceptSockets }); }
}
function asArray(value) { return Array.isArray(value) ? value : [value]; }
export default BroadcastOperator;
