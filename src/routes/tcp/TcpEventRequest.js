'use strict';

export class TcpEventRequest {
  constructor(options = {}) {
    this.id = options.id || `${options.socket?.id || 'tcp'}:${Date.now()}:${options.sequence || 0}`;
    this.event = String(options.event || options.route?.eventValue || 'event');
    this.payload = options.payload;
    this.body = options.payload;
    this.socket = options.socket;
    this.context = options.context || options.nativeContext || options.socket?.context || null;
    this.signal = options.signal || this.context?.signal || null;
    this.user = options.user || this.context?.principal || null;
    this.tenant = options.tenant || this.context?.tenantId || null;
    this.tenantId = this.tenant?.id || this.tenant || null;
    this.rooms = options.socket?.rooms || options.socket?.joinedRooms || [];
    this.route = options.route || null;
    this.params = options.params || Object.create(null);
    this.app = options.app || null;
    this.container = options.container || this.context?.scope || this.app?.container || null;
    this.receivedAt = Date.now();
  }
}
export default TcpEventRequest;


