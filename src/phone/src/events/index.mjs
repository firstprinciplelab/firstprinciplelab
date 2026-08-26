'use strict';

export { PhoneEventBus } from './PhoneEventBus.mjs';

export class PhoneEvent {
  constructor(name, data = {}) { this.name = name; this.data = data; this.timestamp = new Date(); Object.freeze(this); }
}
export class MessageQueued extends PhoneEvent { constructor(data) { super('phone:message:queued', data); } }
export class MessageSending extends PhoneEvent { constructor(data) { super('phone:message:sending', data); } }
export class MessageAccepted extends PhoneEvent { constructor(data) { super('phone:message:accepted', data); } }
export class MessageDelivered extends PhoneEvent { constructor(data) { super('phone:message:delivered', data); } }
export class MessageFailed extends PhoneEvent { constructor(data) { super('phone:message:failed', data); } }
export class ProviderFallback extends PhoneEvent { constructor(data) { super('phone:provider:fallback', data); } }
export class ReceiptReceived extends PhoneEvent { constructor(data) { super('phone:receipt:received', data); } }
