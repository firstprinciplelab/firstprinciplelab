'use strict';

(() => {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  const D = G.document;
  if (!D) return;

  const app = D.querySelector('[data-live-chat-app]');
  if (!app || app.dataset.liveChatBooted === 'true') return;
  app.dataset.liveChatBooted = 'true';

  const room = String(app.dataset.room || 'public.chat.general').trim();
  const maxMessageLength = Math.max(1, Number(app.dataset.maxMessageLength || 1000));
  const form = app.querySelector('[data-chat-form]');
  const nameInput = app.querySelector('[data-chat-name]');
  const draftInput = app.querySelector('[data-chat-draft]');
  const sendButton = app.querySelector('[data-chat-send]');
  const sendLabel = app.querySelector('[data-chat-send-label]');
  const sendSpinner = app.querySelector('[data-chat-send-spinner]');
  const formError = app.querySelector('[data-chat-form-error]');
  const characterCount = app.querySelector('[data-chat-character-count]');
  const typingOutput = app.querySelector('[data-chat-typing]');
  const connectionOutput = app.querySelector('[data-chat-connection]');
  const onlineCount = app.querySelector('[data-chat-online-count]');

  const state = {
    clientId: getOrCreateSessionId(),
    pendingMessageId: null,
    pendingDeleteId: null,
    pendingTimer: null,
    typingTimer: null,
    typingStopTimer: null,
    presenceTimer: null,
    lastTypingSentAt: 0,
    members: new Map(),
    typers: new Map(),
    channel: null,
    previousMessageCount: 0,
  };

  restoreDisplayName();
  updateCharacterCount();
  bindDom();
  bootLive();

  function getOrCreateSessionId() {
    const key = 'rawnode.liveChat.clientId';
    try {
      const existing = G.sessionStorage?.getItem(key);
      if (existing) return existing;
      const id = G.crypto?.randomUUID?.() || `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      G.sessionStorage?.setItem(key, id);
      return id;
    } catch {
      return `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    }
  }

  function createMessageId() {
    return G.crypto?.randomUUID?.() || `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  function restoreDisplayName() {
    if (!nameInput) return;
    const fallback = String(app.dataset.defaultName || '').trim();
    let stored = '';
    try { stored = G.localStorage?.getItem('rawnode.liveChat.displayName') || ''; } catch {}
    nameInput.value = stored || nameInput.value || fallback || 'Guest';
  }

  function saveDisplayName() {
    const name = String(nameInput?.value || '').trim();
    if (!name) return;
    try { G.localStorage?.setItem('rawnode.liveChat.displayName', name); } catch {}
  }

  function bindDom() {
    form?.addEventListener('submit', onSubmit);
    draftInput?.addEventListener('input', onDraftInput);
    nameInput?.addEventListener('input', () => {
      saveDisplayName();
      sendPresence();
    });

    draftInput?.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        form?.requestSubmit?.();
      }
    });

    app.addEventListener('click', (event) => {
      const refresh = event.target?.closest?.('[data-chat-refresh]');
      if (refresh) {
        event.preventDefault();
        invokeLive('refresh', [], { target: refresh, silent: true });
        return;
      }

      const remove = event.target?.closest?.('[data-chat-delete]');
      if (!remove) return;
      event.preventDefault();
      const messageId = String(remove.dataset.messageId || '').trim();
      if (!messageId || !G.confirm('Delete this message?')) return;
      state.pendingDeleteId = messageId;
      remove.disabled = true;
      invokeLive('deleteMessage', [messageId, state.clientId], { target: remove, silent: true });
    });

    D.addEventListener('raw:updated', onRawUpdated);
    D.addEventListener('raw:connected', () => {
      setConnection('connected', 'Connected');
      attachChannel();
      sendPresence();
    });
    D.addEventListener('raw:disconnected', () => setConnection('offline', 'Reconnecting'));
    G.addEventListener('beforeunload', sendPresenceLeave);
  }

  async function bootLive() {
    const ready = await waitFor(() => G.RawNode?.Live, 10_000);
    if (!ready) {
      showError('RawNode Live did not start. Confirm that live.js is loaded and the WebSocket path matches config/ws.js.');
      setConnection('offline', 'Live unavailable');
      return;
    }

    attachChannel();
    updateConnectionFromEngine();
    decorateMessages({ forceBottom: true });
    sendPresence();

    clearInterval(state.presenceTimer);
    state.presenceTimer = setInterval(() => {
      prunePresence();
      sendPresence();
    }, 15_000);
  }

  function waitFor(test, timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        let value = null;
        try { value = test(); } catch {}
        if (value) return resolve(value);
        if (Date.now() - started >= timeoutMs) return resolve(null);
        setTimeout(tick, 50);
      };
      tick();
    });
  }

  function cssEscape(value) {
    if (G.CSS?.escape) return G.CSS.escape(String(value));
    return String(value).replace(/["\\]/g, '\\$&');
  }

  function chatComponent() {
    return D.querySelector(
      `[raw-live][raw-name="chat.room"][raw-room="${cssEscape(room)}"]`,
    ) || D.querySelector('[raw-live][raw-name="chat.room"]');
  }

  function invokeLive(action, params = [], options = {}) {
    const component = chatComponent();
    const RawNode = G.RawNode;
    const engine = RawNode?.Live;

    if (!component || !engine) {
      showError('The Live chat component is not ready yet.');
      return false;
    }

    try {
      if (typeof RawNode.call === 'function') {
        return RawNode.call(component, action, params, {
          silent: options.silent !== false,
          target: options.target || null,
        });
      }

      if (typeof engine.call === 'function') {
        return engine.call(component, action, params, {
          silent: options.silent !== false,
          target: options.target || null,
        });
      }

      // Compatibility bridge for the current Live v3 client. It uses the same
      // signed-snapshot action path as rn:click/rn:submit; no protocol is bypassed.
      if (typeof engine._dispatchAction === 'function') {
        engine._dispatchAction(
          component,
          options.target || null,
          { method: String(action), params: Array.isArray(params) ? params : [] },
          {
            isInput: false,
            silent: options.silent !== false,
            extraParams: [],
          },
        );
        return true;
      }
    } catch (error) {
      console.error('[RawNode Live Chat] action dispatch failed', error);
    }

    showError('This Live client does not expose an action dispatcher.');
    return false;
  }

  function onSubmit(event) {
    event.preventDefault();
    if (state.pendingMessageId) return;

    const displayName = String(nameInput?.value || '').replace(/\s+/g, ' ').trim();
    const body = String(draftInput?.value || '').replace(/\r\n?/g, '\n').trim();

    if (displayName.length < 2) {
      showError('Enter a display name with at least 2 characters.');
      nameInput?.focus();
      return;
    }

    if (!body) {
      showError('Write a message before sending.');
      draftInput?.focus();
      return;
    }

    if (body.length > maxMessageLength) {
      showError(`Messages may not exceed ${maxMessageLength} characters.`);
      draftInput?.focus();
      return;
    }

    saveDisplayName();
    clearError();

    const messageId = createMessageId();
    state.pendingMessageId = messageId;
    setSending(true);

    const dispatched = invokeLive(
      'sendMessage',
      [body, displayName, state.clientId, messageId],
      { target: sendButton, silent: true },
    );

    if (dispatched === false) {
      failPending('The message could not be queued.');
      return;
    }

    clearTimeout(state.pendingTimer);
    state.pendingTimer = setTimeout(() => {
      if (state.pendingMessageId !== messageId) return;
      failPending('The server did not confirm the message. Check the Live connection and try again.');
    }, 16_000);
  }

  function onDraftInput() {
    updateCharacterCount();
    clearError();
    scheduleTyping();
  }

  function updateCharacterCount() {
    if (characterCount) characterCount.textContent = String(draftInput?.value?.length || 0);
  }

  function setSending(value) {
    if (sendButton) sendButton.disabled = !!value;
    if (sendLabel) sendLabel.textContent = value ? 'Sending…' : 'Send message';
    if (sendSpinner) sendSpinner.hidden = !value;
  }

  function failPending(message) {
    state.pendingMessageId = null;
    clearTimeout(state.pendingTimer);
    state.pendingTimer = null;
    setSending(false);
    showError(message);
  }

  function completePending() {
    state.pendingMessageId = null;
    clearTimeout(state.pendingTimer);
    state.pendingTimer = null;
    setSending(false);
    if (draftInput) {
      draftInput.value = '';
      updateCharacterCount();
      draftInput.focus();
    }
    clearError();
  }

  function onRawUpdated(event) {
    const updated = event?.detail?.component;
    if (updated && !isChatUpdate(updated)) return;

    decorateMessages();

    const component = chatComponent();
    const serverError = component?.querySelector?.('[data-chat-server-error]')?.textContent?.trim();

    if (state.pendingMessageId) {
      const selector = `[data-chat-message][data-message-id="${cssEscape(state.pendingMessageId)}"]`;
      if (component?.querySelector?.(selector)) completePending();
      else if (serverError) failPending(serverError);
    }

    if (state.pendingDeleteId) {
      const selector = `[data-chat-message][data-message-id="${cssEscape(state.pendingDeleteId)}"]`;
      if (!component?.querySelector?.(selector)) state.pendingDeleteId = null;
      else if (serverError) {
        state.pendingDeleteId = null;
        showError(serverError);
      }
    }
  }

  function isChatUpdate(node) {
    if (!node || typeof node.matches !== 'function') return true;
    if (node.matches('[raw-live][raw-name="chat.room"]')) return true;
    return !!node.querySelector?.('[raw-live][raw-name="chat.room"]');
  }

  function decorateMessages(options = {}) {
    const component = chatComponent();
    const list = component?.querySelector?.('[data-chat-messages]');
    if (!list) return;

    const wasNearBottom = options.forceBottom === true || isNearBottom(list);
    const messages = Array.from(list.querySelectorAll('[data-chat-message]'));

    for (const message of messages) {
      const own = String(message.dataset.clientId || '') === state.clientId;
      message.classList.toggle('is-own', own);
      const remove = message.querySelector('[data-chat-delete]');
      if (remove) remove.hidden = !own;

      const time = message.querySelector('time[datetime]');
      if (time?.dateTime) {
        const date = new Date(time.dateTime);
        if (Number.isFinite(date.getTime())) {
          time.textContent = new Intl.DateTimeFormat(undefined, {
            hour: 'numeric',
            minute: '2-digit',
          }).format(date);
          time.title = date.toLocaleString();
        }
      }
    }

    if (wasNearBottom || messages.length > state.previousMessageCount) {
      requestAnimationFrame(() => {
        list.scrollTop = list.scrollHeight;
      });
    }

    state.previousMessageCount = messages.length;
  }

  function isNearBottom(element) {
    const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
    return remaining < 120;
  }

  function attachChannel() {
    const RawNode = G.RawNode;
    if (!RawNode?.join) return;
    if (state.channel) return;

    state.channel = RawNode.join(room);
    state.channel?.listen?.('chat.typing', onTypingSignal);
    state.channel?.listen?.('chat.presence', onPresenceSignal);
    state.channel?.listen?.('chat.presence.leave', onPresenceLeaveSignal);
  }

  function signal(event, data) {
    try { G.RawNode?.signal?.(room, event, data); } catch {}
  }

  function scheduleTyping() {
    if (!draftInput) return;
    const now = Date.now();

    clearTimeout(state.typingTimer);
    state.typingTimer = setTimeout(() => {
      if (Date.now() - state.lastTypingSentAt < 500) return;
      state.lastTypingSentAt = Date.now();
      signal('chat.typing', {
        clientId: state.clientId,
        name: String(nameInput?.value || 'Guest').trim() || 'Guest',
        active: true,
        at: Date.now(),
      });
    }, 180);

    clearTimeout(state.typingStopTimer);
    state.typingStopTimer = setTimeout(() => {
      signal('chat.typing', {
        clientId: state.clientId,
        name: String(nameInput?.value || 'Guest').trim() || 'Guest',
        active: false,
        at: Date.now(),
      });
    }, 1100);
  }

  function signalData(payload) {
    return payload && typeof payload === 'object' && payload.data && typeof payload.data === 'object'
      ? payload.data
      : payload;
  }

  function onTypingSignal(payload) {
    const data = signalData(payload);
    if (!data || String(data.clientId || '') === state.clientId) return;
    const id = String(data.clientId || '');
    if (!id) return;

    if (data.active === false) state.typers.delete(id);
    else {
      state.typers.set(id, {
        name: String(data.name || 'Someone'),
        expiresAt: Date.now() + 1800,
      });
    }

    renderTyping();
  }

  function renderTyping() {
    const now = Date.now();
    for (const [id, typer] of state.typers) {
      if (typer.expiresAt <= now) state.typers.delete(id);
    }

    const names = Array.from(state.typers.values()).map((item) => item.name).slice(0, 3);
    if (!typingOutput) return;
    if (!names.length) typingOutput.textContent = '';
    else if (names.length === 1) typingOutput.textContent = `${names[0]} is typing…`;
    else typingOutput.textContent = `${names.join(', ')} are typing…`;

    if (names.length) setTimeout(renderTyping, 900);
  }

  function sendPresence() {
    signal('chat.presence', {
      clientId: state.clientId,
      name: String(nameInput?.value || 'Guest').trim() || 'Guest',
      at: Date.now(),
    });
    state.members.set(state.clientId, { expiresAt: Date.now() + 35_000 });
    renderPresence();
  }

  function sendPresenceLeave() {
    signal('chat.presence.leave', {
      clientId: state.clientId,
      at: Date.now(),
    });
  }

  function onPresenceSignal(payload) {
    const data = signalData(payload);
    const id = String(data?.clientId || '');
    if (!id) return;
    state.members.set(id, { expiresAt: Date.now() + 35_000 });
    renderPresence();
  }

  function onPresenceLeaveSignal(payload) {
    const data = signalData(payload);
    const id = String(data?.clientId || '');
    if (!id) return;
    state.members.delete(id);
    renderPresence();
  }

  function prunePresence() {
    const now = Date.now();
    for (const [id, member] of state.members) {
      if (member.expiresAt <= now) state.members.delete(id);
    }
    renderPresence();
  }

  function renderPresence() {
    prunePresenceWithoutRender();
    if (onlineCount) onlineCount.textContent = String(Math.max(1, state.members.size));
  }

  function prunePresenceWithoutRender() {
    const now = Date.now();
    for (const [id, member] of state.members) {
      if (member.expiresAt <= now) state.members.delete(id);
    }
  }

  function updateConnectionFromEngine() {
    const info = G.RawNode?.connectionState?.();
    if (info?.connected === true) setConnection('connected', 'Connected');
    else setConnection('connecting', 'Connecting');
  }

  function setConnection(stateName, label) {
    if (!connectionOutput) return;
    connectionOutput.dataset.state = stateName;
    const textNode = Array.from(connectionOutput.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
    if (textNode) textNode.textContent = ` ${label}`;
    else connectionOutput.append(` ${label}`);
  }

  function showError(message) {
    if (!formError) return;
    formError.textContent = String(message || 'Something went wrong.');
    formError.hidden = false;
  }

  function clearError() {
    if (!formError) return;
    formError.textContent = '';
    formError.hidden = true;
  }
})();
