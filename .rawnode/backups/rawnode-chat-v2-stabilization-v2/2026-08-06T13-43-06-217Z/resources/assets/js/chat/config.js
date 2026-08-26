'use strict';

const CONFIG_ID = 'rn-chat-config';
const IDENTITY_KEY = 'rawnode.chat.identity.v2';
const LEGACY_IDENTITY_KEY = 'rawnode.chat.identity.v1';
const ROOM_KEY = 'rawnode.chat.preferred-room.v2';
const LEGACY_ROOM_KEY = 'rawnode.chat.active-room.v1';

export function readChatConfig() {
  const element = document.getElementById(CONFIG_ID);
  if (!element) {
    throw createError(
      'CHAT_CONFIG_MISSING',
      `Chat configuration element #${CONFIG_ID} was not found.`,
    );
  }

  let value;
  try {
    value = JSON.parse(element.textContent || '{}');
  } catch (cause) {
    throw createError('CHAT_CONFIG_INVALID', 'Chat page configuration is invalid.', {
      cause,
    });
  }

  return Object.freeze({
    httpPath: String(value.httpPath || '/chat'),
    websocketPath: String(value.websocketPath || '/realtime'),
    namespace: String(value.namespace || '/chat'),
    defaultRoom: String(value.defaultRoom || 'general'),
    currentUser: value.currentUser || null,
    initialRooms: Array.isArray(value.initialRooms) ? value.initialRooms : [],
    historyLimit: bounded(value.historyLimit, 50, 1, 100),
    maximumMessageBytes: bounded(value.maximumMessageBytes, 5_000, 128, 64 * 1024),
    diagnostics: value.diagnostics === true,
    production: value.production === true,
    allowGuests: value.allowGuests !== false,
    serverReady: value.serverReady === true,
    storageReady: value.storageReady === true,
    serverState: String(value.serverState || 'unknown'),
    serverError: value.serverError || null,
    protocolVersion: bounded(value.protocolVersion, 2, 2, 100),
    readyTimeoutMs: bounded(value.readyTimeoutMs, 15_000, 1_000, 120_000),
    assetVersion: String(value.assetVersion || '2'),
    token: value.token == null ? null : String(value.token),
    browserQueue: Object.freeze({
      storageKey: String(value.browserQueue?.storageKey || 'rawnode.chat.outbox.v2'),
      maximumItems: bounded(value.browserQueue?.maximumItems, 256, 1, 5_000),
      maximumBytes: bounded(
        value.browserQueue?.maximumBytes,
        2 * 1024 * 1024,
        16 * 1024,
        64 * 1024 * 1024,
      ),
      retentionMs: bounded(
        value.browserQueue?.retentionMs,
        7 * 24 * 60 * 60 * 1_000,
        60_000,
        90 * 24 * 60 * 60 * 1_000,
      ),
      maximumAttempts: bounded(value.browserQueue?.maximumAttempts, 8, 1, 100),
      leaseMs: bounded(value.browserQueue?.leaseMs, 15_000, 1_000, 120_000),
      retryBaseMs: bounded(value.browserQueue?.retryBaseMs, 750, 100, 60_000),
      retryMaximumMs: bounded(
        value.browserQueue?.retryMaximumMs,
        30_000,
        1_000,
        10 * 60_000,
      ),
    }),
  });
}

export function resolveClientIdentity(config) {
  const clientId = stableClientId();

  if (config.currentUser?.id) {
    return Object.freeze({
      clientId,
      displayName: String(config.currentUser.displayName || 'Member'),
      userId: String(config.currentUser.id),
      authenticated: true,
    });
  }

  const stored = readStoredIdentity();
  const identity = {
    clientId: validClientId(stored.clientId) ? stored.clientId : clientId,
    displayName: validDisplayName(stored.displayName)
      ? stored.displayName
      : config.allowGuests
        ? defaultGuestDisplayName(clientId)
        : '',
    userId: null,
    authenticated: false,
  };

  persistIdentity(identity);
  return Object.freeze(identity);
}

export function defaultGuestDisplayName(clientId) {
  const suffix = String(clientId || '')
    .replace(/^browser:/u, '')
    .replace(/[^A-Za-z0-9]/gu, '')
    .slice(-6)
    .toUpperCase();
  return `Guest-${suffix || 'Local'}`;
}

export function persistIdentity(identity) {
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify({
      clientId: identity.clientId,
      displayName: String(identity.displayName || '').trim(),
    }));
  } catch {}
}

export function previousRoom(fallback = 'general') {
  try {
    return localStorage.getItem(ROOM_KEY)
      || localStorage.getItem(LEGACY_ROOM_KEY)
      || fallback;
  } catch {
    return fallback;
  }
}

export function persistRoom(room) {
  try {
    localStorage.setItem(ROOM_KEY, String(room));
  } catch {}
}

export function websocketEndpoint(pathname) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return new URL(
    String(pathname || '/realtime'),
    `${protocol}//${window.location.host}`,
  ).toString();
}

export function validDisplayName(value) {
  const name = String(value || '').trim();
  return name.length >= 2
    && name.length <= 40
    && !/[\u0000-\u001f\u007f]/u.test(name);
}

function stableClientId() {
  const stored = readStoredIdentity();
  if (validClientId(stored.clientId)) return stored.clientId;

  const random = globalThis.crypto?.randomUUID?.()
    || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `browser:${random}`;
}

function validClientId(value) {
  return /^[A-Za-z0-9._:-]{8,128}$/u.test(String(value || ''));
}

function readStoredIdentity() {
  const current = readStorage(IDENTITY_KEY, null);
  if (current) return current;
  return readStorage(LEGACY_IDENTITY_KEY, {});
}

function readStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') || fallback;
  } catch {
    return fallback;
  }
}

function bounded(value, fallback, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(minimum, Math.min(maximum, Math.trunc(number)));
}

function createError(code, message, options = {}) {
  return Object.assign(
    new Error(message, options.cause ? { cause: options.cause } : undefined),
    { code },
  );
}
