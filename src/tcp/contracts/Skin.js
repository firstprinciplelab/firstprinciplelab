'use strict';
export class Skin {
  onConnection() { throw new Error('Skin.onConnection() must be implemented'); }
  onData() { throw new Error('Skin.onData() must be implemented'); }
  onDisconnect() {}
  beginDrain() {}
  async waitForIdle() {}
  async close() {}
}
export default Skin;
