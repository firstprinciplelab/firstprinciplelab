'use strict';

import domx from '#domx';
import { effect } from '#reactivity';
import {
  persistIdentity,
  validDisplayName,
} from '../config.js';

export default class ChatView {
  constructor(runtime) {
    this.runtime = runtime;
    this.store = runtime.store;
    this.service = runtime.service;
    this.notifications = runtime.notifications;
    this.root = document.querySelector('[data-chat-app]');
    this.disposers = [];
    this.domHandles = [];
    this.roomSearchTimer = null;
    this.lastRenderedRoom = null;
    this.roomCreatePending = false;
  }

  mount() {
    if (!this.root) {
      throw new Error('RawNode Chat root was not found.');
    }

    this._bindEvents();
    this._bindEffects();

    return this;
  }

  destroy() {
    clearTimeout(this.roomSearchTimer);

    for (const dispose of this.disposers.splice(0)) {
      try {
        dispose?.();
      } catch {}
    }

    for (const handle of this.domHandles.splice(0)) {
      try {
        handle?.dispose?.();
      } catch {}
    }
  }

  /**
   * Chat v2 always generates a safe local guest identity before mounting.
   * Keep this method as a compatibility hook for callers from Chat v1.
   */
  requireGuestIdentity(identity) {
    const input = document.getElementById('rn-chat-display-name');

    if (
      input
      && document.activeElement !== input
    ) {
      input.value = identity?.displayName || '';
    }

    return false;
  }

  _handle(target) {
    if (!target) {
      return {
        on() {},
        delegate() {},
        dispose() {},
      };
    }

    const handle = domx(target);
    this.domHandles.push(handle);
    return handle;
  }

  _bindEffects() {
    this.disposers.push(
      effect(() => this._renderConnection(
        this.store.connection(),
        this.store.canSend(),
        this.store.serverReady(),
        this.store.storageReady(),
        this.store.protocolReady(),
        this.store.roomReady(),
      )),
    );

    this.disposers.push(
      effect(() => this._renderRooms(
        this.store.rooms(),
        this.store.activeRoom(),
        this.store.preferredRoom(),
        this.store.roomReady(),
        this.store.unreadCounts(),
      )),
    );

    this.disposers.push(
      effect(() => this._renderHeader(
        this.store.activeRoomRecord(),
        this.store.activePresence(),
        this.store.preferredRoom(),
        this.store.roomReady(),
      )),
    );

    this.disposers.push(
      effect(() => this._renderMessages(
        this.store.activeMessages(),
        this.store.currentUser(),
        this.store.historyLoading(),
        this.store.activeHistoryLoaded(),
        this.store.paginationCursors(),
        this.store.activeRoom(),
      )),
    );

    this.disposers.push(
      effect(() => this._renderTyping(
        this.store.activeTyping(),
      )),
    );

    this.disposers.push(
      effect(() => this._renderUser(
        this.store.currentUser(),
      )),
    );

    this.disposers.push(
      effect(() => this._renderDiagnostics(
        this.store.diagnostics(),
        this.store.activeRoom(),
      )),
    );

    this.disposers.push(
      effect(() => this._renderStatus({
        connection: this.store.connection(),
        serverReady: this.store.serverReady(),
        storageReady: this.store.storageReady(),
        protocolReady: this.store.protocolReady(),
        roomReady: this.store.roomReady(),
        activeRoom: this.store.activeRoom(),
        preferredRoom: this.store.preferredRoom(),
        diagnostics: this.store.diagnostics(),
      })),
    );

    this.disposers.push(
      effect(() => {
        const errors = this.store.errors();
        const latest = errors[errors.length - 1];

        if (latest) {
          this._announceError(latest);
        }
      }),
    );
  }

  _bindEvents() {
    const root = this._handle(this.root);

    root.delegate('[data-chat-room]', 'click', (_event, target) => {
      const room = target
        .closest('[data-chat-room]')
        ?.dataset.chatRoom;

      if (!room) {
        return;
      }

      if (
        room === this.store.activeRoom()
        && this.store.roomReady()
      ) {
        this._closeSidebar();
        return;
      }

      void this.service
        .joinRoom(room)
        .then(() => this._closeSidebar())
        .catch((error) => this._error(error));
    });

    root.delegate('[data-chat-action]', 'click', (_event, target) => {
      const action = target
        .closest('[data-chat-action]')
        ?.dataset.chatAction;

      if (action === 'toggle-sidebar') {
        this._toggleSidebar();
      }

      if (action === 'open-room-modal') {
        showModal('rn-chat-room-modal');
      }

      if (action === 'open-profile-modal') {
        showModal('rn-chat-profile-modal');
      }

      if (action === 'toggle-diagnostics') {
        this._toggleDiagnostics();
      }

      if (action === 'load-history') {
        void this.service
          .loadOlderHistory()
          .catch((error) => this._error(error));
      }

      if (action === 'edit-message') {
        this._editMessage(
          target.closest('[data-message-id]'),
        );
      }

      if (action === 'delete-message') {
        this._deleteMessage(
          target.closest('[data-message-id]'),
        );
      }

      if (action === 'retry-message') {
        this._retryMessage(
          target.closest('[data-idempotency-key]'),
        );
      }
    });

    const composer = document.getElementById('rn-chat-composer');

    this._handle(composer).on('submit', (event) => {
      event.preventDefault();
      void this._sendMessage();
    });

    const input = document.querySelector('[data-chat-message-input]');
    const inputHandle = this._handle(input);

    inputHandle.on('keydown', (event) => {
      if (
        event.key === 'Enter'
        && !event.shiftKey
      ) {
        event.preventDefault();
        composer?.requestSubmit?.();
      }
    });

    inputHandle.on('input', () => {
      this._resizeComposer(input);
      this.service.typingStart();
    });

    inputHandle.on('blur', () => {
      this.service.typingStop();
    });

    const search = document.getElementById('rn-chat-room-search');

    this._handle(search).on('input', () => {
      clearTimeout(this.roomSearchTimer);

      const query = String(search.value || '')
        .trim()
        .toLowerCase();

      this._filterRooms(query);

      this.roomSearchTimer = setTimeout(() => {
        void this.service
          .refreshRooms(query)
          .catch(() => {});
      }, 300);
    });

    const roomForm = document.querySelector('[data-chat-room-form]');

    this._handle(roomForm).on('submit', (event) => {
      event.preventDefault();

      if (this.roomCreatePending) {
        return;
      }

      this.roomCreatePending = true;
      setFormPending(roomForm, true);

      const data = new FormData(roomForm);

      void this.service
        .createRoom({
          name: data.get('name'),
          description: data.get('description'),
        })
        .then(() => {
          hideModal('rn-chat-room-modal');
          roomForm.reset();
        })
        .catch((error) => this._error(error))
        .finally(() => {
          this.roomCreatePending = false;
          setFormPending(roomForm, false);
        });
    });

    const profileForm = document.querySelector('[data-chat-profile-form]');

    this._handle(profileForm).on('submit', (event) => {
      event.preventDefault();

      const displayName = String(
        new FormData(profileForm).get('displayName') || '',
      ).trim();

      if (!validDisplayName(displayName)) {
        this.notifications.show(
          'Display name must contain 2–40 safe characters.',
          { level: 'error' },
        );
        return;
      }

      const identity = {
        ...this.runtime.identity,
        displayName,
      };

      this.runtime.identity = identity;
      persistIdentity(identity);
      hideModal('rn-chat-profile-modal');

      if (
        this.service.socket.connected
        || this.service.socket.active
      ) {
        this.service.updateIdentity(identity);
      } else {
        this.service.identity = identity;
        this.service.socket.options.query = {
          ...(this.service.socket.options.query || {}),
          displayName,
        };
        this.service.connect();
      }
    });

    this._handle(
      document.querySelector('[data-chat-sidebar-backdrop]'),
    ).on('click', () => this._closeSidebar());
  }

  async _sendMessage() {
    const input = document.querySelector('[data-chat-message-input]');
    const button = document.querySelector('[data-chat-send-button]');
    const text = String(input?.value || '').trim();

    if (
      !text
      || !this.store.canSend()
    ) {
      return;
    }

    if (button) {
      button.disabled = true;
    }

    if (input) {
      input.value = '';
    }

    this._resizeComposer(input);
    this.service.typingStop();

    try {
      await this.service.sendMessage(text);
      input?.focus();
    } catch (error) {
      this._error(error);
    } finally {
      const enabled = this.store.canSend();

      if (button) {
        button.disabled = !enabled;
      }

      if (input) {
        input.disabled = !enabled;
      }
    }
  }

  _renderConnection(
    state,
    canSend,
    serverReady,
    storageReady,
    protocolReady,
    roomReady,
  ) {
    const element = document.querySelector('.rn-chat-connection');
    const label = document.querySelector('[data-chat-connection-label]');
    const reconnect = document.querySelector('[data-chat-reconnect-banner]');
    const input = document.querySelector('[data-chat-message-input]');
    const button = document.querySelector('[data-chat-send-button]');

    if (element) {
      element.dataset.chatConnectionState = state;
    }

    if (label) {
      label.textContent = connectionLabel(state, {
        serverReady,
        storageReady,
        protocolReady,
        roomReady,
      });
    }

    if (reconnect) {
      reconnect.hidden = state !== 'reconnecting';
    }

    if (input) {
      input.disabled = !canSend;
    }

    if (button) {
      button.disabled = !canSend;
    }
  }

  _renderRooms(
    rooms,
    activeRoom,
    preferredRoom,
    roomReady,
    unreadCounts,
  ) {
    const list = document.getElementById('rn-chat-room-list');

    if (!list) {
      return;
    }

    const fragment = document.createDocumentFragment();

    for (const room of rooms) {
      const active = room.slug === activeRoom && roomReady;
      const preferred = !active && room.slug === preferredRoom;
      const button = document.createElement('button');

      button.type = 'button';
      button.className = [
        'rn-chat-room',
        active ? 'active' : '',
        preferred ? 'preferred' : '',
      ].filter(Boolean).join(' ');
      button.dataset.chatRoom = room.slug;
      button.dataset.chatSearch = `${room.name} ${room.slug} ${room.description || ''}`
        .toLowerCase();
      button.setAttribute(
        'aria-current',
        active ? 'page' : 'false',
      );
      button.setAttribute(
        'aria-label',
        active
          ? `${room.name}, active room`
          : preferred
            ? `${room.name}, preferred room`
            : room.name,
      );

      const icon = document.createElement('span');
      icon.className = 'rn-chat-room-icon';
      icon.textContent = '#';

      const copy = document.createElement('span');
      copy.className = 'rn-chat-room-copy';

      const name = document.createElement('strong');
      name.textContent = room.name;

      const description = document.createElement('small');
      description.textContent = room.description || `${room.memberCount || 0} online`;

      copy.append(name, description);
      button.append(icon, copy);

      const unread = unreadCounts.get(room.slug) || 0;

      if (unread > 0) {
        const badge = document.createElement('span');
        badge.className = 'badge rounded-pill text-bg-success';
        badge.textContent = unread > 99 ? '99+' : String(unread);
        button.append(badge);
      }

      fragment.append(button);
    }

    list.replaceChildren(fragment);
  }

  _renderHeader(
    room,
    presence,
    preferredRoom,
    roomReady,
  ) {
    const name = document.querySelector('[data-chat-room-name]');
    const description = document.querySelector('[data-chat-room-description]');
    const count = document.querySelector('[data-chat-member-count]');
    const input = document.querySelector('[data-chat-message-input]');

    const displayedName = room?.name
      || (preferredRoom ? `#${preferredRoom}` : 'Select a room');

    if (name) {
      name.textContent = displayedName;
    }

    if (description) {
      description.textContent = roomReady
        ? (room?.description || 'Room synchronized with RawNode Chat.')
        : preferredRoom
          ? 'Waiting for the server to acknowledge room membership.'
          : 'Choose a room to start chatting.';
    }

    if (count) {
      count.textContent = String(
        roomReady
          ? presence.length || room?.memberCount || 0
          : 0,
      );
    }

    if (input) {
      input.placeholder = roomReady
        ? `Message #${room?.slug || preferredRoom || 'room'}`
        : 'Waiting for chat readiness…';
    }
  }

  _renderMessages(
    messages,
    currentUser,
    loading,
    historyLoaded,
    cursors,
    activeRoom,
  ) {
    const list = document.getElementById('rn-chat-message-list');
    const empty = document.querySelector('[data-chat-empty]');
    const skeleton = document.querySelector('[data-chat-skeleton]');
    const loadingElement = document.querySelector('[data-chat-history-loading]');
    const historyButton = document.querySelector('[data-chat-action="load-history"]');

    if (!list) {
      return;
    }

    const nearBottom = (
      list.scrollHeight
      - list.scrollTop
      - list.clientHeight
    ) < 160;

    const previousRoom = this.lastRenderedRoom;
    this.lastRenderedRoom = activeRoom;

    const fragment = document.createDocumentFragment();
    let previousDay = null;

    for (const message of messages) {
      const day = dayKey(message.createdAt);

      if (
        day
        && day !== previousDay
      ) {
        fragment.append(
          dateSeparator(message.createdAt),
        );
        previousDay = day;
      }

      fragment.append(
        messageNode(
          message,
          currentUser,
        ),
      );
    }

    list.replaceChildren(fragment);

    if (skeleton) {
      skeleton.hidden = Boolean(activeRoom) || historyLoaded || loading;
    }

    if (empty) {
      empty.hidden = !(
        activeRoom
        && historyLoaded
        && !loading
        && messages.length === 0
      );
    }

    if (loadingElement) {
      loadingElement.hidden = !loading;
    }

    const page = cursors.get(activeRoom) || {};

    if (historyButton) {
      historyButton.hidden = !(
        activeRoom
        && historyLoaded
        && !loading
        && page.hasMore === true
      );
      historyButton.disabled = loading;
    }

    if (
      nearBottom
      || previousRoom !== activeRoom
    ) {
      list.scrollTop = list.scrollHeight;
    }
  }

  _renderTyping(users) {
    const element = document.querySelector('[data-chat-typing]');

    if (!element) {
      return;
    }

    const names = users
      .map((user) => user.displayName)
      .filter(Boolean);

    element.textContent = typingLabel(names);
  }

  _renderUser(user) {
    const name = document.querySelector('[data-chat-current-name]');
    const role = document.querySelector('[data-chat-current-role]');
    const avatar = document.querySelector('[data-chat-current-avatar]');
    const input = document.getElementById('rn-chat-display-name');
    const displayName = user?.displayName
      || this.runtime.identity.displayName
      || 'Guest';

    if (name) {
      name.textContent = displayName;
    }

    if (role) {
      role.textContent = user?.guest === false
        ? 'Authenticated member'
        : 'Guest profile';
    }

    if (avatar) {
      avatar.textContent = initials(displayName);
    }

    if (
      input
      && document.activeElement !== input
    ) {
      input.value = displayName;
    }
  }

  _renderDiagnostics(diagnostics, activeRoom) {
    for (const [key, value] of Object.entries({
      ...diagnostics,
      activeRoom,
    })) {
      const node = document.querySelector(
        `[data-chat-diagnostic="${key}"]`,
      );

      if (!node) {
        continue;
      }

      if (
        key === 'lastRoundTripMs'
        && value != null
      ) {
        node.textContent = `${value} ms`;
        continue;
      }

      if (typeof value === 'boolean') {
        node.textContent = value ? 'yes' : 'no';
        continue;
      }

      node.textContent = String(value ?? '—');
    }
  }

  _renderStatus(state) {
    const banner = document.querySelector('[data-chat-status-banner]');
    const title = document.querySelector('[data-chat-status-title]');
    const message = document.querySelector('[data-chat-status-message]');

    if (!banner) {
      return;
    }

    const status = chatStatus(state);
    banner.hidden = status == null;

    if (!status) {
      banner.removeAttribute('data-level');
      return;
    }

    banner.dataset.level = status.level;

    if (title) {
      title.textContent = status.title;
    }

    if (message) {
      message.textContent = status.message;
    }
  }

  _filterRooms(query) {
    document
      .querySelectorAll('[data-chat-room]')
      .forEach((room) => {
        room.hidden = Boolean(query)
          && !String(room.dataset.chatSearch || '').includes(query);
      });
  }

  _toggleSidebar() {
    const sidebar = document.querySelector('.rn-chat-sidebar');
    const backdrop = document.querySelector('[data-chat-sidebar-backdrop]');

    sidebar?.classList.toggle('open');

    if (backdrop) {
      backdrop.hidden = !sidebar?.classList.contains('open');
    }
  }

  _closeSidebar() {
    document
      .querySelector('.rn-chat-sidebar')
      ?.classList.remove('open');

    const backdrop = document.querySelector('[data-chat-sidebar-backdrop]');

    if (backdrop) {
      backdrop.hidden = true;
    }
  }

  _toggleDiagnostics() {
    const panel = document.getElementById('rn-chat-diagnostics');

    if (!panel) {
      return;
    }

    panel.hidden = !panel.hidden;

    document
      .querySelectorAll('[data-chat-action="toggle-diagnostics"]')
      .forEach((button) => {
        button.setAttribute(
          'aria-expanded',
          String(!panel.hidden),
        );
      });
  }

  _editMessage(node) {
    const id = node?.dataset.messageId;
    const current = node?.dataset.messageText || '';

    if (!id) {
      return;
    }

    const next = window.prompt(
      'Edit message',
      current,
    );

    if (
      next == null
      || !next.trim()
      || next.trim() === current
    ) {
      return;
    }

    void this.service
      .editMessage(id, next.trim())
      .catch((error) => this._error(error));
  }

  _deleteMessage(node) {
    const id = node?.dataset.messageId;

    if (
      !id
      || !window.confirm('Delete this message?')
    ) {
      return;
    }

    void this.service
      .deleteMessage(id)
      .catch((error) => this._error(error));
  }

  _retryMessage(node) {
    const key = node?.dataset.idempotencyKey;

    if (!key) {
      return;
    }

    void this.service
      .retryMessage(key)
      .catch((error) => this._error(error));
  }

  _resizeComposer(input) {
    if (!input) {
      return;
    }

    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  }

  _announceError(error) {
    if (!error?.message) {
      return;
    }

    this.notifications.show(
      error.message,
      { level: 'error' },
    );
  }

  _error(error) {
    this.store.pushError(error);
    this.notifications.show(
      error?.message || 'Chat operation failed.',
      { level: 'error' },
    );
  }
}

function messageNode(message, currentUser) {
  const own = Boolean(
    message.sender?.id
    && message.sender.id === currentUser?.id,
  );

  const article = document.createElement('article');

  article.className = [
    'rn-chat-message',
    own ? 'own' : '',
    message.delivery === 'failed' ? 'failed' : '',
  ].filter(Boolean).join(' ');
  article.dataset.messageId = message.id || '';
  article.dataset.messageText = message.text || '';

  if (message.idempotencyKey) {
    article.dataset.idempotencyKey = message.idempotencyKey;
  }

  const avatar = document.createElement('span');
  avatar.className = 'rn-chat-message-avatar';
  avatar.textContent = initials(
    message.sender?.displayName || 'Guest',
  );

  const content = document.createElement('div');
  content.className = 'rn-chat-message-content';

  const meta = document.createElement('div');
  meta.className = 'rn-chat-message-meta';

  const author = document.createElement('strong');
  author.textContent = own
    ? 'You'
    : message.sender?.displayName || 'Unknown user';

  const time = document.createElement('time');
  time.dateTime = message.createdAt || '';
  time.textContent = formatTime(message.createdAt);
  meta.append(author, time);

  if (message.edited) {
    const edited = document.createElement('span');
    edited.textContent = 'edited';
    meta.append(edited);
  }

  const body = document.createElement('p');
  body.className = message.deleted
    ? 'rn-chat-message-deleted'
    : '';
  body.textContent = message.deleted
    ? 'This message was deleted.'
    : message.text || '';
  content.append(meta, body);

  const delivery = document.createElement('small');
  delivery.className = 'rn-chat-delivery';
  delivery.textContent = deliveryLabel(message.delivery);

  if (message.delivery) {
    content.append(delivery);
  }

  if (
    own
    && !message.deleted
  ) {
    const actions = document.createElement('div');
    actions.className = 'rn-chat-message-actions';
    actions.append(
      actionButton('Edit', 'edit-message'),
      actionButton('Delete', 'delete-message'),
    );

    if (message.delivery === 'failed') {
      actions.append(
        actionButton('Retry', 'retry-message'),
      );
    }

    content.append(actions);
  }

  article.append(avatar, content);

  return article;
}

function actionButton(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-link btn-sm p-0';
  button.dataset.chatAction = action;
  button.textContent = label;

  return button;
}

function dateSeparator(value) {
  const separator = document.createElement('div');
  separator.className = 'rn-chat-date-separator';

  const span = document.createElement('span');
  span.textContent = new Intl.DateTimeFormat(
    undefined,
    { dateStyle: 'medium' },
  ).format(new Date(value));

  separator.append(span);

  return separator;
}

function connectionLabel(state, details = {}) {
  if (!details.serverReady) {
    return 'Backend unavailable';
  }

  if (!details.storageReady) {
    return 'Storage unavailable';
  }

  if (
    state === 'connecting'
    && details.protocolReady
    && !details.roomReady
  ) {
    return 'Joining room';
  }

  return ({
    online: 'Online',
    connecting: 'Connecting',
    reconnecting: 'Reconnecting',
    failed: 'Connection failed',
    offline: 'Offline',
  })[state] || state;
}

function chatStatus(state) {
  const errorCode = state.diagnostics?.lastErrorCode;
  const errorMessage = state.diagnostics?.lastError;

  if (!state.serverReady) {
    return {
      level: 'error',
      title: 'Chat backend unavailable',
      message: errorMessage
        || 'ChatServiceProvider did not become ready. Check MongoDB and provider health.',
    };
  }

  if (!state.storageReady) {
    return {
      level: 'error',
      title: 'Chat storage unavailable',
      message: errorMessage
        || 'RawMongo is not ready for room history and message persistence.',
    };
  }

  if (state.connection === 'failed') {
    return {
      level: 'error',
      title: errorCode || 'Chat connection failed',
      message: errorMessage
        || 'The WebSocket protocol did not become ready.',
    };
  }

  if (state.connection === 'reconnecting') {
    return {
      level: 'warning',
      title: 'Reconnecting to RawNode Unified',
      message: 'Pending messages remain in the durable browser outbox.',
    };
  }

  if (
    state.connection === 'connecting'
    && state.protocolReady
    && !state.roomReady
  ) {
    return {
      level: 'info',
      title: `Joining #${state.preferredRoom || 'general'}`,
      message: 'The composer unlocks after the required room acknowledgement and history synchronization.',
    };
  }

  if (
    state.connection === 'connecting'
    && !state.protocolReady
  ) {
    return {
      level: 'info',
      title: 'Connecting to RawNode Chat',
      message: 'Waiting for the server protocol-ready event.',
    };
  }

  if (
    state.connection === 'online'
    && !state.activeRoom
  ) {
    return {
      level: 'warning',
      title: 'Select a room',
      message: 'Choose a room before sending messages.',
    };
  }

  return null;
}

function typingLabel(names) {
  if (!names.length) {
    return '';
  }

  if (names.length === 1) {
    return `${names[0]} is typing…`;
  }

  if (names.length === 2) {
    return `${names[0]} and ${names[1]} are typing…`;
  }

  return `${names[0]}, ${names[1]}, and ${names.length - 2} others are typing…`;
}

function deliveryLabel(value) {
  return ({
    pending: 'Sending…',
    acknowledged: 'Sent',
    delivered: 'Delivered',
    failed: 'Failed to send',
  })[value] || '';
}

function dayKey(value) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function formatTime(value) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(
      undefined,
      {
        hour: 'numeric',
        minute: '2-digit',
      },
    ).format(date);
}

function initials(value) {
  return String(value || 'G')
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

function setFormPending(form, pending) {
  if (!form) {
    return;
  }

  form.setAttribute(
    'aria-busy',
    String(pending),
  );

  for (const control of form.elements || []) {
    if (
      control instanceof HTMLButtonElement
      || control instanceof HTMLInputElement
      || control instanceof HTMLTextAreaElement
    ) {
      control.disabled = pending;
    }
  }
}

function showModal(id) {
  const element = document.getElementById(id);

  if (!element) {
    return;
  }

  if (globalThis.bootstrap?.Modal) {
    globalThis.bootstrap.Modal
      .getOrCreateInstance(element)
      .show();
  } else {
    element.classList.add('show');
  }
}

function hideModal(id) {
  const element = document.getElementById(id);

  if (!element) {
    return;
  }

  if (globalThis.bootstrap?.Modal) {
    globalThis.bootstrap.Modal
      .getOrCreateInstance(element)
      .hide();
  } else {
    element.classList.remove('show');
  }
}
