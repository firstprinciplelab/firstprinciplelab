'use strict';
export class MessageStore {
  async append() { throw new Error('MessageStore.append() must be implemented'); }
  async read() { throw new Error('MessageStore.read() must be implemented'); }
  async acknowledge() { throw new Error('MessageStore.acknowledge() must be implemented'); }
}
export default MessageStore;
