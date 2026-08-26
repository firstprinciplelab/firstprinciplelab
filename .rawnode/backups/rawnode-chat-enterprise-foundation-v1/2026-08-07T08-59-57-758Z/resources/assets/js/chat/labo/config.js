'use strict';

const CONFIG_ID = 'rn-chat-config';
const IDENTITY_KEY = 'rawnode.chat.identity.v1';
const ROOM_KEY = 'rawnode.chat.active-room.v1';

export function readChatConfig() {
  const element = document.getElementById(CONFIG_ID);
  if (!element) throw createError('CHAT_CONFIG_MISSING', `Chat configuration element #${CONFIG_ID} was not found.`);
  let value;
  try { value = JSON.parse(element.textContent || '{}'); }
  catch (cause) { throw createError('CHAT_CONFIG_INVALID', 'Chat page configuration is invalid.', { cause }); }
  return Object.freeze({
    httpPath: String(value.httpPath || '/chat'),
    websocketPath: String(value.websocketPath || '/realtime'),
    namespace: String(value.namespace || '/chat'),
    defaultRoom: String(value.defaultRoom || 'general'),
    currentUser: value.currentUser || null,
    initialRooms: Array.isArray(value.initialRooms) ? value.initialRooms : [],
    historyLimit: Math.max(1, Math.min(100, Number(value.historyLimit) || 50)),
    maximumMessageBytes: Math.max(128, Number(value.maximumMessageBytes) || 5_000),
    diagnostics: value.diagnostics === true,
    production: value.production === true,
  });
}

export function resolveClientIdentity(config) {
  if (config.currentUser?.id) {
    return Object.freeze({
      clientId: stableClientId(),
      displayName: String(config.currentUser.displayName || 'Member'),
      userId: String(config.currentUser.id),
      authenticated: true,
    });
  }

  const stored = readStorage(IDENTITY_KEY, {});
  const identity = {
    clientId: validClientId(stored.clientId) ? stored.clientId : stableClientId(),
    displayName: validDisplayName(stored.displayName) ? stored.displayName : '',
    userId: null,
    authenticated: false,
  };
  persistIdentity(identity);
  return Object.freeze(identity);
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
  try { return localStorage.getItem(ROOM_KEY) || fallback; }
  catch { return fallback; }
}

export function persistRoom(room) {
  try { localStorage.setItem(ROOM_KEY, String(room)); } catch {}
}

export function websocketEndpoint(pathname) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return new URL(String(pathname || '/realtime'), `${protocol}//${window.location.host}`).toString();
}

export function validDisplayName(value) {
  const name = String(value || '').trim();
  return name.length >= 2 && name.length <= 40 && !/[\u0000-\u001f\u007f]/u.test(name);
}

function stableClientId() {
  const current = readStorage(IDENTITY_KEY, {}).clientId;
  if (validClientId(current)) return current;
  const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `browser:${random}`;
}

function validClientId(value) {
  return /^[A-Za-z0-9._:-]{8,128}$/u.test(String(value || ''));
}

function readStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; }
  catch { return fallback; }
}

function createError(code, message, options = {}) {
  return Object.assign(new Error(message, options.cause ? { cause: options.cause } : undefined), { code });
}
