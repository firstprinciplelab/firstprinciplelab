'use strict';
export default class VerifyChatConnectionTicket {
  static protocols = ['ws'];
  static dependencies = ['chat.connectionTicket'];
  constructor(ticket) { this.ticket = ticket; }
  async handle(context, next) {
    if (!this.ticket?.enabled) return await next();
    const request = context.request;
    const socket = request.socket;
    if (socket?.data?.chatTicketVerified === true) return await next();
    const token = request.query?.ticket || request.query?.chat_ticket || null;
    const payload = this.ticket.verify(token, {
      namespace: request.namespace,
      userId: request.user?.guest === true ? null : request.user?.id,
    });
    if (socket?.data) {
      socket.data.chatTicket = payload;
      socket.data.chatTicketVerified = true;
    }
    return await next();
  }
}
