'use strict';

export class EditorSessionInspector {
  constructor(options = {}) { this.bridgeResolver = options.bridgeResolver || (() => null); this.presence = options.presence || null; this.replay = options.replay || null; }
  inspect(documentId = null, options = {}) {
    const bridge = this.bridgeResolver?.();
    return Object.freeze({ bridge: bridge?.snapshot?.() || { attached: false }, document: documentId ? this.presence?.snapshot?.(documentId, options.context || {}) : null, config: bridge?.config?.realtime ? { replayLimit: bridge.config.realtime.replayLimit, maxPacketBytes: bridge.config.realtime.maxPacketBytes, maxQueueBytes: bridge.config.realtime.maxQueueBytes, requireMembershipForMutations: bridge.config.realtime.requireMembershipForMutations } : null });
  }
}
export default EditorSessionInspector;
