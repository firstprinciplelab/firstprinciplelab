'use strict';

export function createPresenceController(client, editor, { throttleMs = 80 } = {}) {
  let timer = null;
  const remote = new Map();
  const offPresence = client.on('presence', (payload) => {
    const data = payload?.payload || payload;
    const member = data?.member || data?.presence;
    if (!member?.connectionId) return;
    if (data.type === 'leave') remote.delete(member.connectionId);
    else remote.set(member.connectionId, member);
    editor.renderRemoteSelections?.(Array.from(remote.values()));
  });
  const sendSelection = (selection) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      client.updatePresence({
        cursor: selection?.focus || null,
        selection,
        status: 'editing',
      });
    }, throttleMs);
  };
  editor.addEventListener('editor:selection', (event) => sendSelection(event.detail));
  return {
    remote,
    destroy() {
      clearTimeout(timer);
      offPresence?.();
      remote.clear();
    },
  };
}
