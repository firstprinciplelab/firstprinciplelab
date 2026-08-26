'use strict';
import Controller from './Controller.js';

export default class ChatController extends Controller {
  async connected(request) {
    return { socketId: request.socket?.id, namespace: request.namespace };
  }
  async join(request) {
    const room = String(request.input('room', 'general'));
    await request.socket?.join?.(room);
    return { joined: room };
  }
  async send(request, response) {
    const room = String(request.input('room', 'general'));
    const message = { room, text: String(request.input('text', '')), at: Date.now() };
    response.to(room).exceptSender().emit('message:new', message);
    return { accepted: true, message };
  }
  async disconnected() { return undefined; }
}
