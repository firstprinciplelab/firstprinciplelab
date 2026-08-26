'use strict';
// app/Websocket/Controllers/Controller.js
import { ProtocolController } from '#routes/core/ProtocolController.js';

export default class Controller extends ProtocolController {
  async join(request, room) {
    return await request.socket?.join?.(room);
  }

  async leave(request, room) {
    return await request.socket?.leave?.(room);
  }

  rooms(request) {
    return request.rooms || [];
  }

  socket(request) {
    return request.socket;
  }

  namespace(request) {
    return request.namespace;
  }

  roomFromContext(request) {
    return request.context?.chatRoom || null;
  }
}
