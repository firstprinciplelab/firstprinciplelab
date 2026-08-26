'use strict';

import { ProtocolController } from '../../../src/routes/core/ProtocolController.js';

export default class Controller extends ProtocolController {
  async join(request, room) { return await request.socket?.join?.(room); }
  async leave(request, room) { return await request.socket?.leave?.(room); }
  rooms(request) { return request.rooms || []; }
  socket(request) { return request.socket; }
  namespace(request) { return request.namespace; }
}
