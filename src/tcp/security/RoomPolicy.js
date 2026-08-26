'use strict';
import { Authorizer } from './Authorizer.js';

export class RoomPolicy extends Authorizer {
  async join(socket, room, context = {}) { return this.authorize('room.join', room, { ...context, socket }); }
  async leave(socket, room, context = {}) { return this.authorize('room.leave', room, { ...context, socket }); }
  async broadcast(socket, room, event, context = {}) { return this.authorize('room.broadcast', room, { ...context, socket, event }); }
}
export default RoomPolicy;
